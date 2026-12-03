import express from "express";
import mongoose from "mongoose";
import { getDB } from "../database/sqlite.js";
import { provider } from "../blockchain/contract.config.js";

const router = express.Router();

/*
 * GET /health
 *
 * Liveness/readiness probe for the gateway and its dependencies.
 *
 * Critical dependencies (gateway cannot serve without them) → affect HTTP status:
 *   - mongo   : identity/permit/incident store
 *   - sqlite  : audit event log
 *
 * Non-critical (degraded, not unhealthy) → reported but never fail the probe:
 *   - rpc     : Sepolia RPC. By design the gateway keeps answering while the
 *               chain is offline (events batch locally and merge on recovery),
 *               so RPC being down must NOT mark the gateway unhealthy.
 *
 * Returns 200 when both critical deps are up, 503 otherwise.
 */

const checkMongo = () => {
    // mongoose readyState: 1 = connected
    const connected = mongoose.connection?.readyState === 1;
    return { up: connected, state: mongoose.connection?.readyState ?? null };
};

const checkSqlite = async () => {
    try {
        const db = getDB();
        await db.get("SELECT 1 AS ok");
        return { up: true };
    } catch (err) {
        return { up: false, error: err.message };
    }
};

const checkRpc = async () => {
    try {
        // Short timeout so a dead RPC doesn't hang the probe.
        const blockNumber = await Promise.race([
            provider.getBlockNumber(),
            new Promise((_, reject) =>
                setTimeout(() => reject(new Error("rpc timeout")), 2000)
            )
        ]);
        return { up: true, blockNumber };
    } catch (err) {
        return { up: false, error: err.message };
    }
};

router.get("/", async (req, res) => {
    const [mongo, sqlite, rpc] = await Promise.all([
        Promise.resolve(checkMongo()),
        checkSqlite(),
        checkRpc()
    ]);

    const criticalUp = mongo.up && sqlite.up;

    res.status(criticalUp ? 200 : 503).json({
        status: criticalUp ? (rpc.up ? "ok" : "degraded") : "unhealthy",
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
        dependencies: {
            mongo,
            sqlite,
            rpc  // non-critical: "degraded" when down, gateway still serves
        }
    });
});

export default router;
