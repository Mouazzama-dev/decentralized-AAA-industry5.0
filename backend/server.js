import app from "./app.js";
import { PORT } from "./config/env.js";
import connectMongoDB from "./config/mongodb.js";
import {
    connectSQLite
} from "./database/sqlite.js";
import {
    startSyncWorker
} from "./workers/sync.worker.js";
import { agent } from "./agent.js";
import { registerIdentity, approveIdentity } from "./services/identity.service.js";

// On first Docker startup the JSON store is empty — create a platform admin DID
// so the dashboard always has at least one active operator to issue VCs with.
const bootstrapAdminDid = async () => {
    try {
        const existing = await agent.didManagerFind();
        if (existing.length > 0) return;

        console.log("[bootstrap] No DIDs found — creating platform admin DID...");
        const { did } = await registerIdentity({
            alias: `platform-admin-${Date.now()}`,
            type: "operator"
        });
        await approveIdentity(did);
        console.log(`[bootstrap] Admin DID ready: ${did}`);
    } catch (err) {
        console.error("[bootstrap] Failed to create admin DID:", err.message);
    }
};

await connectMongoDB();
await connectSQLite();
await bootstrapAdminDid();
startSyncWorker();

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});