import { createBatch } from "./batch.service.js";
import { generateMerkleRoot } from "./merkle.service.js";
import { createChainedRoot } from "./merkleChain.service.js";
import { createLocalChainedRoot } from "./localChain.service.js";
import { createNetworkIncident } from "./networkIncident.service.js";
import { provider } from "../blockchain/contract.config.js";
import NetworkIncident from "../models/NetworkIncident.js";

/*
 * Close one batch and chain its Merkle root.
 * ------------------------------------------
 * Extracted from GET /api/batch/create so the auto-batch worker (item 3) and the
 * (now optional) manual route share exactly one implementation.
 *
 * Decides MAIN vs LOCAL by pinging the RPC live — the sync worker only notices an
 * outage on its 10s cycle, so a batch could be created in the gap. When the chain
 * is offline the root is staged on the local chain and merged on recovery
 * (spec test D). This never calls Sepolia to WRITE here — the sync worker anchors.
 */

const isNetworkUp = async () => {
    try {
        await provider.getBlockNumber();
        return true;
    } catch {
        return false;
    }
};

export const closeBatch = async (limit) => {
    const batch = await createBatch(limit);
    if (!batch) {
        return { closed: false, reason: "No pending events" };
    }

    const root = generateMerkleRoot(batch.events);

    if (!(await isNetworkUp())) {
        let openIncident = await NetworkIncident.findOne({ status: "OPEN" });
        if (!openIncident) {
            openIncident = await createNetworkIncident("RPC_CONNECTION_FAILED");
        }
        const incidentId = openIncident ? openIncident.incidentId : null;

        const localBlock = await createLocalChainedRoot({
            merkleRoot: root,
            eventCount: batch.events.length,
            batchId: batch.batchId,
            incidentId
        });

        return {
            closed: true,
            chain: "LOCAL",
            batchId: batch.batchId,
            eventCount: batch.events.length,
            merkleRoot: root,
            incidentId,
            localBlock
        };
    }

    const chained = await createChainedRoot(root, batch.events.length, batch.batchId);

    return {
        closed: true,
        chain: "MAIN",
        batchId: batch.batchId,
        eventCount: batch.events.length,
        merkleRoot: root,
        events: batch.events,
        chainedRoot: chained
    };
};

// Count of events still awaiting batching — drives the size trigger (item 3).
export const pendingEventCount = async () => {
    const { getDB } = await import("../database/sqlite.js");
    const row = await getDB().get(
        `SELECT COUNT(*) AS n FROM events WHERE status='PENDING'`
    );
    return row?.n ?? 0;
};
