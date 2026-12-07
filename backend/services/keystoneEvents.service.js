import { KEYSTONE_ROLE_ID_MAP } from "../config/env.js";
import { isKnownRole } from "../config/roleMap.js";
import { getOrCreateUserDid, stopUser } from "./keystoneIdentity.service.js";
import {
    issuePermit,
    revokePermit,
    revokeAllForUser,
    revokeAllForProject
} from "./keystonePermit.service.js";
import { createAuthenticateEvent } from "./audit.service.js";
import { resolveRoleNameApi } from "./keystoneApi.service.js";

/*
 * Keystone CADF event handling   (spec item 4)
 * --------------------------------------------
 * Keystone event                       Gateway action
 * identity.user.created              -> create operator DID, mark active, map user->DID
 * identity.user.deleted / disabled   -> stop the DID, cancel all its permits
 * identity.role_assignment.created   -> issue a permit for (user, project, role)
 * identity.role_assignment.deleted   -> cancel that permit at once
 * identity.project.deleted           -> cancel all permits of that project
 * identity.authenticate              -> save the login (success/failure) as an event
 *
 * Messages arrive on exchange `keystone`, routing key `notifications.info`,
 * wrapped in an oslo.messaging envelope. This module is pure dispatch so it can
 * be unit-tested without a broker.
 */

const first = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== "");

// Unwrap the oslo.messaging envelope and pull out { eventType, payload }.
// oslo.message is a JSON string on the wire, but may be an object in fixtures —
// handle both. Also tolerate a fixture wrapper that nests under `message`.
export const parseNotification = (rawBuffer) => {
    let body = JSON.parse(Buffer.from(rawBuffer).toString("utf8"));

    // Optional fixture wrapper { routing_key, exchange, event_type, message: {...} }
    if (body.message && (body.message["oslo.message"] || body.message["oslo.version"])) {
        body = body.message;
    }

    if (body["oslo.message"]) {
        const m = body["oslo.message"];
        body = typeof m === "string" ? JSON.parse(m) : m;
    }

    const eventType = first(body.event_type, body.eventType, body.action);
    const payload = body.payload || body;
    return { eventType, payload };
};

// Keystone role_assignment notifications carry the role ID, not the name. Resolve
// it: already a known name -> use it; in the static id->name map -> map it; else
// ask the Keystone API (dynamic, Mohsen fix 6); otherwise pass through (issuePermit
// will reject an unknown role, logged below).
const resolveRoleName = async (role) => {
    if (!role) return null;
    if (isKnownRole(role)) return role;
    if (KEYSTONE_ROLE_ID_MAP[role]) return KEYSTONE_ROLE_ID_MAP[role];
    const apiName = await resolveRoleNameApi(role);
    if (apiName) return apiName;
    return role;
};

/*
 * Handle one raw Keystone notification. Returns a small result object describing
 * what was done (handy for tests/logs). Unknown event types are ignored.
 */
export const handleKeystoneNotification = async (rawBuffer) => {
    const { eventType, payload } = parseNotification(rawBuffer);

    switch (eventType) {
        case "identity.user.created": {
            const userId = first(payload.target?.id, payload.resource_info, payload.user);
            if (!userId) return { eventType, skipped: "no user id" };
            const did = await getOrCreateUserDid(userId);
            return { eventType, userId, did };
        }

        case "identity.user.deleted":
        case "identity.user.disabled": {
            const userId = first(payload.target?.id, payload.resource_info, payload.user);
            if (!userId) return { eventType, skipped: "no user id" };
            const did = await stopUser(userId);
            const revoked = await revokeAllForUser(userId);
            return { eventType, userId, did, permitsRevoked: revoked };
        }

        case "identity.role_assignment.created": {
            const userId = first(payload.user, payload.initiator?.id);
            const projectId = first(payload.project, payload.target?.project_id);
            const role = await resolveRoleName(first(payload.role, payload.role_id));
            if (!userId || !projectId || !role) {
                return { eventType, skipped: "missing user/project/role" };
            }
            try {
                const permit = await issuePermit({ keystoneUserId: userId, projectId, role });
                return { eventType, userId, projectId, role, permitId: permit._id };
            } catch (err) {
                console.warn(`[keystone] role_assignment.created not issued: ${err.message}`);
                return { eventType, userId, projectId, role, error: err.message };
            }
        }

        case "identity.role_assignment.deleted": {
            const userId = first(payload.user, payload.initiator?.id);
            const projectId = first(payload.project, payload.target?.project_id);
            const role = await resolveRoleName(first(payload.role, payload.role_id));
            if (!userId || !projectId || !role) {
                return { eventType, skipped: "missing user/project/role" };
            }
            const permit = await revokePermit({ keystoneUserId: userId, projectId, role });
            return { eventType, userId, projectId, role, revoked: Boolean(permit) };
        }

        case "identity.project.deleted": {
            const projectId = first(payload.target?.id, payload.resource_info, payload.project);
            if (!projectId) return { eventType, skipped: "no project id" };
            const revoked = await revokeAllForProject(projectId);
            return { eventType, projectId, permitsRevoked: revoked };
        }

        case "identity.authenticate": {
            const userId = first(payload.initiator?.id, payload.user, payload.resource_info);
            const outcome = first(payload.outcome, "unknown");
            const { inserted } = await createAuthenticateEvent({ userId, outcome, rawBuffer });
            return { eventType, userId, outcome, stored: inserted };
        }

        default:
            return { eventType, ignored: true };
    }
};
