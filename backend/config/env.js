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