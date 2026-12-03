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