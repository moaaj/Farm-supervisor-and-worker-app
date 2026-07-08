const express = require("express");
const controller = require("./canopynet.controller");

const router = express.Router();

router.get("/", controller.getCatalog);
router.get("/blocks", controller.getAllBlocks);
router.all("*", controller.proxyToCanopy);

module.exports = router;
