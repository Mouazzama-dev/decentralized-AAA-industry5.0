import dotenv from "dotenv";

dotenv.config();

export const PORT = process.env.PORT || 3000;

export const RPC = process.env.RPC;

export const PRIVATE_KEY = process.env.PRIVATE_KEY;

export const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;

export const NETWORK_INCIDENT_CONTRACT_ADDRESS = process.env.NETWORK_INCIDENT_CONTRACT_ADDRESS;

export const ADMIN_WALLET_ADDRESS = (
    process.env.ADMIN_WALLET_ADDRESS || ""
).toLowerCase();

export const MONGO_URI =
    process.env.MONGO_URI || "mongodb://localhost:27017/factory_db";

export const BATCH_SIZE =
    Number(process.env.BATCH_SIZE) || 10;

// RabbitMQ connection string. Consumed by the Keystone (Phase 3/4) and
// s4t.audit (Phase 4) consumers; defined here so it's env-driven from the start.
export const RABBITMQ_URL =
    process.env.RABBITMQ_URL || "amqp://localhost:5672";

// Shared admin token guarding privileged endpoints. The guard middleware reads
// process.env directly (so it also works if this module is unavailable), but we
// surface it here for visibility. Empty => guard disabled (local dev).
export const KEYSTONE_ADMIN_TOKEN = process.env.KEYSTONE_ADMIN_TOKEN || "";

// --- Automatic batching (item 3): close a batch every N ms OR every M events ---
export const BATCH_INTERVAL_MS = Number(process.env.BATCH_INTERVAL_MS) || 60000; // 60s
export const BATCH_MAX_SIZE = Number(process.env.BATCH_MAX_SIZE) || 100;         // 100 events

// --- item 2: s4t.audit queue ---
export const S4T_AUDIT_QUEUE = process.env.S4T_AUDIT_QUEUE || "s4t.audit";

// --- item 4: Keystone notifications ---
export const KEYSTONE_EXCHANGE = process.env.KEYSTONE_EXCHANGE || "keystone";
export const KEYSTONE_ROUTING_KEY = process.env.KEYSTONE_ROUTING_KEY || "notifications.info";

// --- item 5: POST /api/authorization/keystone ---
// DLT_ENFORCE=0 => test mode: always reply "True" but log the real decision.
// Any other value (default) => reply the real decision.
export const DLT_ENFORCE = process.env.DLT_ENFORCE !== "0";

// Network ACL for the authz endpoint ("only our network may call item 5").
// Comma-separated IPv4 CIDRs / exact IPs. Empty => allow all (local dev) + warn.
export const AUTHZ_ALLOWED_CIDRS = (process.env.AUTHZ_ALLOWED_CIDRS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

// --- item 6: nightly reconcile ---
// Hour of day (0-23, server local time) to run the Keystone<->permits reconcile.
export const RECONCILE_HOUR = Number.isInteger(Number(process.env.RECONCILE_HOUR))
    ? Number(process.env.RECONCILE_HOUR)
    : 3;

// Optional JSON map of Keystone role IDs -> role names (admin_iot_project, ...).
// Keystone role_assignment notifications carry the role ID, not the name. If your
// deployment sends IDs, set this so permits resolve to the right action set.
// Example: KEYSTONE_ROLE_ID_MAP='{"<uuid>":"admin_iot_project"}'
export const KEYSTONE_ROLE_ID_MAP = (() => {
    try {
        return JSON.parse(process.env.KEYSTONE_ROLE_ID_MAP || "{}");
    } catch {
        console.warn("[env] KEYSTONE_ROLE_ID_MAP is not valid JSON — ignoring.");
        return {};
    }
})();