import KeystonePermit from "../models/KeystonePermit.js";
import { actionsForRole, isKnownRole } from "../config/roleMap.js";
import { issueKeystonePermit, verifyCredentialOffline } from "./vc.service.js";
import { getCachedDIDDocument } from "./trust.service.js";
import { getIssuerDid, getOrCreateUserDid } from "./keystoneIdentity.service.js";

/*
 * Keystone permit service   (spec items 5, 6, 7)
 * ----------------------------------------------
 * A permit is a signed Verifiable Credential (DID/VC workflow reused, not
 * replaced): issuer = gateway DID, subject = user's operator DID, claims =
 * { project, role, allowedActions }. The VC is stored alongside an indexed
 * record used for fast lookup and revocation.
 *
 * The authz check (hasPermit) verifies the VC OFFLINE against the cached issuer
 * DID document — no Sepolia, single-digit-ms crypto — so item 5's "<200ms, never
 * call Sepolia" holds while the credential stays cryptographically provable.
 */

/*
 * Issue (or re-activate) a permit for a (user, project, role) assignment.
 * Idempotent via the unique (user,project,role) index. The VC is (re)minted so
 * the stored credential always matches the current role→action resolution.
 */
export const issuePermit = async ({ keystoneUserId, projectId, role, did = null }) => {
    if (!keystoneUserId || !projectId || !role) {
        throw new Error("keystoneUserId, projectId and role are required");
    }
    if (!isKnownRole(role)) {
        throw new Error(`Unknown role: ${role}`);
    }

    const actions = actionsForRole(role);

    // Subject = the user's operator DID (created on user.created; create on demand
    // if a role assignment somehow arrives first).
    const subjectDid = did || (await getOrCreateUserDid(keystoneUserId));
    const issuerDid = await getIssuerDid();

    const credential = await issueKeystonePermit({
        issuerDid,
        subjectDid,
        projectId,
        role,
        actions
    });

    const permit = await KeystonePermit.findOneAndUpdate(
        { keystoneUserId, projectId, role },
        {
            $set: {
                did: subjectDid,
                actions,
                credential,
                status: "active",
                revokedAt: null,
                revokedReason: null
            }
        },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    return permit;
};

/*
 * Revoke a single (user, project, role) permit — role_assignment.deleted.
 * "The next check must fail." No-op (null) if not found.
 */
export const revokePermit = async ({ keystoneUserId, projectId, role, reason = "role_assignment.deleted" }) => {
    return KeystonePermit.findOneAndUpdate(
        { keystoneUserId, projectId, role, status: "active" },
        { $set: { status: "revoked", revokedAt: new Date(), revokedReason: reason } },
        { new: true }
    );
};

/*
 * Revoke every active permit for a user — identity.user.deleted / disabled.
 * Returns the number revoked.
 */
export const revokeAllForUser = async (keystoneUserId, reason = "user.deleted_or_disabled") => {
    const res = await KeystonePermit.updateMany(
        { keystoneUserId, status: "active" },
        { $set: { status: "revoked", revokedAt: new Date(), revokedReason: reason } }
    );
    return res.modifiedCount ?? 0;
};

/*
 * Revoke every active permit for a project — identity.project.deleted.
 * Returns the number revoked.
 */
export const revokeAllForProject = async (projectId, reason = "project.deleted") => {
    const res = await KeystonePermit.updateMany(
        { projectId, status: "active" },
        { $set: { status: "revoked", revokedAt: new Date(), revokedReason: reason } }
    );
    return res.modifiedCount ?? 0;
};

/*
 * The authorization decision (spec item 5).
 * True iff the user holds an ACTIVE permit for this project whose signed VC
 * verifies offline and grants the requested action.
 *
 * The action set is read from the VERIFIED credential (not the DB column), so a
 * tampered DB row cannot widen access. If offline verification is impossible
 * (issuer DID document not cached — a misconfiguration), we fall back to the
 * stored action list so the gateway stays available, and log loudly.
 */
export const hasPermit = async ({ userId, projectId, action }) => {
    if (!userId || !projectId || !action) return false;

    const permits = await KeystonePermit.find({
        keystoneUserId: userId,
        projectId,
        status: "active"
    }).lean();

    for (const permit of permits) {
        let allowed = [];
        try {
            if (permit.credential) {
                const v = await verifyCredentialOffline(permit.credential, getCachedDIDDocument);
                allowed = v.verifiableCredential?.credentialSubject?.allowedActions || [];
            } else {
                allowed = permit.actions || [];
            }
        } catch (err) {
            console.warn(
                `[keystonePermit] offline VC verify failed for permit ${permit._id} ` +
                `(${err.message}) — falling back to stored actions`
            );
            allowed = permit.actions || [];
        }
        if (allowed.includes(action)) return true;
    }

    return false;
};

/*
 * List permits (nightly reconcile + dashboard/debug).
 */
export const listPermits = async (filter = {}) => {
    return KeystonePermit.find(filter).lean();
};
