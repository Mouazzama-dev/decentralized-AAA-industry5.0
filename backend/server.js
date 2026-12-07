import app from "./app.js";
import { PORT } from "./config/env.js";
import connectMongoDB from "./config/mongodb.js";
import {
    connectSQLite
} from "./database/sqlite.js";
import {
    startSyncWorker
} from "./workers/sync.worker.js";
import { startAutoBatchWorker } from "./workers/autobatch.worker.js";
import { startReconcileWorker } from "./workers/reconcile.worker.js";
import { startAmqp } from "./services/amqp.service.js";
import { registerAuditQueueConsumer } from "./workers/auditQueue.worker.js";
import { registerKeystoneConsumer } from "./workers/keystone.worker.js";
import { agent } from "./agent.js";
import { registerIdentity, approveIdentity } from "./services/identity.service.js";
import { addTrustedIssuer, getTrustedIssuers } from "./services/trust.service.js";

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

        // Trust now fails closed (empty list trusts nobody), so the gateway's own
        // admin DID must be seeded as a trusted (platformRoot) issuer or every
        // authorization check against its VCs would be denied.
        await addTrustedIssuer({ did, role: "platformRoot" });
        console.log(`[bootstrap] Admin DID ready and trusted: ${did}`);
    } catch (err) {
        console.error("[bootstrap] Failed to create admin DID:", err.message);
    }
};

// Warn loudly if the admin endpoints are left unguarded (local-dev mode).
// In production (DLT_PRODUCTION=1 or NODE_ENV=production) refuse to start when
// the security controls are empty (Mohsen fix 4).
const warnIfAdminGuardDisabled = async () => {
    if (process.env.DLT_PRODUCTION === "1" || process.env.NODE_ENV === "production") {
        const missing = [];
        if (!process.env.KEYSTONE_ADMIN_TOKEN) missing.push("KEYSTONE_ADMIN_TOKEN");
        if (!process.env.AUTHZ_ALLOWED_CIDRS) missing.push("AUTHZ_ALLOWED_CIDRS");
        if (missing.length) {
            console.error(
                `[security] Refusing to start in production: ${missing.join(" and ")} ` +
                `not set. Set them, or unset DLT_PRODUCTION for local dev.`
            );
            process.exit(1);
        }
    }

    if (!process.env.KEYSTONE_ADMIN_TOKEN) {
        console.warn(
            "[security] KEYSTONE_ADMIN_TOKEN is not set — the admin-token guard is " +
            "DISABLED. /api/identity/approve, /api/permit/issue and the batch recover " +
            "endpoints are unprotected. Set KEYSTONE_ADMIN_TOKEN before any non-local use."
        );
    }

    if (!process.env.AUTHZ_ALLOWED_CIDRS) {
        console.warn(
            "[security] AUTHZ_ALLOWED_CIDRS is not set — the network ACL on " +
            "POST /api/authorization/keystone is DISABLED (any caller allowed). " +
            "Set it to the IoTronic network before any non-local use."
        );
    }

    // Belt-and-braces: if a store somehow has DIDs but no trusted issuers, every
    // authorization check would silently deny. Surface that at startup.
    try {
        const trusted = await getTrustedIssuers();
        const dids = await agent.didManagerFind();
        if (dids.length > 0 && trusted.length === 0) {
            console.warn(
                "[security] Trusted-issuer list is EMPTY but DIDs exist — all " +
                "authorization checks will be DENIED until a trusted issuer is added " +
                "(POST /api/identity/trust)."
            );
        }
    } catch { /* non-fatal */ }
};

await connectMongoDB();
await connectSQLite();
await bootstrapAdminDid();
await warnIfAdminGuardDisabled();

// Sepolia anchoring worker (unchanged).
startSyncWorker();

// item 3: automatic batching (60s / 100 events).
startAutoBatchWorker();

// item 6: nightly Keystone<->permits reconcile.
startReconcileWorker();

// items 2 & 4: register RabbitMQ consumers, then connect. startAmqp never throws
// into startup — if the broker is down it retries in the background and the
// gateway keeps serving (spec test C/D).
registerAuditQueueConsumer();
registerKeystoneConsumer();
startAmqp();

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});