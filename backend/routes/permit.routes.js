import express from "express";

import {
    issue,
    verify,
    list,
    actions,
    reconcile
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


// item 6: manual reconcile trigger (admin-guarded)
router.post(
    "/reconcile",
    requireAdminToken,
    reconcile
);



export default router;