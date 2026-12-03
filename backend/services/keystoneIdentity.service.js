import { agent } from "../agent.js";
import KeystoneUser from "../models/KeystoneUser.js";
import { getTrustedIssuersDetail } from "./trust.service.js";

/*
 * Keystone identity lifecycle   (spec item 4)
 * -------------------------------------------
 * Reuses the EXISTING Veramo DID workflow — nothing about DIDs/VCs/Sepolia
 * changes. Keystone simply drives it: a Keystone user gets an operator DID,
 * and that DID is the subject of the permit VCs issued for the user.
 */

/*
 * The gateway's issuer DID — the signer of permit VCs.
 * It is the bootstrapped platform-admin DID (seeded as a `platformRoot` trusted
 * issuer, whose DID document is also cached for offline verification). Falls
 * back to the first Veramo DID if no platformRoot is marked yet.
 */
export const getIssuerDid = async () => {
    const trusted = await getTrustedIssuersDetail();
    const root = trusted.find((t) => t.role === "platformRoot");
    if (root?.did) return root.did;

    const dids = await agent.didManagerFind();
    if (dids.length === 0) {
        throw new Error("No issuer DID available (gateway not bootstrapped yet)");
    }
    return dids[0].did;
};

/*
 * Resolve the operator DID for a Keystone user, creating it on first sight.
 * Idempotent: identity.user.created arriving twice yields one DID/row, and a
 * role_assignment that arrives before user.created still gets a DID.
 */
export const getOrCreateUserDid = async (keystoneUserId) => {
    if (!keystoneUserId) throw new Error("keystoneUserId is required");

    const existing = await KeystoneUser.findOne({ keystoneUserId });
    if (existing) {
        // Re-create event re-activates a previously stopped user.
        if (existing.status !== "active") {
            existing.status = "active";
            existing.stoppedAt = null;
            await existing.save();
        }
        return existing.did;
    }

    // Create the Veramo DID, recovering gracefully if a concurrent handler won
    // the race and already created the alias.
    const alias = `keystone-user-${keystoneUserId}`;
    let did;
    try {
        const identity = await agent.didManagerCreate({
            alias,
            provider: "did:ethr:sepolia"
        });
        did = identity.did;
    } catch (err) {
        const existingDid = await agent
            .didManagerGetByAlias({ alias, provider: "did:ethr:sepolia" })
            .catch(() => null);
        if (!existingDid) throw err;
        did = existingDid.did;
    }

    // Atomic upsert so two concurrent inserts can't violate the unique index.
    const doc = await KeystoneUser.findOneAndUpdate(
        { keystoneUserId },
        { $setOnInsert: { did, status: "active" } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    return doc.did;
};

/*
 * Stop a user's DID — identity.user.deleted / disabled.
 * We mark the mapping stopped (the gateway then treats the DID as inactive);
 * the caller also revokes the user's permits via revokeAllForUser.
 * Returns the did (or null if the user was unknown).
 */
export const stopUser = async (keystoneUserId) => {
    const user = await KeystoneUser.findOneAndUpdate(
        { keystoneUserId, status: "active" },
        { $set: { status: "stopped", stoppedAt: new Date() } },
        { new: true }
    );
    return user?.did ?? null;
};

export const getUserDid = async (keystoneUserId) => {
    const user = await KeystoneUser.findOne({ keystoneUserId });
    return user?.did ?? null;
};
