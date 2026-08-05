/**
 * Area endpoints backed entirely by the real CanopyNet API.
 * Mounted at /api/areas (replacing the old Postgres-backed router), and also
 * used for the area picker during task creation/selection.
 *
 * All operations map 1:1 to documented CanopyNet "Areas" endpoints:
 *   GET/POST /api/areas
 *   GET/PUT/DELETE /api/areas/{id}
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
    const data = await canopyDirectRequest("GET", "/api/areas", { token });
    res.json({ success: true, data: Array.isArray(data) ? data : [] });
  } catch (error) {
    handleError(res, error, "Failed to fetch areas");
  }
});

router.get("/:id", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("GET", `/api/areas/${req.params.id}`, { token });
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, "Failed to fetch area");
  }
});

router.post("/", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("POST", "/api/areas", { token, body: req.body });
    res.status(201).json({ success: true, data });
  } catch (error) {
    handleError(res, error, "Failed to create area");
  }
});

router.put("/:id", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("PUT", `/api/areas/${req.params.id}`, {
      token,
      body: req.body,
    });
    res.json({ success: true, data });
  } catch (error) {
    handleError(res, error, "Failed to update area");
  }
});

router.delete("/:id", async (req, res) => {
  const token = requireToken(req, res);
  if (!token) return;
  try {
    const data = await canopyDirectRequest("DELETE", `/api/areas/${req.params.id}`, { token });
    res.json({ success: true, data, message: "Area deleted successfully." });
  } catch (error) {
    handleError(res, error, "Failed to delete area");
  }
});

module.exports = router;
