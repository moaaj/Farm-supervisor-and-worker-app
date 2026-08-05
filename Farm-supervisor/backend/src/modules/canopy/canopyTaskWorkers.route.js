/**
 * Task ↔ Worker assignment endpoints backed by the real CanopyNet API.
 * Mounted at /api/task-workers. Needed to support "assign task to worker" —
 * CanopyNet's Task object itself has no assignee field; assignment is a
 * separate documented resource in the same Swagger spec as Tasks.
 *
 * Maps 1:1 to documented CanopyNet endpoints:
 *   POST /api/task-workers
 *   GET  /api/task-workers/task/{taskId}
 *   DELETE /api/task-workers/{id}
 */
const express = require("express");
const { canopyDirectRequest, bearerFromReq } = require("./canopyDirect.client");

const router = express.Router();

function requireToken(req, res) {
  const token = bearerFromReq(req);
  if (!token) {
    res.status(401).json({ success: false, error: "Authorization required" });
    return null;
  }
  return token;
}

function handleError(res, error, fallback) {
  const status = Number(error?.status) || 502;
  res.status(status).json({ success: false, error: error?.message || fallback });
}

router.post("/", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("POST", "/api/task-workers", {
      token,
      body: req.body,
    });
    res.status(201).json({ success: true, data });
  } catch (error) {
    handleError(res, error, "Failed to assign worker to task");
  }
});

router.get("/task/:taskId", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("GET", `/api/task-workers/task/${req.params.taskId}`, {
      token,
    });
    res.json({ success: true, data: Array.isArray(data) ? data : [] });
  } catch (error) {
    handleError(res, error, "Failed to fetch task assignment");
  }
});

router.delete("/:id", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("DELETE", `/api/task-workers/${req.params.id}`, {
      token,
    });
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, "Failed to remove task assignment");
  }
});

module.exports = router;
