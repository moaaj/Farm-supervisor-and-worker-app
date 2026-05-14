const express = require("express");
const controller = require("./ai.controller");

const router = express.Router();

router.post("/query", controller.queryAssistant);

module.exports = router;
