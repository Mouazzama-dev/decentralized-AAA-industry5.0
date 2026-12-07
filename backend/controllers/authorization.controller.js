import {
    checkAuthorization
} from "../services/authorization.service.js";

import { hasPermit } from "../services/keystonePermit.service.js";
import { DLT_ENFORCE } from "../config/env.js";


const authorize = async(req,res)=>{


    try{


        const result =
            await checkAuthorization(req.body);


        res.json(result);


    }
    catch(error){

        res.status(500).json({
            error:error.message
        });

    }


};


/*
 * POST /api/authorization/keystone   (spec item 5)
 * ------------------------------------------------
 * IoTronic calls this before each change on a board. Accepts form fields OR JSON,
 * nested (target/credentials) OR flat:
 *   target      = { board_uuid, board_project, iot_action }
 *   credentials = { user_id, project_id, roles }
 *
 * Replies the plain text "True" iff the user holds a valid permit for that
 * project and action. Anything else = no. Answers in < 200 ms and never calls
 * Sepolia (hasPermit verifies the permit VC offline against a cached DID doc).
 *
 * DLT_ENFORCE=0 => test mode: always reply "True" but log the real decision.
 */
// oslo.policy can POST form fields where `target` and `credentials` are JSON
// STRINGS; JSON bodies send them as objects. Parse a string form of either.
const asObject = (v) => {
    if (v && typeof v === "object") return v;
    if (typeof v === "string") {
        try { return JSON.parse(v); } catch { return {}; }
    }
    return {};
};

const extractAuthzInput = (body = {}) => {
    const target = asObject(body.target);
    const credentials = asObject(body.credentials);

    const userId = credentials.user_id ?? body.user_id ?? body.userId;
    const projectId =
        target.board_project ?? credentials.project_id ?? body.board_project ?? body.project_id;
    const action = target.iot_action ?? body.iot_action ?? body.action;

    let roles = credentials.roles ?? body.roles;
    if (typeof roles === "string") {
        roles = roles.split(",").map((s) => s.trim()).filter(Boolean);
    }

    return { userId, projectId, action, roles };
};

const authorizeKeystone = async (req, res) => {
    const t0 = Date.now();
    const sendText = (decision) =>
        res.type("text/plain").send(decision ? "True" : "False");

    try {
        const { userId, projectId, action } = extractAuthzInput(req.body);

        if (!userId || !projectId || !action) {
            console.warn(
                `[authz] missing fields user=${userId} project=${projectId} action=${action} -> deny`
            );
            // "Anything else means no." Test mode still replies True.
            return sendText(!DLT_ENFORCE);
        }

        const allowed = await hasPermit({ userId, projectId, action });
        const reply = DLT_ENFORCE ? allowed : true;

        console.log(
            `[authz] user=${userId} project=${projectId} action=${action} ` +
            `decision=${allowed} reply=${reply} enforce=${DLT_ENFORCE} ${Date.now() - t0}ms`
        );

        return sendText(reply);
    } catch (error) {
        console.error(`[authz] error after ${Date.now() - t0}ms: ${error.message}`);
        // Fail closed when enforcing; test mode still replies True.
        return sendText(!DLT_ENFORCE);
    }
};



export {
    authorize,
    authorizeKeystone
};