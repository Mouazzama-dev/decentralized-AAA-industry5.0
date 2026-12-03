import { closeBatch, pendingEventCount } from "../services/batchClose.service.js";
import { BATCH_INTERVAL_MS, BATCH_MAX_SIZE } from "../config/env.js";

/*
 * Automatic batching   (spec item 3)
 * ----------------------------------
 * Close a batch every BATCH_INTERVAL_MS (60s) OR every BATCH_MAX_SIZE (100)
 * pending events — whichever comes first. No manual GET /api/batch/create.
 *
 * One poll loop handles both triggers:
 *   - size:  pending >= MAX            -> drain in MAX-sized batches now
 *   - time:  MAX > pending > 0 and     -> close one batch
 *            INTERVAL elapsed since last close
 *
 * closeBatch() itself decides MAIN vs LOCAL (offline) chaining; the sync worker
 * does the Sepolia anchoring. This worker never writes to Sepolia.
 */

let running = false;
let lastCloseAt = Date.now();

const POLL_MS = Math.min(BATCH_INTERVAL_MS, 10000);

const tick = async () => {
    if (running) return;
    running = true;
    try {
        let pending = await pendingEventCount();
        if (pending === 0) return;

        // Size trigger — drain everything currently over/at the threshold.
        while (pending >= BATCH_MAX_SIZE) {
            const res = await closeBatch(BATCH_MAX_SIZE);
            if (!res.closed) break;
            lastCloseAt = Date.now();
            console.log(
                `[autobatch] size-trigger closed ${res.batchId} ` +
                `(${res.eventCount} events, chain=${res.chain})`
            );
            pending = await pendingEventCount();
        }

        // Time trigger — close the remainder once the interval has elapsed.
        if (pending > 0 && Date.now() - lastCloseAt >= BATCH_INTERVAL_MS) {
            const res = await closeBatch(BATCH_MAX_SIZE);
            if (res.closed) {
                lastCloseAt = Date.now();
                console.log(
                    `[autobatch] time-trigger closed ${res.batchId} ` +
                    `(${res.eventCount} events, chain=${res.chain})`
                );
            }
        }
    } catch (err) {
        console.error("[autobatch] tick error:", err.message);
    } finally {
        running = false;
    }
};

export const startAutoBatchWorker = () => {
    lastCloseAt = Date.now();
    setInterval(tick, POLL_MS).unref();
    console.log(
        `[autobatch] started — every ${BATCH_INTERVAL_MS}ms or ${BATCH_MAX_SIZE} events`
    );
};
