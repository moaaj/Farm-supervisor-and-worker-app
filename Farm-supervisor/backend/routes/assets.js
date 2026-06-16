const express = require("express");
const router = express.Router();
const pool = require("../db/config");
const { parsePagination, buildPaginationMeta } = require("../src/infra/http/pagination");
const { ASSET_COLUMNS } = require("../db/column-lists");

router.get("/", async (req, res) => {
  try {
    const { status, category, location } = req.query;
    const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
    const params = [];
    let query = `SELECT ${ASSET_COLUMNS} FROM assets WHERE 1=1`;
    let countQuery = "SELECT COUNT(*)::int AS total FROM assets WHERE 1=1";
    if (status) {
      params.push(status);
      query += ` AND status = $${params.length}`;
      countQuery += ` AND status = $${params.length}`;
    }
    if (category) {
      params.push(category);
      query += ` AND category = $${params.length}`;
      countQuery += ` AND category = $${params.length}`;
    }
    if (location) {
      params.push(location);
      query += ` AND location = $${params.length}`;
      countQuery += ` AND location = $${params.length}`;
    }
    query += ` ORDER BY id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    const [result, countResult] = await Promise.all([
      pool.query(query, [...params, limit, offset]),
      pool.query(countQuery, params),
    ]);
    res.json({
      success: true,
      data: result.rows,
      ...buildPaginationMeta({ page, limit, total: countResult.rows[0]?.total || 0 }),
    });
  } catch (error) {
    console.error("Error fetching assets:", error);
    res.status(500).json({ success: false, message: "Failed to fetch assets" });
  }
});

// GET asset by ID
router.get("/:id", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${ASSET_COLUMNS} FROM assets WHERE id = $1`,
      [req.params.id],
    );
    if (result.rows.length === 0) return res.status(404).json({ success: false, message: "Asset not found" });
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    console.error("Error fetching asset:", error);
    res.status(500).json({ success: false, message: "Failed to fetch asset" });
  }
});

// POST create new asset
router.post("/", async (req, res) => {
  try {
    const { assetName, assetType, category, status, location } = req.body;
    if (!assetName) return res.status(400).json({ success: false, message: "Asset name is required" });
    const result = await pool.query(
      `INSERT INTO assets (name, type, status, category, location)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${ASSET_COLUMNS}`,
      [assetName, assetType || null, status || "Available", category || null, location || null],
    );
    res.status(201).json({ success: true, message: "Asset created successfully", data: result.rows[0] });
  } catch (error) {
    console.error("Error creating asset:", error);
    res.status(500).json({ success: false, message: "Failed to create asset" });
  }
});

// PUT update asset
router.put("/:id", async (req, res) => {
  try {
    const { assetName, assetType, category, status, location } = req.body;
    const result = await pool.query(
      `UPDATE assets
       SET name = COALESCE($1, name),
           type = COALESCE($2, type),
           category = COALESCE($3, category),
           status = COALESCE($4, status),
           location = COALESCE($5, location)
       WHERE id = $6
       RETURNING ${ASSET_COLUMNS}`,
      [assetName, assetType, category, status, location, req.params.id],
    );
    if (result.rows.length === 0) return res.status(404).json({ success: false, message: "Asset not found" });
    res.json({ success: true, message: "Asset updated successfully", data: result.rows[0] });
  } catch (error) {
    console.error("Error updating asset:", error);
    res.status(500).json({ success: false, message: "Failed to update asset" });
  }
});

// DELETE asset
router.delete("/:id", async (req, res) => {
  try {
    const result = await pool.query("DELETE FROM assets WHERE id = $1 RETURNING id", [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ success: false, message: "Asset not found" });
    res.json({ success: true, message: "Asset deleted successfully" });
  } catch (error) {
    console.error("Error deleting asset:", error);
    res.status(500).json({ success: false, message: "Failed to delete asset" });
  }
});

module.exports = router;

