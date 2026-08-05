/**
 * Worker profile endpoints backed entirely by the real CanopyNet API.
 * Mounted at /api/workers (replacing the old Postgres-backed router).
 *
 * Only the app's approved worker-management surface is exposed here —
 * worker accounts are provisioned in CanopyNet directly, not through
 * this app, so worker creation is intentionally not proxied:
 *   GET /api/workers
 *   GET/PUT/DELETE /api/workers/{id}
 *   PUT /api/workers/{id}/profile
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

router.get("/", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("GET", "/api/workers", { token });
    res.json({ success: true, data: Array.isArray(data) ? data : [] });
  } catch (error) {
    handleError(res, error, "Failed to fetch workers");
  }
});

router.get("/:id", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("GET", `/api/workers/${req.params.id}`, { token });
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, "Failed to fetch worker");
  }
});

router.put("/:id/profile", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("PUT", `/api/workers/${req.params.id}/profile`, {
      token,
      body: req.body,
    });
    res.json({ success: true, data, message: "Profile updated successfully" });
  } catch (error) {
    handleError(res, error, "Failed to update profile");
  }
});

router.put("/:id", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("PUT", `/api/workers/${req.params.id}`, {
      token,
      body: req.body,
    });
    res.json({ success: true, data, message: "Worker updated successfully" });
  } catch (error) {
    handleError(res, error, "Failed to update worker");
  }
});

router.delete("/:id", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("DELETE", `/api/workers/${req.params.id}`, { token });
    res.json({ success: true, data, message: "Worker deleted successfully" });
  } catch (error) {
    handleError(res, error, "Failed to delete worker");
  }
});

module.exports = router;
