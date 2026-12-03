import { registerConsumer } from "../services/amqp.service.js";
import { handleKeystoneNotification } from "../services/keystoneEvents.service.js";
import { KEYSTONE_EXCHANGE, KEYSTONE_ROUTING_KEY } from "../config/env.js";

/*
 * Keystone notifications consumer   (spec item 4)
 * -----------------------------------------------
 * Listen to exchange `keystone` (topic), routing key `notifications.info`,
 * and react to identity.* events (CADF). Dispatch lives in keystoneEvents.service.
 */
export const registerKeystoneConsumer = () => {
    registerConsumer({
        name: "keystone",
        // prefetch 1: process identity.* events one at a time so a user's lifecycle
        // stays ordered (user.created before its role_assignment.created, etc.) and
        // concurrent handlers don't race to create the same DID.
        prefetch: 1,
        requeueOnError: false, // event shapes vary; drop+log rather than poison-loop
        setup: async (channel) => {
            await channel.assertExchange(KEYSTONE_EXCHANGE, "topic", { durable: true });
            // Durable, named queue so we don't miss events across a restart.
            const q = await channel.assertQueue("gateway.keystone.notifications", {
                durable: true
            });
            await channel.bindQueue(q.queue, KEYSTONE_EXCHANGE, KEYSTONE_ROUTING_KEY);
            return q.queue;
        },
        onMessage: async (msg) => {
            const result = await handleKeystoneNotification(msg.content);
            if (result?.ignored) {
                console.log(`[keystone] ignored event ${result.eventType}`);
            } else if (result?.skipped) {
                console.warn(`[keystone] ${result.eventType} skipped: ${result.skipped}`);
            } else {
                console.log(`[keystone] handled ${result.eventType}`, {
                    ...result,
                    eventType: undefined
                });
            }
        }
    });
};
