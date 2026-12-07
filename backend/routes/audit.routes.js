import express from "express";

import {
    createEvent,
    pendingEvents,
    allEvents,
    proof
} from "../controllers/audit.controller.js";



const router = express.Router();



router.post(
    "/event",
    createEvent
);



router.get(
    "/pending",
    pendingEvents
);

router.get(
    "/all",
    allEvents
);

// item 8: Merkle proof for one record
router.get(
    "/proof",
    proof
);



export default router;