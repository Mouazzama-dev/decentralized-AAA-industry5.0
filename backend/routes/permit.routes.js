import express from "express";

import {
    issue,
    verify,
    list,
    actions
} from "../controllers/permit.controller.js";

import { requireAdminToken } from "../middleware/adminAuth.js";


const router = express.Router();


router.post(
    "/issue",
    requireAdminToken,
    issue
);


router.post(
    "/verify",
    verify
);

router.get(
    "/list",
    list
);

router.get(
    "/actions",
    actions
);



export default router;