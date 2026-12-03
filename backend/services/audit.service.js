import crypto from "crypto";
import { getDB } from "../database/sqlite.js";


const sha256Hex = (buf) =>
    crypto.createHash("sha256").update(buf).digest("hex");


/*
 * item 2: ingest one raw message from the s4t.audit queue.
 * - The message bytes are stored EXACTLY as they arrive (base64), never rebuilt.
 * - The Merkle leaf is sha256(raw bytes).
 * - Idempotent: INSERT OR IGNORE on the UNIQUE leafHash means the same message
 *   twice yields one event, not two.
 * Returns { inserted, leafHash }.
 */
const ingestRawAuditEvent = async (rawBuffer) => {
    const db = getDB();

    const leafHash = sha256Hex(rawBuffer);
    const rawB64 = Buffer.from(rawBuffer).toString("base64");
    const timestamp = new Date().toISOString();

    const result = await db.run(
        `
        INSERT OR IGNORE INTO events
            (rawPayload, leafHash, source, timestamp, status)
        VALUES
            (?, ?, 's4t.audit', ?, 'PENDING')
        `,
        [rawB64, leafHash, timestamp]
    );

    return { inserted: result.changes > 0, leafHash };
};


/*
 * item 4: record a Keystone login (identity.authenticate) as an audit event.
 * Stored structured (so it is still anchored via batching), and made idempotent
 * by deriving the leaf from the raw notification bytes.
 * Returns { inserted, leafHash }.
 */
const createAuthenticateEvent = async ({ userId, outcome, rawBuffer }) => {
    const db = getDB();

    const leafHash = rawBuffer ? sha256Hex(rawBuffer) : null;
    const rawB64 = rawBuffer ? Buffer.from(rawBuffer).toString("base64") : null;
    const timestamp = new Date().toISOString();

    const result = await db.run(
        `
        INSERT OR IGNORE INTO events
            (operatorDid, action, timestamp, status, source, rawPayload, leafHash)
        VALUES
            (?, ?, ?, 'PENDING', 'keystone.authenticate', ?, ?)
        `,
        [
            userId || null,
            `authenticate.${outcome || "unknown"}`,
            timestamp,
            rawB64,
            leafHash
        ]
    );

    return { inserted: result.changes > 0, leafHash };
};


const createAuditEvent = async ({
    operatorDid,
    deviceDid,
    action
}) => {


    const db = getDB();


    const timestamp =
        new Date().toISOString();



    const result = await db.run(

        `
        INSERT INTO events
        (
            operatorDid,
            deviceDid,
            action,
            timestamp,
            status
        )

        VALUES
        (?, ?, ?, ?, ?)

        `,

        [
            operatorDid,
            deviceDid,
            action,
            timestamp,
            "PENDING"
        ]

    );


    return {

        id: result.lastID,

        operatorDid,

        deviceDid,

        action,

        timestamp,

        status:"PENDING"

    };

};



const getPendingEvents = async()=>{


    const db = getDB();


    const events =
        await db.all(

        `
        SELECT *
        FROM events
        WHERE status='PENDING'
        ORDER BY id ASC
        `

    );


    return events;

};



const getAllEvents = async () => {
    const db = getDB();
    return db.all(`SELECT * FROM events ORDER BY id DESC LIMIT 200`);
};

export {
    createAuditEvent,
    ingestRawAuditEvent,
    createAuthenticateEvent,
    getPendingEvents,
    getAllEvents
};