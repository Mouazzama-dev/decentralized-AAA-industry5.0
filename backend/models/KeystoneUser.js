import mongoose from "mongoose";

/*
 * Keystone user  ->  operator DID mapping   (spec item 4)
 * -------------------------------------------------------
 * identity.user.created           -> create a row here (status active)
 * identity.user.deleted/disabled  -> status stopped (DID no longer usable)
 *
 * The DID itself lives in the Veramo store; this collection is just the
 * Keystone-user-id → DID index the gateway needs to resolve a user quickly.
 */
const keystoneUserSchema = new mongoose.Schema(
    {
        keystoneUserId: {
            type: String,
            required: true,
            unique: true,
            index: true
        },

        did: {
            type: String,
            required: true
        },

        status: {
            type: String,
            enum: ["active", "stopped"],
            default: "active",
            index: true
        },

        stoppedAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

export default mongoose.model("KeystoneUser", keystoneUserSchema);
