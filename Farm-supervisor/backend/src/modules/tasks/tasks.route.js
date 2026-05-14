const express = require("express");
const controller = require("./tasks.controller");
const validation = require("./tasks.validation");

const router = express.Router();

router.get("/", controller.listTasks);
router.post("/", validation.requireCreateTaskFields, controller.createTask);
router.patch("/:id/status", validation.requireStatusUpdateFields, controller.updateTaskStatus);
router.get("/:id/photos", controller.listTaskPhotos);

module.exports = router;
