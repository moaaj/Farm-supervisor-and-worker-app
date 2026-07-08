const express = require("express");
const router = express.Router();
const pool = require("../db/config");
const { parsePagination, buildPaginationMeta } = require("../src/infra/http/pagination");
const cache = require("../src/infra/cache/cache.service");
const { AREA_COLUMNS } = require("../db/column-lists");

// ============================================
// AREAS/PHASES ROUTES
// ============================================

// GET all areas
router.get("/", async (req, res) => {
  try {
    const { status } = req.query;
    const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
    const cacheKey = `areas:list:${status || "all"}:${page}:${limit}`;
    const cached = await cache.get(cacheKey);
    if (cached) {
      return res.json({ success: true, ...cached });
    }

    const params = [];
    let query = `SELECT ${AREA_COLUMNS} FROM areas`;
    let countQuery = "SELECT COUNT(*)::int AS total FROM areas";
    if (status) {
      params.push(status);
      query += ` WHERE status = $${params.length}`;
      countQuery += ` WHERE status = $${params.length}`;
    }
    query += ` ORDER BY name LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    const [result, countResult] = await Promise.all([
      pool.query(query, [...params, limit, offset]),
      pool.query(countQuery, params),
    ]);
    const payload = {
      data: result.rows.map((row) => ({
        id: row.id,
        phaseName: row.name,
        phaseNumber: String(row.id),
        expectedBlocks: 0,
        actualBlocks: 0,
        status: row.status || "Active",
        establishedDate: row.created_at
          ? new Date(row.created_at).toISOString().slice(0, 10)
          : "",
        description: row.description || "",
      })),
      ...buildPaginationMeta({ page, limit, total: countResult.rows[0]?.total || 0 }),
    };
    await cache.set(cacheKey, payload, 60);
    res.json({ success: true, ...payload });
  } catch (error) {
    console.error("Error fetching areas:", error);
    res.status(500).json({ success: false, message: "Failed to fetch areas" });
  }
});

// GET area by ID
router.get("/:id", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, name, description, status, created_at FROM areas WHERE id = $1",
      [req.params.id],
    );
    if (result.rows.length === 0) return res.status(404).json({ success: false, message: "Area not found" });
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    console.error("Error fetching area:", error);
    res.status(500).json({ success: false, message: "Failed to fetch area" });
  }
});

// POST create new area/phase
router.post("/", async (req, res) => {
  try {
    const { phaseName, description, status } = req.body;
    if (!phaseName) return res.status(400).json({ success: false, message: "Phase/Area name is required" });
    const result = await pool.query(
      `INSERT INTO areas (name, description, status)
       VALUES ($1, $2, $3)
       RETURNING ${AREA_COLUMNS}`,
      [phaseName, description || null, status || "Active"],
    );
    await cache.delByPrefix("areas:list:");
    res.status(201).json({ success: true, message: "Area created successfully", data: result.rows[0] });
  } catch (error) {
    console.error("Error creating area:", error);
    res.status(500).json({ success: false, message: "Failed to create area" });
  }
});

// PUT update area/phase
router.put("/:id", async (req, res) => {
  try {
    const { phaseName, description, status } = req.body;
    const result = await pool.query(
      `UPDATE areas
       SET name = COALESCE($1, name),
           description = COALESCE($2, description),
           status = COALESCE($3, status)
       WHERE id = $4
       RETURNING ${AREA_COLUMNS}`,
      [phaseName, description, status, req.params.id],
    );
    if (result.rows.length === 0) return res.status(404).json({ success: false, message: "Area not found" });
    await cache.delByPrefix("areas:list:");
    res.json({ success: true, message: "Area updated successfully", data: result.rows[0] });
  } catch (error) {
    console.error("Error updating area:", error);
    res.status(500).json({ success: false, message: "Failed to update area" });
  }
});

// DELETE area/phase
router.delete("/:id", async (req, res) => {
  try {
    const result = await pool.query("DELETE FROM areas WHERE id = $1 RETURNING id", [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ success: false, message: "Area not found" });
    await cache.delByPrefix("areas:list:");
    res.json({ success: true, message: "Area deleted successfully" });
  } catch (error) {
    console.error("Error deleting area:", error);
    res.status(500).json({ success: false, message: "Failed to delete area" });
  }
});

router.get("/blocks/all", (req, res) => {
  res.json({ success: true, data: [], total: 0, message: "Blocks moved out of in-memory storage." });
});

// GET blocks by area ID
router.get("/:id/blocks", (req, res) => {
  res.json({ success: true, data: [], total: 0, message: "Blocks moved out of in-memory storage." });
});

// POST create new block
router.post("/blocks", (req, res) => {
  res.status(501).json({ success: false, message: "Blocks endpoint requires a dedicated table before use." });
});

// GET block by ID
router.get("/blocks/:id", (req, res) => {
  res.status(501).json({ success: false, message: "Blocks endpoint requires a dedicated table before use." });
});

// PUT update block
router.put("/blocks/:id", (req, res) => {
  res.status(501).json({ success: false, message: "Blocks endpoint requires a dedicated table before use." });
});

// DELETE block
router.delete("/blocks/:id", (req, res) => {
  res.status(501).json({ success: false, message: "Blocks endpoint requires a dedicated table before use." });
});

// ============================================
// TREES ROUTES
// ============================================

// GET all trees
router.get("/trees/all", (req, res) => {
  res.json({ success: true, data: [], total: 0, message: "Trees moved out of in-memory storage." });
});

// GET trees by block name
router.get("/blocks/:blockName/trees", (req, res) => {
  res.json({ success: true, data: [], total: 0, message: "Trees moved out of in-memory storage." });
});

// GET tree by ID
router.get("/trees/:id", (req, res) => {
  res.status(501).json({ success: false, message: "Trees endpoint requires a dedicated table before use." });
});

// POST create new tree
router.post("/trees", (req, res) => {
  res.status(501).json({ success: false, message: "Trees endpoint requires a dedicated table before use." });
});

// PUT update tree
router.put("/trees/:id", (req, res) => {
  res.status(501).json({ success: false, message: "Trees endpoint requires a dedicated table before use." });
});

// DELETE tree
router.delete("/trees/:id", (req, res) => {
  res.status(501).json({ success: false, message: "Trees endpoint requires a dedicated table before use." });
});

module.exports = router;

