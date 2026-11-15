import express from "express";

import {
    createEvent,
    pendingEvents,
    allEvents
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



export default router;