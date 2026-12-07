import {
    createAuditEvent,
    getPendingEvents,
    getAllEvents
} from "../services/audit.service.js";

import { getProofForLeaf } from "../services/auditProof.service.js";



const createEvent = async(req,res)=>{


    try {


        const {

            operatorDid,

            deviceDid,

            action

        } = req.body;



        if(
            !operatorDid ||
            !deviceDid ||
            !action
        ){

            return res.status(400).json({

                error:
                "operatorDid, deviceDid and action required"

            });

        }



        const event =
            await createAuditEvent({

                operatorDid,

                deviceDid,

                action

            });



        res.json({

            success:true,

            event

        });



    }
    catch(error){

        res.status(500).json({

            error:error.message

        });

    }

};





const pendingEvents = async(req,res)=>{


    try{


        const events =
            await getPendingEvents();



        res.json(events);



    }
    catch(error){

        res.status(500).json({

            error:error.message

        });

    }

};



const allEvents = async(req,res)=>{
    try{
        const events = await getAllEvents();
        res.json(events);
    }catch(error){
        res.status(500).json({ error:error.message });
    }
};


// item 8: GET /api/audit/proof?leaf=...
const proof = async (req, res) => {
    try {
        const leaf = req.query.leaf;
        if (!leaf) {
            return res.status(400).json({ error: "leaf query parameter is required" });
        }
        const result = await getProofForLeaf(leaf);
        if (!result.found) {
            return res.status(404).json(result);
        }
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

export {
    createEvent,
    pendingEvents,
    allEvents,
    proof
};