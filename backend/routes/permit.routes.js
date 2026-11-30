import express from "express";

import {
    issue,
    verify,
    list,
    actions
} from "../controllers/permit.controller.js";


const router = express.Router();


router.post(
    "/issue",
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