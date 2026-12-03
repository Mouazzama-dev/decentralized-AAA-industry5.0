/*
 * Demo publisher — sends test messages to the gateway's RabbitMQ.
 * Resolves amqplib from backend/node_modules (this file lives under backend/).
 *
 * Usage:
 *   node publish.mjs keystone <event_type> <payloadJSON>
 *   node publish.mjs s4t <count> <dup|nodup> <runId>
 */
import amqp from "amqplib";

const [, , cmd, ...rest] = process.argv;
const URL = process.env.RABBITMQ_URL || "amqp://localhost:5672";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const conn = await amqp.connect(URL);
const ch = await conn.createChannel();

if (cmd === "keystone") {
    const [eventType, payloadJson] = rest;
    await ch.assertExchange("keystone", "topic", { durable: true });
    const envelope = {
        "oslo.message": JSON.stringify({
            event_type: eventType,
            payload: JSON.parse(payloadJson)
        })
    };
    ch.publish("keystone", "notifications.info", Buffer.from(JSON.stringify(envelope)));
    console.log(`  published keystone event: ${eventType}`);
} else if (cmd === "s4t") {
    const count = Number(rest[0] || 1);
    const dup = rest[1] === "dup";
    const run = rest[2] || "r";
    await ch.assertQueue("s4t.audit", { durable: true });
    const mk = (i) => JSON.stringify({ board_uuid: "b-demo", iot_action: "status", seq: i, run });

    if (dup) {
        const m = mk(1);
        ch.sendToQueue("s4t.audit", Buffer.from(m));
        ch.sendToQueue("s4t.audit", Buffer.from(m)); // exact duplicate of #1
    }
    for (let i = dup ? 2 : 1; i <= count; i++) {
        ch.sendToQueue("s4t.audit", Buffer.from(mk(i)));
    }
    console.log(`  published ${count} s4t.audit messages${dup ? " (+1 duplicate of #1)" : ""}`);
}

await sleep(400);
await conn.close();
