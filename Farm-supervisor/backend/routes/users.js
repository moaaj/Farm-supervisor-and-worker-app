const express = require("express");
const pool = require("../db/config");
const { hashPassword } = require("../utils/auth");
const { parsePagination, buildPaginationMeta } = require("../src/infra/http/pagination");
const { requireAuth, requireRole } = require("../src/middleware/auth");
const realtimeEmitter = require("../src/realtime/event-emitter");

const TASK_STATS_SUBQUERY = `
  SELECT
    assigned_to_id,
    COUNT(*) FILTER (WHERE status = 'Completed') AS completed_tasks,
    COUNT(*) FILTER (WHERE status IN ('Pending', 'In Progress')) AS active_tasks,
    COALESCE(SUM(
      CASE
        WHEN status = 'Completed' THEN
          GREATEST(
            EXTRACT(EPOCH FROM (updated_at - created_at)) / 3600.0,
            1
          )
        ELSE 0
      END
    ), 0) AS hours_worked,
    ROUND(COUNT(*) FILTER (WHERE status = 'Completed')::numeric / NULLIF(COUNT(*), 0) * 50) / 10 AS rating
  FROM tasks
  WHERE assigned_to_id IS NOT NULL
  GROUP BY assigned_to_id
`;

const VALID_ROLES = ["worker", "supervisor"];

function normalizeRole(value, fallback = null) {
  if (!value) return fallback;
  const role = String(value).toLowerCase();
  if (!VALID_ROLES.includes(role)) return null;
  return role;
}

