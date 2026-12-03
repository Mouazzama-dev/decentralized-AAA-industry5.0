import mongoose from "mongoose";

/*
 * Keystone-shaped permit   (spec items 5, 6, 7)
 * ---------------------------------------------
 * One document per Keystone role assignment: a user holds a role in a project,
 * which grants a set of IoTronic actions for that project.
 *
 * Created/updated by the CADF `role_assignment.created` handler (Phase 3) and
 * looked up by POST /api/authorization/keystone (Phase 3). The nightly reconcile
 * (Phase 6) keeps these in sync with Keystone's actual role assignments.
 *
 * Kept in its own collection (not inside the IdentityStore blob) so the
 * authorization lookup is a single indexed query — the check must answer in
 * < 200 ms and must never touch Sepolia.
 */
const keystonePermitSchema = new mongoose.Schema(
    {
        // Keystone user UUID (the credentials.user_id sent on an authz check).
        keystoneUserId: {
            type: String,
            required: true,
            index: true
        },

        // Operator DID mapped to this Keystone user (set once identity.user.created
        // has run in Phase 3). Optional — the authz lookup keys on keystoneUserId.
        did: {
            type: String,
            default: null
        },

        // Keystone project UUID (the target.board_project sent on an authz check).
        projectId: {
            type: String,
            required: true,
            index: true
        },

        // admin_iot_project | manager_iot_project | user_iot
        role: {
            type: String,
            required: true
        },

        // IoTronic action names resolved from the role at issue time.
        // Kept as an index/convenience; the authoritative action set lives in the
        // signed credential below (credentialSubject.allowedActions).
        actions: {
            type: [String],
            default: []
        },

        // The permit as a signed Verifiable Credential (did-jwt), issued by the
        // gateway's issuer DID with the user's operator DID as subject. This is
        // what makes the permit provable — the DID/VC workflow is reused, not
        // replaced. Verified OFFLINE on each authz check (cached issuer DID doc,
        // no Sepolia).
        credential: {
            type: mongoose.Schema.Types.Mixed,
            default: null
        },

        status: {
            type: String,
            enum: ["active", "revoked"],
            default: "active",
            index: true
        },

        revokedAt: {
            type: Date,
            default: null
        },

        revokedReason: {
            type: String,
            default: null
        }
    },
    {
        timestamps: true
    }
);

// One permit per (user, project, role). Re-issuing the same assignment updates
// the existing document instead of creating a duplicate (idempotent).
keystonePermitSchema.index(
    { keystoneUserId: 1, projectId: 1, role: 1 },
    { unique: true }
);

export default mongoose.model("KeystonePermit", keystonePermitSchema);
