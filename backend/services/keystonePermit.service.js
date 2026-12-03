import KeystonePermit from "../models/KeystonePermit.js";
import { actionsForRole, isKnownRole } from "../config/roleMap.js";

/*
 * Keystone permit service   (spec items 5, 6, 7)
 * ----------------------------------------------
 * The write side (issue/revoke) is driven by Keystone CADF events in Phase 3 and
 * the nightly reconcile in Phase 6. The read side (hasPermit) backs
 * POST /api/authorization/keystone — a single indexed query, no Sepolia.
 */

/*
 * Issue (or re-activate) a permit for a (user, project, role) assignment.
 * Idempotent: the unique index makes a repeated event update the same document.
 * Actions are resolved from the role map at issue time and snapshotted on the doc.
 */
export const issuePermit = async ({ keystoneUserId, projectId, role, did = null }) => {
    if (!keystoneUserId || !projectId || !role) {
        throw new Error("keystoneUserId, projectId and role are required");
    }
    if (!isKnownRole(role)) {
        throw new Error(`Unknown role: ${role}`);
    }

    const actions = actionsForRole(role);

    const permit = await KeystonePermit.findOneAndUpdate(
        { keystoneUserId, projectId, role },
        {
            $set: {
                actions,
                status: "active",
                revokedAt: null,
                revokedReason: null,
                ...(did ? { did } : {})
            }
        },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    return permit;
};

/*
 * Revoke a single (user, project, role) permit. Used by the CADF
 * role_assignment.deleted handler — "the next check must fail".
 * No-op (returns null) if the permit does not exist.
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
 * Returns the number of permits revoked.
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
 * Returns the number of permits revoked.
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
 * True iff the user holds at least one ACTIVE permit for this project whose
 * granted actions include the requested action.
 *
 * Authoritative source is the stored permit set (kept in sync with Keystone by
 * the CADF handlers + nightly reconcile), NOT the roles passed on the request.
 */
export const hasPermit = async ({ userId, projectId, action }) => {
    if (!userId || !projectId || !action) return false;
    const match = await KeystonePermit.exists({
        keystoneUserId: userId,
        projectId,
        status: "active",
        actions: action
    });
    return Boolean(match);
};

/*
 * List permits (for the nightly reconcile and dashboard/debug).
 * Pass { status: "active" } to get only live permits.
 */
export const listPermits = async (filter = {}) => {
    return KeystonePermit.find(filter).lean();
};
