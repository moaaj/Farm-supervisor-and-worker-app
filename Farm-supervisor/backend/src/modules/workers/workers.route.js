const express = require("express");
const controller = require("./workers.controller");

const router = express.Router();

router.get("/recommendations", controller.recommendWorkers);
router.post("/recommendations", controller.recommendWorkers);

module.exports = router;
