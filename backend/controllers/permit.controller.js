import {
    issuePermit,
    verifyCredential,
    storeIssuedVC,
    getVCsByOperator
} from "../services/vc.service.js";

import { runReconcile } from "../services/reconcile.service.js";



const issue = async(req,res)=>{


    try{

        const {
            issuerDid,
            holderDid,
            machineDid,
            actions,
            opName,
            devName,
            exp
        } = req.body;


        const credential =
            await issuePermit({
                issuerDid,
                holderDid,
                machineDid,
                actions
            });

        await storeIssuedVC({
            opDid: holderDid,
            opName: opName || holderDid,
            machineDid,
            devName: devName || machineDid,
            actions,
            exp: exp || null,
            credential
        });

        res.json({

            success:true,

            credential

        });


    }catch(error){

        res.status(500).json({
            error:error.message
        });

    }

};



const verify = async(req,res)=>{


    try{


        const result =
            await verifyCredential(
                req.body.credential
            );


        res.json(result);


    }catch(error){

        res.status(500).json({
            error:error.message
        });

    }

};



const list = async (req, res) => {
    try {
        const { did } = req.query;
        if (!did) return res.status(400).json({ error: "did query param required" });
        const credentials = await getVCsByOperator(did);
        res.json({ credentials });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// GET /permit/actions?operatorDid=X&machineDid=Y
// Returns the allowed actions from the operator's stored VC for a specific device.
// Used by Mansur's device service to populate the actions menu in the AR panel.
const actions = async (req, res) => {
    try {
        const { operatorDid, machineDid } = req.query;
        if (!operatorDid || !machineDid) {
            return res.status(400).json({ error: "operatorDid and machineDid query params required" });
        }
        const vcs = await getVCsByOperator(operatorDid);
        const match = vcs.find(v => v.machineDid === machineDid);
        if (!match) {
            return res.status(404).json({ error: "No credential found for this operator-device pair" });
        }
        res.json({
            operatorDid,
            machineDid,
            allowedActions: match.actions || [],
            exp: match.exp || null
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// item 6: manually trigger the Keystone<->permits reconcile. Body may contain
// { assignments: [{keystoneUserId, projectId, role}] } to reconcile against a
// snapshot (tests/ops); otherwise it uses the configured Keystone source.
const reconcile = async (req, res) => {
    try {
        const assignments = Array.isArray(req.body?.assignments)
            ? req.body.assignments
            : null;
        const result = await runReconcile(assignments);
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

export {
    issue,
    verify,
    list,
    actions,
    reconcile
};