import { registerConsumer } from "../services/amqp.service.js";
import { ingestRawAuditEvent } from "../services/audit.service.js";
import { S4T_AUDIT_QUEUE } from "../config/env.js";

/*
 * s4t.audit consumer   (spec item 2)
 * ----------------------------------
 * Listen to the RabbitMQ queue s4t.audit. Store each message EXACTLY as it
 * arrives; the Merkle leaf is sha256(raw bytes); the JSON is never rebuilt; the
 * same message twice yields one event (idempotent on the leaf hash).
 */
export const registerAuditQueueConsumer = () => {
    registerConsumer({
        name: "s4t.audit",
        prefetch: 50,
        requeueOnError: true, // idempotent + data-critical: don't drop on a transient blip
        setup: async (channel) => {
            // Durable so messages survive a broker restart. We only consume here;
            // the queue is owned/declared by Stack4Things, assert is idempotent.
            await channel.assertQueue(S4T_AUDIT_QUEUE, { durable: true });
            return S4T_AUDIT_QUEUE;
        },
        onMessage: async (msg) => {
            const { inserted, leafHash } = await ingestRawAuditEvent(msg.content);
            if (inserted) {
                console.log(`[s4t.audit] stored event leaf=${leafHash.slice(0, 12)}…`);
            } else {
                console.log(`[s4t.audit] duplicate ignored leaf=${leafHash.slice(0, 12)}…`);
            }
        }
    });
};
