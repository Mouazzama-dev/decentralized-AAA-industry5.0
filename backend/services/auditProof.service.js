import crypto from "crypto";
import { getDB } from "../database/sqlite.js";
import { leafOf, generateMerkleRoot, generateMerkleProof, verifyProof } from "./merkle.service.js";
import { verifySignature } from "./signingKey.service.js";
import MerkleChain from "../models/MerkleChain.js";

/*
 * Audit proof   (spec item 8)
 * ---------------------------
 * GET /api/audit/proof?leaf=... returns everything needed to verify one record
 * end to end, with no trust in the gateway:
 *
 *   1. leaf + proof  ─ sha256 up the path ─►  merkleRoot        (inclusion)
 *   2. chainedRoot  == sha256(previousRoot + merkleRoot)        (chaining)
 *   3. signature over "batchId|previousRoot|chainedRoot|eventCount"
 *      verifies against publicKey                               (authenticity)
 *   4. chainedRoot anchored on Sepolia at sepoliaTx             (immutability)
 *
 * The ordered leaves are rebuilt from SQLite (events keep their batchId), so only
 * the chained root is ever anchored — the tree is never stored.
 *
 * NOTE on the hash convention (so external verifiers can reproduce it): an
 * internal Merkle node is sha256(JSON.stringify(leftHex + rightHex)) and the
 * chained root is sha256(previousRoot + merkleRoot) over the raw hex strings.
 */

const sha256Hex = (s) => crypto.createHash("sha256").update(s).digest("hex");

export const getProofForLeaf = async (leaf) => {
    const db = getDB();

    const ev = await db.get(
        `SELECT * FROM events WHERE leafHash = ? AND batchId IS NOT NULL ORDER BY id ASC LIMIT 1`,
        [leaf]
    );

    if (!ev) {
        const pending = await db.get(`SELECT id FROM events WHERE leafHash = ?`, [leaf]);
        return {
            found: false,
            reason: pending ? "leaf not yet batched (still pending)" : "leaf not found"
        };
    }

    const batchId = ev.batchId;
    const events = await db.all(
        `SELECT * FROM events WHERE batchId = ? ORDER BY id ASC`,
        [batchId]
    );

    const leaves = events.map(leafOf);
    const index = leaves.indexOf(leaf);
    if (index === -1) {
        return { found: false, reason: "leaf not found within its batch (inconsistency)" };
    }

    const merkleRoot = generateMerkleRoot(events);
    const proof = generateMerkleProof(leaves, index);
    const proofValid = verifyProof(leaf, proof, merkleRoot);

    const chain = await MerkleChain.findOne({ batchId }).lean();

    // Chaining + signature checks (only when the anchored block is known).
    let chainValid = null;
    let signatureValid = null;
    let signedPayload = null;
    if (chain) {
        chainValid = sha256Hex(chain.previousRoot + merkleRoot) === chain.currentRoot;
        signedPayload = [batchId, chain.previousRoot, chain.currentRoot, chain.eventCount].join("|");
        signatureValid = chain.signature
            ? verifySignature(signedPayload, chain.signature, chain.publicKey)
            : null;
    }

    return {
        found: true,
        leaf,
        batchId,
        index,
        leafCount: leaves.length,

        // 1. inclusion
        merkleRoot,
        proof,                                 // [{ position, hash }] leaf → merkleRoot

        // 2 & 3. chaining + signature (what is actually signed/anchored)
        previousRoot: chain?.previousRoot ?? null,
        chainedRoot: chain?.currentRoot ?? null,
        eventCount: chain?.eventCount ?? null,
        signedPayload,
        signature: chain?.signature ?? null,
        publicKey: chain?.publicKey ?? null,

        // 4. on-chain anchor
        sepoliaTx: chain?.txHash ?? null,
        blockNumber: chain?.blockNumber ?? null,
        anchorStatus: chain?.status ?? "NOT_ANCHORED",

        // the gateway's own end-to-end check (a verifier should redo these)
        verified: { proofValid, chainValid, signatureValid }
    };
};
