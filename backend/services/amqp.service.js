import amqp from "amqplib";
import { RABBITMQ_URL } from "../config/env.js";

/*
 * Shared RabbitMQ connection + consumer registry.
 * ------------------------------------------------
 * - One connection for all consumers (s4t.audit, keystone notifications).
 * - Auto-reconnect with a fixed backoff: if RabbitMQ is down or drops, the
 *   gateway keeps serving (authz reads still work) and reconnects in the
 *   background. Nothing here ever throws into startup. (spec test C/D)
 * - Each consumer provides a `setup(channel)` that asserts/binds whatever it
 *   needs and returns the queue name to consume.
 *
 * Consumer shape:
 *   { name, setup: async (ch) => queueName, onMessage: async (msg, ch) => {},
 *     prefetch?, requeueOnError? }
 */

const RETRY_MS = 5000;

const consumers = [];
let connection = null;
let connecting = false;

const attachConsumer = async (c) => {
    try {
        const channel = await connection.createChannel();
        await channel.prefetch(c.prefetch || 10);

        const queue = await c.setup(channel);

        await channel.consume(queue, async (msg) => {
            if (!msg) return;
            try {
                await c.onMessage(msg, channel);
                channel.ack(msg);
            } catch (err) {
                console.error(`[amqp:${c.name}] handler error: ${err.message}`);
                // requeueOnError=true only for idempotent, data-critical consumers
                // (s4t.audit) so a transient DB blip doesn't drop an audit record.
                // Otherwise drop (+log) to avoid poison-message requeue loops.
                // TODO: wire a dead-letter queue for proper poison handling.
                channel.nack(msg, false, Boolean(c.requeueOnError));
            }
        });

        console.log(`[amqp:${c.name}] consuming '${queue}'`);
    } catch (err) {
        console.error(`[amqp:${c.name}] attach failed: ${err.message}`);
    }
};

const establish = async () => {
    if (connecting || connection) return;
    connecting = true;
    try {
        connection = await amqp.connect(RABBITMQ_URL);

        connection.on("error", (e) => console.error(`[amqp] connection error: ${e.message}`));
        connection.on("close", () => {
            console.warn(`[amqp] connection closed — reconnecting in ${RETRY_MS}ms`);
            connection = null;
            setTimeout(establish, RETRY_MS);
        });

        console.log(`[amqp] connected: ${RABBITMQ_URL}`);

        for (const c of consumers) await attachConsumer(c);
    } catch (err) {
        console.warn(`[amqp] connect failed (${err.message}) — retrying in ${RETRY_MS}ms`);
        connection = null;
        setTimeout(establish, RETRY_MS);
    } finally {
        connecting = false;
    }
};

export const registerConsumer = (consumer) => {
    consumers.push(consumer);
};

// Kick off the connection (non-blocking — retries forever in the background).
export const startAmqp = () => {
    establish();
};

export const isAmqpConnected = () => Boolean(connection);
