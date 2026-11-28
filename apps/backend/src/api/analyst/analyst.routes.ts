import { Router } from "express";

import * as controller from "./analyst.controller.js";

const router: Router = Router();

// POST /api/v1/analyst/token — mint LiveKit join token for the analyst agent
router.post("/token", controller.createAnalystTokenHandler);

export default router;
