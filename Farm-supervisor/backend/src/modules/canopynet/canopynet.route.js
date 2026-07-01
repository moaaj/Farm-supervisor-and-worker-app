const express = require("express");
const controller = require("./canopynet.controller");

const router = express.Router();

router.get("/", controller.getCatalog);
router.all("*", controller.proxyToCanopy);

module.exports = router;
