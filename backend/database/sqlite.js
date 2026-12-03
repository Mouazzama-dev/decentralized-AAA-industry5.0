import sqlite3 from "sqlite3";
import { open } from "sqlite";


let db;


const connectSQLite = async()=>{


    db = await open({

        filename:
        process.env.SQLITE_PATH || "./audit.db",

        driver:
        sqlite3.Database

    });


    console.log(
        "📦 SQLite Connected"
    );


    await db.exec(`

        CREATE TABLE IF NOT EXISTS events (

            id INTEGER PRIMARY KEY AUTOINCREMENT,

            operatorDid TEXT,

            deviceDid TEXT,

            action TEXT,

            timestamp TEXT,

            status TEXT DEFAULT 'PENDING',

            batchId TEXT,

            txHash TEXT,

            -- item 2: raw audit-queue ingestion
            -- rawPayload: the message bytes exactly as they arrived (base64) — never rebuilt
            -- leafHash:   sha256(raw bytes), the Merkle leaf; UNIQUE => same message twice = one event
            -- source:     'action' (structured) | 's4t.audit' (raw) | 'keystone.authenticate'
            rawPayload TEXT,

            leafHash TEXT,

            source TEXT DEFAULT 'action'

        )

    `);

    // Older DBs created before item 2 won't have the new columns — add them if missing.
    for (const col of [
        "rawPayload TEXT",
        "leafHash TEXT",
        "source TEXT DEFAULT 'action'"
    ]) {
        try {
            await db.exec(`ALTER TABLE events ADD COLUMN ${col}`);
        } catch (e) {
            // "duplicate column name" => already present; ignore.
        }
    }

    // Idempotency: one row per distinct raw message. SQLite treats multiple NULLs as
    // distinct, so pre-existing structured events (leafHash NULL) never collide.
    await db.exec(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_events_leafHash ON events(leafHash)`
    );

    await db.exec(`

        CREATE TABLE IF NOT EXISTS denied_events (

            id INTEGER PRIMARY KEY AUTOINCREMENT,

            operatorDid TEXT,

            machineDid TEXT,

            action TEXT,

            reason TEXT,

            timestamp TEXT

        )

    `);


    return db;

};



const getDB = ()=>{

    if(!db){

        throw new Error(
            "SQLite not initialized"
        );

    }

    return db;

};



export {
    connectSQLite,
    getDB
};