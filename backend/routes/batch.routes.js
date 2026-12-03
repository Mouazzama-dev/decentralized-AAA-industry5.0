import express from "express";

import {
    verifyChain
} from "../services/merkleChain.service.js";


import {
    verifyLocalChain,
    getTamperedLocalBlocks,
    inspectLocalBlock,
    recoverLocalBlock,
    acknowledgeLocalBlock,
    discardLocalBlock
} from "../services/localChain.service.js";


import {
    provider
} from "../blockchain/contract.config.js";


import { closeBatch } from "../services/batchClose.service.js";


import { requireAdminToken } from "../middleware/adminAuth.js";


const router = express.Router();



router.get("/create", async (req, res) => {
    // item 3: batching is automatic (autobatch worker). This route is kept as a
    // manual override for debugging and delegates to the shared closeBatch service.
    try {
        const result = await closeBatch(10);
        if (!result.closed) {
            return res.json({ message: result.reason });
        }
        res.json(result);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});



/*
 * Verifies the integrity of the main chain.
 */
router.get("/verify", async(req,res)=>{

    try{

        const result =
            await verifyChain();

        res
            .status(result.valid ? 200 : 409)
            .json(result);

    }catch(error){

        console.error(error);

        res.status(500).json({

            error:
            error.message

        });

    }

});



/*
 * Verifies the integrity of a single incident's local chain.
 * Pass ?incidentId=INC_xxx to choose which incident to verify.
 */
router.get("/verify-local", async(req,res)=>{

    try{

        const { incidentId } = req.query;

        if(!incidentId){

            return res.status(400).json({

                error:
                "incidentId query parameter is required, " +
                "e.g. /verify-local?incidentId=INC_123"

            });

        }

        const result =
            await verifyLocalChain(incidentId);

        res
            .status(result.valid ? 200 : 409)
            .json(result);

    }catch(error){

        console.error(error);

        res.status(500).json({

            error:
            error.message

        });

    }

});



/*
 * Reports the live network (RPC) state and current chain counts.
 * Used by tests/demos to detect the real network state instead of
 * assuming it.
 */
router.get("/network-status", async(req,res)=>{

    let networkUp = false;

    try{

        await provider.getBlockNumber();
        networkUp = true;

    }catch(error){

        networkUp = false;

    }

    res.json({

        networkUp,

        rpcState:
        networkUp ? "UP" : "DOWN"

    });

});



/*
 * -----------------------------------------------------------------------
 * Admin resolution endpoints — tampered local blocks
 * -----------------------------------------------------------------------
 * These routes are for human-in-the-loop resolution after tampering
 * is detected on a local (offline) chain block.
 *
 * Typical flow:
 *   GET  /tampered                        — see what needs a decision
 *   GET  /local/:batchId/inspect          — compare DB vs SQLite (dry run)
 *   POST /local/:batchId/recover          — fix it from SQLite
 *     OR
 *   POST /local/:batchId/acknowledge      — accept tampered as-is (forensic)
 *     OR
 *   POST /local/:batchId/discard          — permanently drop it (forensic)
 * -----------------------------------------------------------------------
 */



/*
 * Lists all local blocks awaiting admin resolution (status: TAMPERED).
 * Sorted oldest-first so the admin can resolve them in chain order.
 */
router.get("/tampered", async (req, res) => {

    try {

        const blocks =
            await getTamperedLocalBlocks();

        res.json({
            count:  blocks.length,
            blocks
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            error: error.message
        });

    }

});



/*
 * Shows the admin a side-by-side comparison of the tampered block
 * (MongoDB) vs what it should be (rebuilt from SQLite).
 *
 * This is a read-only dry run — no data is changed.
 * Use it before deciding whether to recover, acknowledge, or discard.
 */
router.get("/local/:batchId/inspect", async (req, res) => {

    try {

        const { batchId } = req.params;

        const result =
            await inspectLocalBlock(batchId);

        res.json(result);

    } catch (error) {

        console.error(error);

        const status =
            error.message.includes("not TAMPERED") ||
            error.message.includes("No local block") ? 400 : 500;

        res.status(status).json({
            error: error.message
        });

    }

});



/*
 * Recovers a TAMPERED block by rebuilding it from SQLite.
 *
 * The block is re-chained + re-signed and reset to
 * PENDING_VERIFICATION. The worker will verify and merge it into the
 * main chain on the next cycle.
 *
 * Resolve blocks in chronological order — block N before block N+1.
 */
router.post("/local/:batchId/recover", requireAdminToken, async (req, res) => {

    try {

        const { batchId } = req.params;

        const result =
            await recoverLocalBlock(batchId);

        res.json(result);

    } catch (error) {

        console.error(error);

        const status =
            error.message.includes("not TAMPERED") ||
            error.message.includes("No local block") ? 400 : 500;

        res.status(status).json({
            error: error.message
        });

    }

});



/*
 * Admin acknowledges the tampering and accepts the block as-is.
 *
 * Status -> ACKNOWLEDGED. The block is never anchored but is kept as
 * a forensic record. Use when the admin has reviewed the tampered
 * data and consciously chooses not to recover it.
 */
router.post("/local/:batchId/acknowledge", requireAdminToken, async (req, res) => {

    try {

        const { batchId } = req.params;

        const result =
            await acknowledgeLocalBlock(batchId);

        res.json(result);

    } catch (error) {

        console.error(error);

        const status =
            error.message.includes("not TAMPERED") ||
            error.message.includes("No local block") ? 400 : 500;

        res.status(status).json({
            error: error.message
        });

    }

});



/*
 * Permanently discards a TAMPERED block.
 *
 * Status -> DISCARDED. The block is never anchored but is kept as a
 * forensic record. Use when recovery is not possible (e.g. SQLite
 * events also missing) or the admin decides not to anchor it.
 */
router.post("/local/:batchId/discard", requireAdminToken, async (req, res) => {

    try {

        const { batchId } = req.params;

        const result =
            await discardLocalBlock(batchId);

        res.json(result);

    } catch (error) {

        console.error(error);

        const status =
            error.message.includes("not TAMPERED") ||
            error.message.includes("No local block") ? 400 : 500;

        res.status(status).json({
            error: error.message
        });

    }

});



export default router;