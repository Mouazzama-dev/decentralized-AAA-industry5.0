import IdentityModel from "../models/Identity.js";
import { resolveOperatorDid } from "./did-resolver.service.js";
import { checkAuthorization } from "./authorization.service.js";
import { createAuditEvent } from "./audit.service.js";
import { getDB } from "../database/sqlite.js";
import { getVCsByOperator } from "./vc.service.js";

const logDenied = async ({ operatorDid, machineDid, action, reason }) => {
    const db = getDB();
    const timestamp = new Date().toISOString();
    await db.run(
        `INSERT INTO denied_events (operatorDid, machineDid, action, reason, timestamp)
         VALUES (?, ?, ?, ?, ?)`,
        [operatorDid, machineDid, action, reason, timestamp]
    );
};

const performAction = async ({
    credential,
    operatorDid,
    machineDid,
    action
}) => {
    const gates = { g1: null, g2: null, g3a: null, g3b: null, g3c: null };

    // Gate ① — operator DID active (local or on-chain)
    const { active: operatorActive, source: operatorSource } =
        await resolveOperatorDid(operatorDid);

    if (!operatorActive) {
        const reason = "Operator DID not found locally or on-chain";
        gates.g1 = false;
        await logDenied({ operatorDid, machineDid, action, reason });
        return { authorized: false, reason, gates, auditEventId: null };
    }
    gates.g1 = true;

    // Gate ② — machine active in local store
    const store = await IdentityModel.findOne({ key: "main_store" });
    const machineActive = store?.machines.some(m => m.did === machineDid);
    if (!machineActive) {
        const reason = "Machine DID not registered or not yet approved";
        gates.g2 = false;
        await logDenied({ operatorDid, machineDid, action, reason });
        return { authorized: false, reason, gates, auditEventId: null };
    }
    gates.g2 = true;

    // Gates ③a/③b/③c — VC exists, signature valid, action permitted
    const authResult = await checkAuthorization({ credential, operatorDid, machineDid, action });

    if (!authResult.authorized) {
        const fg = authResult.failedGate;
        if (fg === 'g3c')      { gates.g3a = true; gates.g3b = true; gates.g3c = false; }
        else if (fg === 'g3b') { gates.g3a = true; gates.g3b = false; }
        else                   { gates.g3a = false; }
        await logDenied({ operatorDid, machineDid, action, reason: authResult.reason });
        return { authorized: false, reason: authResult.reason, gates, auditEventId: null };
    }
    gates.g3a = true; gates.g3b = true; gates.g3c = true;

    const event = await createAuditEvent({ operatorDid, deviceDid: machineDid, action });

    return {
        authorized: true,
        reason: "Access granted",
        auditEventId: event.id,
        operatorDid,
        operatorSource,
        machineDid,
        action,
        timestamp: event.timestamp,
        gates,
        ...(authResult.offlineMode ? { offlineMode: true } : {})
    };
};

const checkAction = async ({ operatorDid, machineDid, action }) => {
    const vcs = await getVCsByOperator(operatorDid);
    const match = vcs.find(v => v.machineDid === machineDid);
    if (!match) {
        return {
            authorized: false,
            reason: "No credential found for this operator-machine pair",
            gates: { g1: null, g2: null, g3a: false, g3b: null, g3c: null },
            auditEventId: null
        };
    }
    return performAction({ credential: match.credential, operatorDid, machineDid, action });
};

export { performAction, checkAction };
