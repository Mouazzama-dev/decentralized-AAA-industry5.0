import express from "express";

import {
    authorize,
    authorizeKeystone
} from "../controllers/authorization.controller.js";

import { requireAllowedNetwork } from "../middleware/networkAcl.js";


const router = express.Router();


router.post(
    "/check",
    authorize
);


// item 5: IoTronic authorization check. Accepts form fields OR JSON (urlencoded
// parser added here since the app only mounts express.json() globally). Guarded
// by the network ACL — only the configured network may call it.
router.post(
    "/keystone",
    express.urlencoded({ extended: true }),
    requireAllowedNetwork,
    authorizeKeystone
);


export default router;
