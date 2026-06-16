const tasksService = require("./tasks.service");

async function listTasks(req, res) {
  try {
    const result = await tasksService.listTasks(req.query || {});
    res.json({ success: true, data: result.data, page: result.page, limit: result.limit, total: result.total, totalPages: result.totalPages });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message || "Failed to fetch tasks" });
  }
}

async function createTask(req, res) {
  try {
    const result = await tasksService.createTask(req.body || {});
    const data = result.data;

    const statusCode = result.created ? 201 : 200;
    res.status(statusCode).json({
      success: true,
      data,
      message: result.created ? "Task created successfully" : "Idempotent replay: existing task returned",
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || "Failed to create task" });
  }
}

async function updateTaskStatus(req, res) {
  try {
    const { id } = req.params;
    const { status, progress, workerId, expectedUpdatedAt } = req.body || {};
    const result = await tasksService.updateTaskStatus(
      id,
      status,
      progress,
      workerId,
      expectedUpdatedAt,
    );

    if (result.kind === "not_found") {
      return res.status(404).json({ success: false, error: "Task not found" });
    }
    if (result.kind === "forbidden") {
      return res.status(403).json({ success: false, error: "Only assigned worker can update task" });
    }
    if (result.kind === "conflict") {
      return res
        .status(409)
        .json({ success: false, error: "Task was updated by another request. Please retry." });
    }
    if (result.kind === "invalid_transition") {
      return res.status(400).json({ success: false, error: result.message });
    }
    const data = result.data;

    res.json({ success: true, data, message: `Status updated to ${status}` });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message || "Failed to update status" });
  }
}

async function listTaskPhotos(req, res) {
  try {
    const { id } = req.params;
    const result = await tasksService.getTaskPhotos(id, req.query || {});
    res.json({ success: true, data: result.data, page: result.page, limit: result.limit, total: result.total, totalPages: result.totalPages });
  } catch (error) {
    res.status(500).json({ success: false, error: "Failed to fetch task photos" });
  }
}

module.exports = {
  listTasks,
  createTask,
  updateTaskStatus,
  listTaskPhotos,
};
