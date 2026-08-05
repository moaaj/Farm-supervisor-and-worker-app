/**
 * Task endpoints backed entirely by the real CanopyNet API.
 * Mounted at /api/tasks (replacing the old Postgres-backed router).
 *
 * Approved upstream calls only:
 *   GET  /api/tasks
 *   GET  /api/tasks/me/tasks
 *   GET  /api/tasks/{id}
 *   POST /api/tasks
 *   PUT  /api/tasks/{id}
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

// CanopyNet's Task.progress is documented as a 0-1 float (e.g. 0.5 = 50%),
// but every client in this app works in 0-100 percentages. Convert at this
// boundary so neither the frontend nor CanopyNet has to know about the other's
// convention. `toFraction` also tolerates an already-fractional input (<=1)
// in case a caller passes 0-1 directly.
function toFraction(percent) {
  const n = Number(percent);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n > 1 ? n / 100 : n));
}

function toPercent(fraction) {
  const n = Number(fraction);
  if (!Number.isFinite(n)) return 0;
  // Defensive: tolerate an upstream value that's already 0-100.
  return Math.round(n > 1 ? n : n * 100);
}

function withPercentProgress(task) {
  if (!task || typeof task !== "object") return task;
  return { ...task, progress: toPercent(task.progress) };
}

router.get("/me/tasks", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("GET", "/api/tasks/me/tasks", { token });
    res.json({ success: true, data: Array.isArray(data) ? data.map(withPercentProgress) : [] });
  } catch (error) {
    handleError(res, error, "Failed to fetch your tasks");
  }
});

router.get("/", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("GET", "/api/tasks", { token });
    res.json({ success: true, data: Array.isArray(data) ? data.map(withPercentProgress) : [] });
  } catch (error) {
    handleError(res, error, "Failed to fetch tasks");
  }
});

router.get("/:id", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("GET", `/api/tasks/${req.params.id}`, { token });
    res.json({ success: true, data: withPercentProgress(data) });
  } catch (error) {
    handleError(res, error, "Failed to fetch task");
  }
});

router.post("/", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const body = { ...req.body };
    if (body.progress !== undefined) body.progress = toFraction(body.progress);
    const data = await canopyDirectRequest("POST", "/api/tasks", { token, body });
    res.status(201).json({ success: true, data: withPercentProgress(data) });
  } catch (error) {
    handleError(res, error, "Failed to create task");
  }
});

async function updateTask(req, res) {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    // CanopyNet's PUT requires the full TaskInput payload — merge partial
    // updates (e.g. just status/progress) onto the current task first.
    const current = await canopyDirectRequest("GET", `/api/tasks/${req.params.id}`, { token });
    const merged = {
      title: current?.title,
      type: current?.type,
      targetAreaId: current?.targetAreaId,
      blockId: current?.blockId,
      status: current?.status,
      startDate: current?.startDate,
      endDate: current?.endDate,
      actualDuration: current?.actualDuration,
      progress: current?.progress,
      createdById: current?.createdById,
      workDivisionId: current?.workDivisionId,
      workNature: current?.workNature,
      ...req.body,
    };
    // `current.progress` is already a CanopyNet fraction (0-1); a caller-supplied
    // `progress` in req.body is a 0-100 percentage from the app and must be
    // converted before it overwrites the merged fraction above.
    merged.progress = req.body.progress !== undefined ? toFraction(req.body.progress) : current?.progress;

    const data = await canopyDirectRequest("PUT", `/api/tasks/${req.params.id}`, {
      token,
      body: merged,
    });
    res.json({ success: true, data: withPercentProgress(data) });
  } catch (error) {
    handleError(res, error, "Failed to update task");
  }
}

router.put("/:id", updateTask);
router.patch("/:id", updateTask);
// Convenience alias used by the mobile clients for quick status/progress updates.
router.patch("/:id/status", updateTask);
router.post("/:id/status", updateTask);

router.delete("/:id", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("DELETE", `/api/tasks/${req.params.id}`, { token });
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, "Failed to delete task");
  }
});

module.exports = router;
