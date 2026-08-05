/**
 * Attendance endpoints backed entirely by the real CanopyNet API.
 * Mounted at /api/attendance (new — this app had no prior attendance feature).
 *
 * Approved upstream calls only:
 *   POST /api/attendance/clock-in
 *   POST /api/attendance/clock-out
 *   GET  /api/attendance/{workerId}
 *   GET  /api/attendance/daily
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

router.post("/clock-in", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("POST", "/api/attendance/clock-in", {
      token,
      body: { workerId: req.body?.workerId },
    });
    res.json({ success: true, data, message: "Clocked in" });
  } catch (error) {
    handleError(res, error, "Failed to clock in");
  }
});

router.post("/clock-out", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("POST", "/api/attendance/clock-out", {
      token,
      body: { workerId: req.body?.workerId },
    });
    res.json({ success: true, data, message: "Clocked out" });
  } catch (error) {
    handleError(res, error, "Failed to clock out");
  }
});

router.get("/daily", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const date = String(req.query?.date || new Date().toISOString().slice(0, 10));
    const data = await canopyDirectRequest(
      "GET",
      `/api/attendance/daily?date=${encodeURIComponent(date)}`,
      { token },
    );
    res.json({ success: true, data: Array.isArray(data) ? data : [] });
  } catch (error) {
    handleError(res, error, "Failed to fetch daily attendance");
  }
});

router.get("/:workerId", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("GET", `/api/attendance/${req.params.workerId}`, {
      token,
    });
    res.json({ success: true, data: Array.isArray(data) ? data : data ? [data] : [] });
  } catch (error) {
    handleError(res, error, "Failed to fetch attendance history");
  }
});

module.exports = router;