async function fetchUsers({ role, status, availability, location, id, page = 1, limit = 50, includePagination = false }) {
  const params = [];
  let where = "WHERE 1=1";

  const normalizedRole = normalizeRole(role);
  if (normalizedRole) {
    params.push(normalizedRole);
    where += ` AND u.role = $${params.length}`;
  }
  if (status) {
    params.push(status);
    where += ` AND u.status = $${params.length}`;
  }
  if (availability) {
    params.push(availability);
    where += ` AND w.availability = $${params.length}`;
  }
  if (location) {
    params.push(location);
    where += ` AND w.location = $${params.length}`;
  }
  if (id !== undefined && id !== null) {
    params.push(Number(id));
    where += ` AND u.id = $${params.length}`;
  }

  const pagination = parsePagination({ page, limit }, { defaultLimit: 50, maxLimit: 100 });
  const { offset } = pagination;
  const paginationParams = includePagination ? [...params, pagination.limit, offset] : params;
  const paginationSql = includePagination
    ? ` LIMIT $${params.length + 1} OFFSET $${params.length + 2}`
    : "";

  const result = await pool.query(
    `SELECT
      u.id,
      u.role,
      u.full_name AS name,
      u.email,
      u.username,
      u.phone,
      u.status,
      u.created_at,
      w.expertise,
      w.availability,
      w.experience,
      w.suitability_score,
      w.current_tasks,
      w.location,
      w.remarks,
      COALESCE(stats.completed_tasks, 0) AS tasks_completed,
      COALESCE(stats.active_tasks, 0) AS current_tasks_count,
      COALESCE(stats.hours_worked, 0) AS hours_worked,
      COALESCE(stats.rating, 0) AS rating
     FROM users u
     LEFT JOIN workers w ON w.id = u.id
     LEFT JOIN (${TASK_STATS_SUBQUERY}) stats ON stats.assigned_to_id = u.id
     ${where}
     ORDER BY u.id
     ${paginationSql}`,
    paginationParams,
  );

  const users = result.rows.map((row) => ({
    id: row.id,
    role: row.role,
    name: row.name,
    email: row.email,
    username: row.username,
    phone: row.phone || "",
    status: row.status,
    skills: row.expertise || [],
    expertise: row.expertise || [],
    availability: row.availability || null,
    experience: row.experience ?? null,
    suitability_score: row.suitability_score ?? null,
    currentTasks: Number(row.current_tasks_count) || 0,
    tasksCompleted: Number(row.tasks_completed) || 0,
    hoursWorked: Number(row.hours_worked) || 0,
    rating: Number(row.rating) || 0,
    location: row.location || null,
    remarks: row.remarks || "",
    joinDate: row.created_at,
  }));
  if (!includePagination) return users;

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM users u
     LEFT JOIN workers w ON w.id = u.id
     ${where}`,
    params,
  );
  return {
    users,
    pagination: buildPaginationMeta({
      page: pagination.page,
      limit: pagination.limit,
      total: countResult.rows[0]?.total || 0,
    }),
  };
}

function createUsersRouter(options = {}) {
  const router = express.Router();
  const defaultRole = normalizeRole(options.defaultRole);

  router.get("/", async (req, res) => {
    try {
      const result = await fetchUsers({
        ...req.query,
        role: defaultRole || req.query.role,
        includePagination: true,
      });
      res.json({ success: true, data: result.users, ...result.pagination });
    } catch (error) {
      console.error("Error fetching users:", error);
      res.status(500).json({ success: false, message: "Failed to fetch users" });
    }
  });

  router.get("/:id", async (req, res) => {
    try {
      const users = await fetchUsers({
        role: defaultRole || req.query.role,
        id: req.params.id,
      });
      const user = users[0];
      if (!user) return res.status(404).json({ success: false, message: "User not found" });
      res.json({ success: true, data: user });
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ success: false, message: "Failed to fetch user" });
    }
  });

  router.post("/", requireAuth, requireRole("supervisor"), async (req, res) => {
    try {
      const role = normalizeRole(defaultRole || req.body.role, "worker");
      if (!role) return res.status(400).json({ success: false, message: "Role must be worker or supervisor" });
      const { name, email, username, phone, password } = req.body;
      if (!name || !email) {
        return res.status(400).json({ success: false, message: "Name and email are required" });
      }
      const normalizedEmail = String(email).toLowerCase();
      const normalizedUsername = String(username || normalizedEmail.split("@")[0]).toLowerCase();
      const existing = await pool.query(
        "SELECT id FROM users WHERE lower(email) = $1 OR lower(username) = $2",
        [normalizedEmail, normalizedUsername],
      );
      if (existing.rows.length > 0) {
        return res.status(409).json({ success: false, message: "Email or username already exists" });
      }

      const userResult = await pool.query(
        `INSERT INTO users (role, full_name, email, username, password_hash, status, phone)
         VALUES ($1, $2, $3, $4, $5, 'Active', $6)
         RETURNING id`,
        [role, name, normalizedEmail, normalizedUsername, hashPassword(password || "password123"), phone || null],
      );
      const userId = userResult.rows[0].id;
      if (role === "worker") {
        const { skills, availability, experience, location, remarks } = req.body;
        await pool.query(
          `INSERT INTO workers (id, expertise, availability, experience, location, remarks)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            userId,
            Array.isArray(skills) ? skills : typeof skills === "string" ? skills.split(",").map((s) => s.trim()) : [],
            availability || "Available",
            experience || 0,
            location || "Block A",
            remarks || "",
          ],
        );
      } else {
        await pool.query("INSERT INTO supervisors (id) VALUES ($1) ON CONFLICT (id) DO NOTHING", [userId]);
      }

      const users = await fetchUsers({ role, id: userId });
      const created = users[0];
      if (role === "worker" && created) {
        realtimeEmitter.emitWorkerCreated(created);
      }
      res.status(201).json({ success: true, message: `${role} created successfully`, data: created });
    } catch (error) {
      console.error("Error creating user:", error);
      res.status(500).json({ success: false, message: "Failed to create user" });
    }
  });

  router.put("/:id", requireAuth, requireRole("supervisor"), async (req, res) => {
    try {
      const userId = Number(req.params.id);
      const roleResult = await pool.query("SELECT role FROM users WHERE id = $1", [userId]);
      if (roleResult.rows.length === 0) return res.status(404).json({ success: false, message: "User not found" });
      const role = roleResult.rows[0].role;

      const { name, email, phone, status } = req.body;
      await pool.query(
        `UPDATE users
         SET full_name = COALESCE($1, full_name),
             email = COALESCE($2, email),
             phone = COALESCE($3, phone),
             status = COALESCE($4, status),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $5`,
        [name, email ? String(email).toLowerCase() : null, phone, status, userId],
      );

      if (role === "worker") {
        const { skills, availability, experience, suitability_score, location, remarks } = req.body;
        await pool.query(
          `UPDATE workers
           SET expertise = COALESCE($1, expertise),
               availability = COALESCE($2, availability),
               experience = COALESCE($3, experience),
               suitability_score = COALESCE($4, suitability_score),
               location = COALESCE($5, location),
               remarks = COALESCE($6, remarks),
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $7`,
          [
            Array.isArray(skills) ? skills : typeof skills === "string" ? skills.split(",").map((s) => s.trim()) : null,
            availability,
            experience,
            suitability_score,
            location,
            remarks,
            userId,
          ],
        );
      }

      const users = await fetchUsers({ role, id: userId });
      const updated = users[0];
      res.json({ success: true, message: "User updated successfully", data: updated });
    } catch (error) {
      console.error("Error updating user:", error);
      res.status(500).json({ success: false, message: "Failed to update user" });
    }
  });

  router.delete("/:id", requireAuth, requireRole("supervisor"), async (req, res) => {
    try {
      const role = defaultRole || req.query.role || null;
      const result = role
        ? await pool.query("DELETE FROM users WHERE id = $1 AND role = $2 RETURNING id", [req.params.id, role])
        : await pool.query("DELETE FROM users WHERE id = $1 RETURNING id", [req.params.id]);
      if (result.rows.length === 0) return res.status(404).json({ success: false, message: "User not found" });
      res.json({ success: true, message: "User deleted successfully" });
    } catch (error) {
      console.error("Error deleting user:", error);
      res.status(500).json({ success: false, message: "Failed to delete user" });
    }
  });

  router.fetchUsers = fetchUsers;
  return router;
}

module.exports = {
  createUsersRouter,
  fetchUsers,
};
