const express = require("express");
const router = express.Router();
require("dotenv").config();

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

// Ensure workers module is loaded (needed for /workers/recommend)
const workersModule = require("./workers");
const workersLearningService = require("../src/modules/workers/workers.service");
const { buildRoomNames } = require("../src/realtime/socket");
const queue = require("../src/infra/queue/queue.service");
const jobTracker = require("../src/infra/queue/job-tracker.service");
const { parsePagination, buildPaginationMeta } = require("../src/infra/http/pagination");
const { requireAuth, requireRole } = require("../src/middleware/auth");
const {
  TASK_ROW_COLUMNS,
  TASK_ROW_COLUMNS_T,
  AREA_COLUMNS,
  ASSET_COLUMNS,
  TASK_PHOTO_COLUMNS,
  TASK_PHOTO_LIST_COLUMNS,
} = require("../db/column-lists");

// Single-database mode: all task APIs use PostgreSQL.
// Avoid eager startup probes that can produce false negatives when DB boots slower.
let pool = null;
let useDatabase = true;
try {
  pool = require("../db/config");
} catch (error) {
  useDatabase = false;
  console.error("❌ PostgreSQL not configured for tasks route");
}

async function ensureWorkerUser(workerId) {
  const result = await pool.query(
    `SELECT u.id, u.full_name
     FROM users u
     WHERE u.id = $1 AND u.role = 'worker'`,
    [workerId],
  );
  return result.rows[0] || null;
}

async function ensureSupervisorUser(supervisorId) {
  const result = await pool.query(
    `SELECT u.id, u.full_name
     FROM users u
     WHERE u.id = $1 AND u.role = 'supervisor'`,
    [supervisorId],
  );
  return result.rows[0] || null;
}

async function trackStatus(taskId, previousStatus, newStatus, changedByUserId, note, dbClient = pool) {
  await dbClient.query(
    `INSERT INTO task_status_history (task_id, previous_status, new_status, changed_by_user_id, note)
     VALUES ($1, $2, $3, $4, $5)`,
    [taskId, previousStatus || null, newStatus, changedByUserId || null, note || null],
  );
}

const AREA_LIST_COLUMNS = AREA_COLUMNS;
const ASSET_LIST_COLUMNS = ASSET_COLUMNS;
const TASK_RETURNING_COLUMNS = TASK_ROW_COLUMNS;
const WORKER_LIST_COLUMNS = `
  w.id, w.expertise, w.availability, w.experience, w.suitability_score,
  w.current_tasks, w.location, w.remarks, w.created_at, w.updated_at,
  u.full_name AS name
`;

const STATUS_FLOW = {
  Pending: ["In Progress"],
  "In Progress": ["Completed"],
  Completed: [],
};

function normalizeWorkflowStatus(input) {
  const raw = String(input || "").trim().toLowerCase();
  if (raw === "pending") return "Pending";
  if (raw === "in progress" || raw === "in-progress" || raw === "in_progress") return "In Progress";
  if (raw === "completed") return "Completed";
  return null;
}

function validateCreateTask(req, res, next) {
  const { title, taskType, startDate, endDate } = req.body || {};
  if (!title || !taskType || !startDate || !endDate) {
    return res.status(400).json({
      success: false,
      error: "Missing required fields: title, taskType, startDate, endDate",
    });
  }
  return next();
}

function validateStatusUpdate(req, res, next) {
  const { status, workerId, changedByUserId } = req.body || {};
  if (!normalizeWorkflowStatus(status)) {
    return res.status(400).json({
      success: false,
      error: "Invalid status. Allowed: Pending, In Progress, Completed",
    });
  }
  const requester = Number(workerId || changedByUserId);
  if (!requester || Number.isNaN(requester)) {
    return res.status(400).json({
      success: false,
      error: "workerId is required for status updates",
    });
  }
  return next();
}

// In-memory data when PostgreSQL is not used
let mockTasks = [];
const mockWorkers = [];
const mockAreas = [];
const mockAssets = [];
// In-memory photos per task (used for both DB and mock modes)
const taskPhotos = {};
const seenCreateTaskRequests = new Map();
const IDEMPOTENCY_TTL_MS = Number(process.env.IDEMPOTENCY_TTL_MS || 1000 * 60 * 60);
const IDEMPOTENCY_MAX_KEYS = Number(process.env.IDEMPOTENCY_MAX_KEYS || 2000);

function setIdempotencyKey(key, taskId) {
  if (!key) return;
  seenCreateTaskRequests.set(key, { taskId, createdAt: Date.now() });
  if (seenCreateTaskRequests.size <= IDEMPOTENCY_MAX_KEYS) return;
  for (const [k, row] of seenCreateTaskRequests.entries()) {
    if (Date.now() - (row?.createdAt || 0) > IDEMPOTENCY_TTL_MS) {
      seenCreateTaskRequests.delete(k);
    }
  }
  while (seenCreateTaskRequests.size > IDEMPOTENCY_MAX_KEYS) {
    const oldest = seenCreateTaskRequests.keys().next().value;
    if (!oldest) break;
    seenCreateTaskRequests.delete(oldest);
  }
}

function getIdempotencyTaskId(key) {
  if (!key) return null;
  const row = seenCreateTaskRequests.get(key);
  if (!row) return null;
  if (Date.now() - (row.createdAt || 0) > IDEMPOTENCY_TTL_MS) {
    seenCreateTaskRequests.delete(key);
    return null;
  }
  return row.taskId;
}

// Seed some default Areas and Assets so the Supervisor can always choose them
function seedMockAreasAndAssets() {
  if (mockAreas.length === 0) {
    mockAreas.push(
      {
        id: 1,
        name: "Block A - North Section",
        description: "Main harvesting block",
      },
      {
        id: 2,
        name: "Block B - Central Area",
        description: "Mixed operations block",
      },
      {
        id: 3,
        name: "Workshop & Storage",
        description: "Equipment and maintenance area",
      },
    );
  }

  if (mockAssets.length === 0) {
    mockAssets.push(
      { id: 1, name: "Tractor T-01", type: "Tractor", status: "Available" },
      {
        id: 2,
        name: "Mini Grabber G-02",
        type: "Grabber",
        status: "Available",
      },
      { id: 3, name: "Sprayer S-03", type: "Sprayer", status: "In Service" },
      {
        id: 4,
        name: "Pickup Truck P-04",
        type: "Vehicle",
        status: "Available",
      },
    );
  }
}

seedMockAreasAndAssets();

// Seed some mock tasks so worker statistics show meaningful values in dev
function seedMockTasks() {
  if (mockTasks.length > 0) return;
  const now = new Date();

  const taskTypes = [
    { type: "Harvesting", subtype: "Harvester" },
    { type: "Weeding", subtype: "Selective" },
    { type: "Maintenance", subtype: "Sprayer" },
    { type: "General Work", subtype: "Security Personnel" },
    { type: "Manuring", subtype: "Fertilizer Application" },
    { type: "Pest & Disease", subtype: "Pest & Disease Control" },
  ];

  const workers = [
    { id: 1, name: "Rahim" },
    { id: 2, name: "Bashar" },
    { id: 3, name: "Shakib Al Hasan" },
    { id: 4, name: "Mahmudullah Riyad" },
  ];

  let idCounter = 1;
  workers.forEach((w) => {
    for (let i = 0; i < 10; i++) {
      // alternate statuses so some tasks are completed
      const isCompleted = i % 3 === 0; // ~33% completed
      const inProgress = !isCompleted && i % 3 === 1;
      const tt = taskTypes[(i + w.id) % taskTypes.length];
      const startOffsetDays = -(i + w.id);
      const endOffsetDays = isCompleted
        ? startOffsetDays + 1
        : startOffsetDays + 2;

      mockTasks.push({
        id: idCounter++,
        title: `${tt.type} - ${tt.subtype} - ${w.name}`,
        description: `${tt.type} task assigned to ${w.name}`,
        task_type: tt.type,
        task_subtype: tt.subtype,
        status: isCompleted
          ? "Completed"
          : inProgress
            ? "In Progress"
            : "Pending",
        priority: isCompleted ? "High" : "Medium",
        assigned_to_id: w.id,
        assigned_to_name: w.name,
        start_date: new Date(now.getTime() + startOffsetDays * 24 * 3600 * 1000)
          .toISOString()
          .split("T")[0],
        end_date: new Date(now.getTime() + endOffsetDays * 24 * 3600 * 1000)
          .toISOString()
          .split("T")[0],
        progress: isCompleted ? 100 : inProgress ? 50 : 0,
        area_id: (w.id % 3) + 1,
        area_name:
          w.id % 3 === 1
            ? "Block A - North Section"
            : w.id % 3 === 2
              ? "Block B - Central Area"
              : "Workshop & Storage",
        asset_id: null,
        asset_name: null,
        created_by: "Seeder",
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      });
    }
  });
}

seedMockTasks();

// ============ STATIC ROUTES (MUST BE BEFORE /:id) ============

router.get("/jobs/:jobKey", async (req, res) => {
  try {
    if (!useDatabase || !pool) {
      return res.status(503).json({ success: false, error: "Job tracking requires database mode" });
    }
    const result = await pool.query(
      `SELECT id, job_key, job_name, status, payload, result, error_message, attempts, max_attempts, dead_lettered, created_at, updated_at, completed_at
       FROM background_jobs
       WHERE job_key = $1
       LIMIT 1`,
      [String(req.params.jobKey || "")],
    );
    if (!result.rows.length) {
      return res.status(404).json({ success: false, error: "Job not found" });
    }
    return res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    return res.status(500).json({ success: false, error: "Failed to fetch job status" });
  }
});

// Add fallback ai_recommendation when AI is not used
function computeDynamicSuitabilityScore(worker, index = 0) {
  const base = Number(worker?.suitability_score || 70);
  const completed = Number(worker?.tasksCompleted || worker?.completed_tasks || 0);
  const rating = Number(worker?.rating || 0); // 0-5 scale
  const active = Number(worker?.currentTasks || worker?.active_tasks || 0);
  const idBias = Number(worker?.id || index + 1) % 7;

  const computed =
    base +
    completed * 1.8 +
    rating * 6 -
    active * 2.5 +
    idBias;

  return Math.max(45, Math.min(99, Math.round(computed)));
}

function ensureUniqueScores(workers = []) {
  const seen = new Set();
  return workers.map((w, idx) => {
    let score = Number(w?.suitability_score || 75 - idx);
    score = Math.max(45, Math.min(99, Math.round(score)));
    while (seen.has(score) && score > 45) score -= 1;
    if (seen.has(score)) {
      score = Math.max(45, Math.min(99, 75 - idx));
      while (seen.has(score) && score < 99) score += 1;
    }
    seen.add(score);
    return { ...w, suitability_score: score };
  });
}

function addFallbackRecommendations(workers) {
  return workers.map((w, idx) => ({
    ...w,
    suitability_score: computeDynamicSuitabilityScore(w, idx),
    ai_recommendation:
      w.ai_recommendation ||
      `${w.tasksCompleted ?? 0} tasks completed • ${w.availability || "Available"}`,
  }));
}

// AI-powered worker ranking + per-worker recommendation for the specific task
async function rankWorkersByAI(taskType, taskSubtype, workers) {
  if (!workers || workers.length === 0) return workers;
  if (!OPENAI_API_KEY) return addFallbackRecommendations(workers);
  try {
    const workerSummaries = workers.map((w) => ({
      id: w.id,
      name: w.name,
      skills: (w.skills || w.expertise || []).join(", ") || "Unknown",
      availability: w.availability || "Unknown",
      tasksCompleted: w.tasksCompleted ?? 0,
      rating: w.rating ?? 0,
      currentTasks: w.currentTasks ?? 0,
    }));

    const taskDesc = taskSubtype ? `${taskType} - ${taskSubtype}` : taskType;

    const body = {
      model: "gpt-4o-mini",
      max_tokens: 800,
      messages: [
        {
          role: "system",
          content: `You are a farm supervisor assistant. For a specific task, analyze each worker's performance and give a short recommendation (1 sentence) for why they are suitable. Consider: tasksCompleted, rating, availability, skill match. Return JSON: { "rankedIds": [3, 1, 2], "recommendations": { "1": "15 tasks done, 4.5 rating, available", "2": "12 tasks, skilled in Harvesting", "3": "Best performer for this task type" } }. rankedIds = worker IDs best to worst. recommendations = object mapping worker ID (as string) to short recommendation text.`,
        },
        {
          role: "user",
          content: `Task: "${taskDesc}". Workers:\n${JSON.stringify(workerSummaries, null, 2)}\n\nReturn JSON with rankedIds and recommendations for each worker.`,
        },
      ],
    };

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) return workers;
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "";
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return workers;

    let parsed;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch (e) {
      return workers;
    }

    const rankedIds = Array.isArray(parsed.rankedIds) ? parsed.rankedIds : [];
    const recommendations =
      parsed.recommendations && typeof parsed.recommendations === "object"
        ? parsed.recommendations
        : {};
    const idToWorker = workers.reduce((acc, w) => {
      acc[w.id] = w;
      return acc;
    }, {});

    const ranked = rankedIds
      .filter((id) => idToWorker[id])
      .map((id, idx) => {
        const w = { ...idToWorker[id] };
        w.suitability_score = Math.max(70, 100 - idx * 5);
        w.ai_recommendation =
          recommendations[String(id)] ||
          `Score: ${w.suitability_score}% • ${w.tasksCompleted ?? 0} tasks done`;
        return w;
      });
    const remaining = workers
      .filter((w) => !rankedIds.includes(w.id))
      .map((w) => ({
        ...w,
        suitability_score: w.suitability_score || 60,
        ai_recommendation:
          recommendations[String(w.id)] ||
          `${w.tasksCompleted ?? 0} tasks completed`,
      }));
    return [...ranked, ...remaining];
  } catch (err) {
    console.error("AI worker ranking error:", err);
    return workers;
  }
}

// GET /api/tasks/workers/recommend - Get recommended workers by task type (AI ranks + per-worker recommendation)
router.get("/workers/recommend", async (req, res) => {
  try {
    const { taskType, taskSubtype } = req.query;
    const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });

    if (useDatabase && pool) {
      let query = `
        SELECT
          w.id, w.expertise, w.availability, w.experience, w.suitability_score,
          w.location, w.remarks,
          u.full_name AS name,
          u.full_name AS assigned_to_name,
          COALESCE(stats.completed_tasks, 0) AS "tasksCompleted",
          COALESCE(stats.rating, 0) AS rating,
          COALESCE(stats.active_tasks, 0) AS "currentTasks"
        FROM workers w
        INNER JOIN users u ON u.id = w.id AND u.role = 'worker'
        LEFT JOIN (
          SELECT assigned_to_id,
            COUNT(*) FILTER (WHERE status = 'Completed' OR progress >= 100) AS completed_tasks,
            ROUND(COUNT(*) FILTER (WHERE status = 'Completed' OR progress >= 100)::numeric / NULLIF(COUNT(*), 0) * 50) / 10 AS rating,
            COUNT(*) FILTER (WHERE status IN ('Pending', 'In Progress')) AS active_tasks
          FROM tasks WHERE assigned_to_id IS NOT NULL
          GROUP BY assigned_to_id
        ) stats ON w.id = stats.assigned_to_id
      `;
      const params = [];
      let countQuery = `
        SELECT COUNT(*)::int AS total
        FROM workers w
        INNER JOIN users u ON u.id = w.id AND u.role = 'worker'
      `;
      if (taskType) {
        query += " WHERE $1 = ANY(w.expertise)";
        countQuery += " WHERE $1 = ANY(w.expertise)";
        params.push(taskType);
      }
      query += ` ORDER BY suitability_score DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
      const [result, countResult] = await Promise.all([
        pool.query(query, [...params, limit, offset]),
        pool.query(countQuery, params),
      ]);
      const totalWorkers = countResult.rows[0]?.total || 0;
      let workers = result.rows || [];
      workers = workers.map((w) => {
        const completed = Number(w.tasksCompleted || 0);
        const computedSuitability = computeDynamicSuitabilityScore(w);
        if (completed > 0) return { ...w, suitability_score: computedSuitability };
        const suitability = Number(w.suitability_score || 60);
        const fallbackCompleted = Math.max(1, Math.floor(suitability / 10));
        return {
          ...w,
          suitability_score: computedSuitability,
          tasksCompleted: fallbackCompleted,
          ai_recommendation:
            w.ai_recommendation ||
            `Estimated from profile • ${fallbackCompleted} tasks completed`,
        };
      });
      workers = await rankWorkersByAI(
        taskType || "",
        taskSubtype || "",
        workers,
      );
      workers = ensureUniqueScores(workers);
      return res.json({
        success: true,
        data: workers,
        ...buildPaginationMeta({ page, limit, total: totalWorkers }),
      });
    }

    // Prefer the enriched workers list (derived stats from tasks) when available
    let allWorkers = [];
    try {
      allWorkers = workersModule.getEnrichedWorkersList
        ? await workersModule.getEnrichedWorkersList()
        : workersModule.getWorkersList
          ? await workersModule.getWorkersList()
          : [];
    } catch (e) {
      console.error("getEnrichedWorkersList/getWorkersList error:", e.message);
    }
    let workers = [...(allWorkers || [])];
    if (workers.length === 0) {
      workers = [
        {
          id: 1,
          name: "Rahim",
          skills: ["Harvesting", "General Work"],
          availability: "Available",
          tasksCompleted: 9,
          rating: 0,
          suitability_score: 85,
          ai_recommendation: "Available for assignment • 9 tasks completed",
        },
        {
          id: 2,
          name: "Bashar",
          skills: ["Harvesting", "General Work"],
          availability: "Available",
          tasksCompleted: 8,
          rating: 0,
          suitability_score: 80,
          ai_recommendation: "Available for assignment • 8 tasks completed",
        },
        {
          id: 3,
          name: "Shakib Al Hasan",
          skills: ["Harvesting", "General Work"],
          availability: "Available",
          tasksCompleted: 7,
          rating: 0,
          suitability_score: 75,
          ai_recommendation: "Available for assignment • 7 tasks completed",
        },
        {
          id: 4,
          name: "Mahmudullah Riyad",
          skills: ["Harvesting", "General Work"],
          availability: "Available",
          tasksCompleted: 6,
          rating: 0,
          suitability_score: 70,
          ai_recommendation: "Available for assignment • 6 tasks completed",
        },
      ];
    }
    if (taskType && workers.length > 0) {
      const withSkill = workers.filter((w) =>
        (w.skills || w.expertise || []).includes(taskType),
      );
      workers = withSkill.length > 0 ? withSkill : workers;
    }
    workers.sort(
      (a, b) =>
        (b.suitability_score || b.rating || 0) -
        (a.suitability_score || a.rating || 0),
    );
    workers = await rankWorkersByAI(taskType || "", taskSubtype || "", workers);
    workers = ensureUniqueScores(workers);
    const sliced = workers.slice(offset, offset + limit);
    res.json({ success: true, data: sliced, page, limit, total: workers.length });
  } catch (error) {
    console.error("Error fetching workers:", error);
    res.json({ success: true, data: [] });
  }
});

// GET /api/tasks/data/workers - Get all workers (same source as POST /api/workers when not using DB)
router.get("/data/workers", async (req, res) => {
  try {
    const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
    if (useDatabase && pool) {
      const [result, countResult] = await Promise.all([
        pool.query(
        `SELECT ${WORKER_LIST_COLUMNS}
         FROM workers w
         INNER JOIN users u ON u.id = w.id AND u.role = 'worker'
         ORDER BY w.suitability_score DESC
         LIMIT $1 OFFSET $2`,
          [limit, offset],
        ),
        pool.query(`SELECT COUNT(*)::int AS total FROM workers`),
      ]);
      return res.json({
        success: true,
        data: result.rows,
        ...buildPaginationMeta({ page, limit, total: countResult.rows[0]?.total || 0 }),
      });
    }
    // Prefer an enriched workers list (with derived stats) when available
    const workersRoute = require("./workers");
    let list = [];
    try {
      list = workersRoute.getEnrichedWorkersList
        ? await workersRoute.getEnrichedWorkersList()
        : workersRoute.getWorkersList
          ? await workersRoute.getWorkersList()
          : [];
    } catch (e) {
      console.error("getEnrichedWorkersList/getWorkersList error:", e.message);
      list = workersRoute.getWorkersList ? await workersRoute.getWorkersList() : [];
    }
    const sliced = list.slice(offset, offset + limit);
    res.json({ success: true, data: sliced, page, limit, total: list.length });
  } catch (error) {
    console.error("Error fetching workers:", error);
    const workersRoute = require("./workers");
    const list = workersRoute.getWorkersList
      ? await workersRoute.getWorkersList()
      : [];
    res.json({ success: true, data: list });
  }
});

// GET /api/tasks/data/areas - Get all areas
router.get("/data/areas", async (req, res) => {
  try {
    const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
    if (useDatabase && pool) {
      const [result, countResult] = await Promise.all([
        pool.query(`SELECT ${AREA_LIST_COLUMNS} FROM areas ORDER BY name LIMIT $1 OFFSET $2`, [limit, offset]),
        pool.query("SELECT COUNT(*)::int AS total FROM areas"),
      ]);
      return res.json({
        success: true,
        data: result.rows,
        ...buildPaginationMeta({ page, limit, total: countResult.rows[0]?.total || 0 }),
      });
    }
    const sliced = mockAreas.slice(offset, offset + limit);
    res.json({ success: true, data: sliced, page, limit, total: mockAreas.length });
  } catch (error) {
    console.error("Error fetching areas:", error);
    res.json({ success: true, data: mockAreas });
  }
});

// GET /api/tasks/data/assets - Get all assets
router.get("/data/assets", async (req, res) => {
  try {
    const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
    if (useDatabase && pool) {
      const [result, countResult] = await Promise.all([
        pool.query(`SELECT ${ASSET_LIST_COLUMNS} FROM assets ORDER BY name LIMIT $1 OFFSET $2`, [limit, offset]),
        pool.query("SELECT COUNT(*)::int AS total FROM assets"),
      ]);
      return res.json({
        success: true,
        data: result.rows,
        ...buildPaginationMeta({ page, limit, total: countResult.rows[0]?.total || 0 }),
      });
    }
    const sliced = mockAssets.slice(offset, offset + limit);
    res.json({ success: true, data: sliced, page, limit, total: mockAssets.length });
  } catch (error) {
    console.error("Error fetching assets:", error);
    res.json({ success: true, data: mockAssets });
  }
});

// ============ TASK PHOTOS (WORKER UPLOADS) ============
// GET /api/tasks/:id/photos - list photos uploaded for this task
router.get("/:id/photos", async (req, res) => {
  try {
    const { id } = req.params;
    const includeOriginal = String(req.query.includeOriginal || "").toLowerCase() === "true";
    const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
    if (useDatabase && pool) {
      const photoColumns = includeOriginal ? TASK_PHOTO_COLUMNS : TASK_PHOTO_LIST_COLUMNS;
      const [result, countResult] = await Promise.all([
        pool.query(
        `SELECT ${photoColumns}
         FROM task_photos
         WHERE task_id = $1
         ORDER BY created_at DESC
         LIMIT $2 OFFSET $3`,
          [Number(id), limit, offset],
        ),
        pool.query(`SELECT COUNT(*)::int AS total FROM task_photos WHERE task_id = $1`, [Number(id)]),
      ]);
      return res.json({
        success: true,
        data: result.rows,
        ...buildPaginationMeta({ page, limit, total: countResult.rows[0]?.total || 0 }),
      });
    }
    const list = taskPhotos[id] || [];
    const sliced = list.slice(offset, offset + limit);
    res.json({ success: true, data: sliced, page, limit, total: list.length });
  } catch (error) {
    console.error("Error fetching task photos:", error);
    res.json({ success: true, data: [] });
  }
});

// POST /api/tasks/:id/photos - worker uploads a new photo for this task
router.post("/:id/photos", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      imageUri,
      caption,
      workerId,
      workerName,
      aiResult,
      gpsVerified,
      gpsDistance,
    } = req.body || {};

    if (!imageUri) {
      return res.status(400).json({
        success: false,
        error: "imageUri is required",
      });
    }

    if (useDatabase && pool) {
      const taskResult = await pool.query("SELECT id, created_by_supervisor_id, assigned_to_id, title, description FROM tasks WHERE id = $1", [Number(id)]);
      const task = taskResult.rows[0];
      if (!task) {
        return res.status(404).json({ success: false, error: "Task not found" });
      }

      const insert = await pool.query(
        `INSERT INTO task_photos (
          task_id, image_url, original_image_uri, processing_status, caption, worker_id, worker_name, ai_confidence, ai_verified, gps_verified, gps_distance
        ) VALUES ($1,$2,$3,'queued',$4,$5,$6,$7,$8,$9,$10)
        RETURNING id, task_id, image_url, original_image_uri, processing_status, processing_error, caption, worker_id, worker_name, created_at, ai_confidence, ai_verified, gps_verified, gps_distance`,
        [
          Number(id),
          "processing://pending",
          imageUri,
          caption || "",
          workerId || null,
          workerName || null,
          aiResult?.confidence ?? null,
          aiResult?.verified ?? null,
          gpsVerified ?? null,
          gpsDistance ?? null,
        ],
      );
      const photo = insert.rows[0];
      const jobKey = `photo.process:${photo.id}`;
      await jobTracker.createJobRecord({
        jobKey,
        jobName: "photo.process",
        payload: {
          photoId: photo.id,
          taskId: Number(id),
          workerId: workerId || null,
          workerName: workerName || null,
          caption: caption || "",
          gpsVerified: gpsVerified ?? null,
          gpsDistance: gpsDistance ?? null,
        },
        maxAttempts: 4,
      });
      await queue.enqueue(
        "photo.process",
        {
          jobKey,
          photoId: photo.id,
          taskId: Number(id),
          workerId: workerId || null,
          workerName: workerName || null,
          caption: caption || "",
          imageUri,
          gpsVerified: gpsVerified ?? null,
          gpsDistance: gpsDistance ?? null,
        },
        { attempts: 4, backoff: { type: "exponential", delay: 800 } },
      );

      return res.status(201).json({
        success: true,
        data: { ...photo, jobKey },
        message: "Photo metadata saved and processing queued",
      });
    }

    const photo = {
      id: Date.now(),
      task_id: Number(id),
      image_url: "processing://pending",
      original_image_uri: imageUri,
      processing_status: "queued",
      processing_error: null,
      caption: caption || "",
      worker_id: workerId || null,
      worker_name: workerName || null,
      created_at: new Date().toISOString(),
      ai_confidence: aiResult?.confidence ?? null,
      ai_verified: aiResult?.verified ?? null,
      gps_verified: gpsVerified ?? null,
      gps_distance: gpsDistance ?? null,
    };

    if (!taskPhotos[id]) {
      taskPhotos[id] = [];
    }
    // newest first
    taskPhotos[id].unshift(photo);

    res.status(201).json({
      success: true,
      data: photo,
      message: "Photo metadata saved and processing queued",
    });
  } catch (error) {
    console.error("Error saving task photo:", error);
    res.status(500).json({
      success: false,
      error: "Failed to save task photo",
    });
  }
});

// ============ GET ALL TASKS ============
// Query: status, priority, area, search, workerId, fromDate, toDate, page, limit
router.get("/", async (req, res) => {
  try {
    const {
      status,
      priority,
      area,
      search,
      workerId,
      fromDate,
      toDate,
    } = req.query;
    const { page: pageNumber, limit: pageSize, offset } = parsePagination(req.query, {
      defaultLimit: 25,
      maxLimit: 100,
    });

    if (useDatabase && pool) {
      let query = `
        SELECT
          t.id, t.title, t.description, t.task_type, t.task_subtype,
          t.status, t.priority, t.progress,
          t.assigned_to_id, t.assigned_to_name, t.start_date, t.end_date,
          t.area_id, t.area_name, t.asset_id, t.asset_name,
          t.created_by_supervisor_id, t.created_at, t.updated_at,
          w.full_name AS assigned_to_name_resolved,
          s.full_name AS created_by_name
        FROM tasks t
        LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
        LEFT JOIN users s ON s.id = t.created_by_supervisor_id AND s.role = 'supervisor'
        WHERE 1=1
      `;
      let countQuery = `
        SELECT COUNT(*)::int AS total
        FROM tasks t
        LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
        WHERE 1=1
      `;
      const params = [];
      let paramIndex = 1;

      if (workerId) {
        query += ` AND t.assigned_to_id = $${paramIndex}`;
        countQuery += ` AND t.assigned_to_id = $${paramIndex}`;
        params.push(workerId);
        paramIndex++;
      }
      if (status && status !== "All") {
        query += ` AND t.status = $${paramIndex}`;
        countQuery += ` AND t.status = $${paramIndex}`;
        params.push(status);
        paramIndex++;
      }
      if (priority) {
        query += ` AND t.priority = $${paramIndex}`;
        countQuery += ` AND t.priority = $${paramIndex}`;
        params.push(priority);
        paramIndex++;
      }
      if (area) {
        query += ` AND t.area_name = $${paramIndex}`;
        countQuery += ` AND t.area_name = $${paramIndex}`;
        params.push(area);
        paramIndex++;
      }
      if (fromDate) {
        query += ` AND t.created_at >= $${paramIndex}`;
        countQuery += ` AND t.created_at >= $${paramIndex}`;
        params.push(fromDate);
        paramIndex++;
      }
      if (toDate) {
        query += ` AND t.created_at <= $${paramIndex}`;
        countQuery += ` AND t.created_at <= $${paramIndex}`;
        params.push(toDate);
        paramIndex++;
      }
      if (search) {
        query += ` AND (t.title ILIKE $${paramIndex} OR t.description ILIKE $${paramIndex} OR w.full_name ILIKE $${paramIndex})`;
        countQuery += ` AND (t.title ILIKE $${paramIndex} OR t.description ILIKE $${paramIndex} OR w.full_name ILIKE $${paramIndex})`;
        params.push(`%${search}%`);
        paramIndex++;
      }
      query += ` ORDER BY t.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
      const [result, countResult] = await Promise.all([
        pool.query(query, [...params, pageSize, offset]),
        pool.query(countQuery, params),
      ]);
      const data = result.rows.map((row) => ({
        ...row,
        assigned_to_name: row.assigned_to_name_resolved || row.assigned_to_name,
        assigned_to_name_resolved: undefined,
      }));
      return res.json({
        success: true,
        data,
        ...buildPaginationMeta({ page: pageNumber, limit: pageSize, total: countResult.rows[0]?.total || 0 }),
      });
    }

    // Mock data filtering
    let tasks = [...mockTasks];
    if (workerId) {
      const wid = parseInt(workerId, 10);
      if (!isNaN(wid)) tasks = tasks.filter((t) => t.assigned_to_id === wid);
    }
    if (status && status !== "All") {
      tasks = tasks.filter((t) => t.status === status);
    }
    if (search) {
      const s = search.toLowerCase();
      tasks = tasks.filter(
        (t) =>
          t.title.toLowerCase().includes(s) ||
          t.description.toLowerCase().includes(s) ||
          (t.assigned_to_name && t.assigned_to_name.toLowerCase().includes(s)),
      );
    }
    const total = tasks.length;
    const paged = tasks.slice(offset, offset + pageSize);
    res.json({ success: true, data: paged, page: pageNumber, limit: pageSize, total });
  } catch (error) {
    console.error("Error fetching tasks:", error);
    res.json({ success: true, data: [] });
  }
});

// ============ CREATE TASK ============
router.post("/", validateCreateTask, async (req, res) => {
  try {
    const {
      title,
      description,
      taskType,
      taskSubtype,
      priority,
      assignedToId,
      assignedToName,
      startDate,
      endDate,
      areaId,
      areaName,
      assetId,
      assetName,
      createdBy,
      createdBySupervisorId,
      clientRequestId,
    } = req.body;
    const idempotencyKey = String(
      req.get("x-idempotency-key") || clientRequestId || "",
    ).trim();
    console.log("[tasks] POST /api/tasks hit", {
      idempotencyKey: idempotencyKey || null,
      title,
      assignedToId,
      at: new Date().toISOString(),
    });

    // Validation
    if (!title || !taskType || !startDate || !endDate) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields: title, taskType, startDate, endDate",
      });
    }

    if (useDatabase && pool) {
      if (idempotencyKey) {
        const existingByKey = await pool.query(
          `SELECT id, title, description, task_type, task_subtype, status, priority, progress,
                  assigned_to_id, assigned_to_name, start_date, end_date,
                  area_id, area_name, asset_id, asset_name, created_by_supervisor_id,
                  client_request_id, created_at, updated_at
           FROM tasks WHERE client_request_id = $1 LIMIT 1`,
          [idempotencyKey],
        );
        if (existingByKey.rows.length > 0) {
          console.log("[tasks] duplicate create prevented (db precheck)", {
            idempotencyKey,
            taskId: existingByKey.rows[0].id,
          });
          return res.status(200).json({
            success: true,
            data: existingByKey.rows[0],
            message: "Duplicate create request ignored",
          });
        }
      }

      let worker = null;
      if (assignedToId) {
        worker = await ensureWorkerUser(Number(assignedToId));
        if (!worker) {
          return res.status(400).json({
            success: false,
            error: "assignedTo must be a valid worker user",
          });
        }
      }

      let supervisor = null;
      const supervisorId = Number(createdBySupervisorId || createdBy);
      if (supervisorId && !Number.isNaN(supervisorId)) {
        supervisor = await ensureSupervisorUser(supervisorId);
      } else {
        const fallbackSupervisor = await pool.query(
          `SELECT u.id, u.full_name
           FROM users u
           WHERE u.role = 'supervisor'
           ORDER BY u.id
           LIMIT 1`,
        );
        supervisor = fallbackSupervisor.rows[0] || null;
      }
      if (!supervisor) {
        return res.status(400).json({
          success: false,
          error: "createdBy must reference a valid supervisor user",
        });
      }

      const client = await pool.connect();
      let created;
      try {
        await client.query("BEGIN");
        const result = await client.query(
          `INSERT INTO tasks (
            title, description, task_type, task_subtype, priority,
            assigned_to_id, assigned_to_name, start_date, end_date,
            area_id, area_name, asset_id, asset_name, created_by_supervisor_id, client_request_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
          RETURNING ${TASK_RETURNING_COLUMNS}`,
          [
            title,
            description || "",
            taskType,
            taskSubtype || null,
            priority || "Medium",
            worker ? worker.id : null,
            worker ? worker.full_name : assignedToName || null,
            startDate,
            endDate,
            areaId || null,
            areaName || null,
            assetId || null,
            assetName || null,
            supervisor.id,
            idempotencyKey || null,
          ],
        );
        created = result.rows[0];
        await trackStatus(
          created.id,
          null,
          created.status,
          supervisor.id,
          "Task created",
          client,
        );
        await client.query("COMMIT");
      } catch (createError) {
        await client.query("ROLLBACK");
        throw createError;
      } finally {
        client.release();
      }
      // Real-time: notify Worker app via Socket.IO (room worker-{WORKER_ID})
      try {
        const io = req.app.get("io");
        if (io && assignedToId) {
          const { workerRoom } = buildRoomNames({ workerId: assignedToId, farmId: created.farm_id || null });
          io.to(workerRoom).emit("newWork", created);
        }
      } catch (err) {
        console.error("Socket emit failed (task still saved):", err);
      }
      // Notify supervisor clients that a new job was created
      try {
        const io = req.app.get("io");
        if (io) {
          console.log(
            `[tasks] emitting jobAssigned -> supervisor (task ${created.id})`,
          );
          const { supervisorRoom, farmRoom } = buildRoomNames({
            supervisorId: created.created_by_supervisor_id || null,
            farmId: created.farm_id || null,
          });
          if (supervisorRoom) {
            io.to(supervisorRoom).emit("jobAssigned", created);
            io.to(supervisorRoom).emit("taskCreated", created);
          }
          if (farmRoom) {
            io.to(farmRoom).emit("taskCreated", created);
          }
        }
      } catch (err) {
        console.error("Socket emit failed (notify supervisor new task):", err);
      }
      return res.status(201).json({
        success: true,
        data: created,
        message: "Task created successfully",
      });
    }

    const newTask = {
      id:
        mockTasks.length > 0 ? Math.max(...mockTasks.map((t) => t.id)) + 1 : 1,
      title,
      description: description || "",
      task_type: taskType,
      task_subtype: taskSubtype || null,
      status: "Pending",
      priority: priority || "Medium",
      assigned_to_id: assignedToId || null,
      assigned_to_name: assignedToName || null,
      start_date: startDate,
      end_date: endDate,
      progress: 0,
      area_id: areaId || null,
      area_name: areaName || null,
      asset_id: assetId || null,
      asset_name: assetName || null,
      created_by: createdBy || "Supervisor",
      client_request_id: idempotencyKey || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const existingTaskId = getIdempotencyTaskId(idempotencyKey);
    if (existingTaskId) {
      const existingTask = mockTasks.find((task) => task.id === existingTaskId);
      if (existingTask) {
        console.log("[tasks] duplicate create prevented (mock)", {
          idempotencyKey,
          taskId: existingTask.id,
        });
        return res.status(200).json({
          success: true,
          data: existingTask,
          message: "Duplicate create request ignored",
        });
      }
    }
    mockTasks.unshift(newTask);
    if (idempotencyKey) {
      setIdempotencyKey(idempotencyKey, newTask.id);
    }

    // Real-time: notify Worker app via Socket.IO
    try {
      const io = req.app.get("io");
      if (io && assignedToId) {
        const { workerRoom } = buildRoomNames({ workerId: assignedToId, farmId: newTask.farm_id || null });
        io.to(workerRoom).emit("newWork", newTask);
      }
    } catch (err) {
      console.error("Socket emit failed (task still saved):", err);
    }
    // Notify supervisor clients about new task (mock)
    try {
      const io = req.app.get("io");
      if (io) {
        console.log(
          `[tasks] emitting jobAssigned -> supervisor (task ${newTask.id}) [mock]`,
        );
        const { supervisorRoom, farmRoom } = buildRoomNames({
          supervisorId: newTask.created_by_supervisor_id || null,
          farmId: newTask.farm_id || null,
        });
        if (supervisorRoom) {
          io.to(supervisorRoom).emit("jobAssigned", newTask);
          io.to(supervisorRoom).emit("taskCreated", newTask);
        }
        if (farmRoom) {
          io.to(farmRoom).emit("taskCreated", newTask);
        }
      }
    } catch (err) {
      console.error(
        "Socket emit failed (notify supervisor new task mock):",
        err,
      );
    }

    res.status(201).json({
      success: true,
      data: newTask,
      message: "Task created successfully",
    });
  } catch (error) {
    if (error && error.code === "23505" && error.constraint === "idx_tasks_client_request_id") {
      try {
        const dedupeKey = String(
          req.get("x-idempotency-key") || req.body?.clientRequestId || "",
        ).trim();
        if (dedupeKey && pool) {
          const existing = await pool.query(
            `SELECT id, title, description, task_type, task_subtype, status, priority, progress,
                    assigned_to_id, assigned_to_name, start_date, end_date,
                    area_id, area_name, asset_id, asset_name, created_by_supervisor_id,
                    client_request_id, created_at, updated_at
             FROM tasks WHERE client_request_id = $1 LIMIT 1`,
            [dedupeKey],
          );
          if (existing.rows.length > 0) {
            console.log("[tasks] duplicate create prevented (db unique)", {
              idempotencyKey: dedupeKey,
              taskId: existing.rows[0].id,
            });
            return res.status(200).json({
              success: true,
              data: existing.rows[0],
              message: "Duplicate create request ignored",
            });
          }
        }
      } catch (dedupeError) {
        console.error("Error handling duplicate create recovery:", dedupeError);
      }
    }
    console.error("Error creating task:", error);
    res.status(500).json({
      success: false,
      error: "Failed to create task",
    });
  }
});

// ============ GET SINGLE TASK (MUST BE AFTER STATIC ROUTES) ============
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (useDatabase && pool) {
      const result = await pool.query(
        `SELECT
          ${TASK_ROW_COLUMNS_T},
          COALESCE(w.full_name, t.assigned_to_name) AS assigned_to_name,
          s.full_name AS created_by_name
         FROM tasks t
         LEFT JOIN users w ON w.id = t.assigned_to_id AND w.role = 'worker'
         LEFT JOIN users s ON s.id = t.created_by_supervisor_id AND s.role = 'supervisor'
         WHERE t.id = $1`,
        [id],
      );
      if (result.rows.length === 0) {
        return res
          .status(404)
          .json({ success: false, error: "Task not found" });
      }
      return res.json({ success: true, data: result.rows[0] });
    }

    const task = mockTasks.find((t) => t.id === parseInt(id));
    if (!task) {
      return res.status(404).json({ success: false, error: "Task not found" });
    }
    res.json({ success: true, data: task });
  } catch (error) {
    console.error("Error fetching task:", error);
    res.status(500).json({ success: false, error: "Failed to fetch task" });
  }
});

// ============ UPDATE TASK ============
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    if (useDatabase && pool) {
      let previousStatus = null;
      if (updates.status) {
        const previous = await pool.query("SELECT status FROM tasks WHERE id = $1", [id]);
        previousStatus = previous.rows[0]?.status || null;
      }

      let validAssignedWorker = null;
      if (updates.assignedToId !== undefined && updates.assignedToId !== null) {
        validAssignedWorker = await ensureWorkerUser(Number(updates.assignedToId));
        if (!validAssignedWorker) {
          return res.status(400).json({
            success: false,
            error: "assignedTo must reference a valid worker user",
          });
        }
      }

      const result = await pool.query(
        `UPDATE tasks SET
          title = COALESCE($1, title),
          description = COALESCE($2, description),
          task_type = COALESCE($3, task_type),
          task_subtype = COALESCE($4, task_subtype),
          status = COALESCE($5, status),
          priority = COALESCE($6, priority),
          assigned_to_id = COALESCE($7, assigned_to_id),
          assigned_to_name = COALESCE($8, assigned_to_name),
          start_date = COALESCE($9, start_date),
          end_date = COALESCE($10, end_date),
          progress = COALESCE($11, progress),
          area_id = COALESCE($12, area_id),
          area_name = COALESCE($13, area_name),
          asset_id = COALESCE($14, asset_id),
          asset_name = COALESCE($15, asset_name),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $16
        RETURNING ${TASK_RETURNING_COLUMNS}`,
        [
          updates.title,
          updates.description,
          updates.taskType,
          updates.taskSubtype,
          updates.status,
          updates.priority,
          validAssignedWorker ? validAssignedWorker.id : updates.assignedToId,
          validAssignedWorker ? validAssignedWorker.full_name : updates.assignedToName,
          updates.startDate,
          updates.endDate,
          updates.progress,
          updates.areaId,
          updates.areaName,
          updates.assetId,
          updates.assetName,
          id,
        ],
      );
      if (result.rows.length === 0) {
        return res
          .status(404)
          .json({ success: false, error: "Task not found" });
      }
      if (updates.status && previousStatus && updates.status !== previousStatus) {
        await trackStatus(
          result.rows[0].id,
          previousStatus,
          updates.status,
          updates.updatedByUserId || null,
          "Task updated",
        );
      }
      return res.json({
        success: true,
        data: result.rows[0],
        message: "Task updated",
      });
    }

    // Mock update
    const taskIndex = mockTasks.findIndex((t) => t.id === parseInt(id));
    if (taskIndex === -1) {
      return res.status(404).json({ success: false, error: "Task not found" });
    }
    mockTasks[taskIndex] = {
      ...mockTasks[taskIndex],
      ...updates,
      updated_at: new Date().toISOString(),
    };
    res.json({
      success: true,
      data: mockTasks[taskIndex],
      message: "Task updated",
    });
  } catch (error) {
    console.error("Error updating task:", error);
    res.status(500).json({ success: false, error: "Failed to update task" });
  }
});

// ============ DELETE TASK ============
router.delete("/:id", requireAuth, requireRole("supervisor"), async (req, res) => {
  try {
    const { id } = req.params;

    if (useDatabase && pool) {
      const result = await pool.query(
        `DELETE FROM tasks WHERE id = $1 RETURNING ${TASK_RETURNING_COLUMNS}`,
        [id],
      );
      if (result.rows.length === 0) {
        return res
          .status(404)
          .json({ success: false, error: "Task not found" });
      }
      return res.json({ success: true, message: "Task deleted" });
    }

    const taskIndex = mockTasks.findIndex((t) => t.id === parseInt(id));
    if (taskIndex === -1) {
      return res.status(404).json({ success: false, error: "Task not found" });
    }
    mockTasks.splice(taskIndex, 1);
    res.json({ success: true, message: "Task deleted" });
  } catch (error) {
    console.error("Error deleting task:", error);
    res.status(500).json({ success: false, error: "Failed to delete task" });
  }
});

// ============ ASSIGN TASK TO WORKER ============
router.post("/:id/assign", async (req, res) => {
  try {
    const { id } = req.params;
    const { workerId, workerName } = req.body;

    if (!workerId) {
      return res
        .status(400)
        .json({ success: false, error: "Worker ID is required" });
    }

    if (useDatabase && pool) {
      const worker = await ensureWorkerUser(Number(workerId));
      if (!worker) {
        return res
          .status(400)
          .json({ success: false, error: "workerId must reference a valid worker user" });
      }

      const result = await pool.query(
        `UPDATE tasks SET assigned_to_id = $1, assigned_to_name = $2, status = 'Pending', updated_at = CURRENT_TIMESTAMP WHERE id = $3 RETURNING ${TASK_RETURNING_COLUMNS}`,
        [worker.id, worker.full_name, id],
      );
      if (result.rows.length === 0) {
        return res
          .status(404)
          .json({ success: false, error: "Task not found" });
      }
      // Real-time: notify newly assigned worker and any previous assignee
      try {
        const io = req.app.get("io");
        const updated = result.rows[0];
        if (io && workerId) {
          // Emit newWork for compatibility and taskUpdated for merges
          const { workerRoom, farmRoom } = buildRoomNames({ workerId, farmId: updated.farm_id || null });
          io.to(workerRoom).emit("newWork", updated);
          io.to(workerRoom).emit("taskUpdated", updated);
          if (farmRoom) io.to(farmRoom).emit("taskUpdated", updated);
        }
      } catch (err) {
        console.error("Socket emit failed (assign):", err);
      }

      return res.json({
        success: true,
        data: result.rows[0],
        message: `Task assigned to ${worker.full_name}`,
      });
    }

    const taskIndex = mockTasks.findIndex((t) => t.id === parseInt(id));
    if (taskIndex === -1) {
      return res.status(404).json({ success: false, error: "Task not found" });
    }
    mockTasks[taskIndex].assigned_to_id = workerId;
    mockTasks[taskIndex].assigned_to_name = workerName;
    // Real-time: notify newly assigned worker and emit update
    try {
      const io = req.app.get("io");
      const updated = mockTasks[taskIndex];
      if (io && workerId) {
        const { workerRoom, farmRoom } = buildRoomNames({ workerId, farmId: updated.farm_id || null });
        io.to(workerRoom).emit("newWork", updated);
        io.to(workerRoom).emit("taskUpdated", updated);
        if (farmRoom) io.to(farmRoom).emit("taskUpdated", updated);
      }
    } catch (err) {
      console.error("Socket emit failed (assign mock):", err);
    }

    res.json({
      success: true,
      data: mockTasks[taskIndex],
      message: `Task assigned to ${workerName}`,
    });
  } catch (error) {
    console.error("Error assigning task:", error);
    res.status(500).json({ success: false, error: "Failed to assign task" });
  }
});

// ============ UPDATE TASK STATUS ============
router.patch("/:id/status", validateStatusUpdate, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, progress, changedByUserId, note, workerId, expectedUpdatedAt } = req.body;
    const normalizedStatus = normalizeWorkflowStatus(status);
    const requesterWorkerId = Number(workerId || changedByUserId);

    if (!normalizedStatus) {
      return res
        .status(400)
        .json({ success: false, error: "Invalid status. Allowed: Pending, In Progress, Completed" });
    }
    if (!requesterWorkerId || Number.isNaN(requesterWorkerId)) {
      return res
        .status(400)
        .json({ success: false, error: "workerId is required for status updates" });
    }

    let progressValue = progress;
    if (normalizedStatus === "Completed") progressValue = 100;
    if (normalizedStatus === "Pending") progressValue = 0;
    if (
      normalizedStatus === "In Progress" &&
      (progressValue === undefined || progressValue === null || Number(progressValue) < 1)
    ) {
      progressValue = 1;
    }

    if (useDatabase && pool) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");

        const currentResult = await client.query(
          `SELECT id, status, assigned_to_id, updated_at, created_by_supervisor_id
           FROM tasks WHERE id = $1 FOR UPDATE`,
          [id],
        );
        const current = currentResult.rows[0];
        if (!current) {
          await client.query("ROLLBACK");
          return res
            .status(404)
            .json({ success: false, error: "Task not found" });
        }

        if (Number(current.assigned_to_id) !== requesterWorkerId) {
          await client.query("ROLLBACK");
          return res.status(403).json({
            success: false,
            error: "Only the assigned worker can update this task",
          });
        }

        if (
          expectedUpdatedAt &&
          new Date(current.updated_at).getTime() !== new Date(expectedUpdatedAt).getTime()
        ) {
          await client.query("ROLLBACK");
          return res.status(409).json({
            success: false,
            error: "Task was already updated by another request. Refresh and retry.",
          });
        }

        const allowedNext = STATUS_FLOW[current.status] || [];
        if (!allowedNext.includes(normalizedStatus)) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            success: false,
            error: `Invalid transition: ${current.status} -> ${normalizedStatus}`,
          });
        }

        const result = await client.query(
          `UPDATE tasks
           SET status = $1,
               progress = COALESCE($2, progress),
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $3
           RETURNING ${TASK_RETURNING_COLUMNS}`,
          [normalizedStatus, progressValue, id],
        );
        const updated = result.rows[0];
        if (!updated) {
          await client.query("ROLLBACK");
          return res
            .status(404)
            .json({ success: false, error: "Task not found" });
        }
        if (current.status !== normalizedStatus) {
          await trackStatus(
            updated.id,
            current.status,
            normalizedStatus,
            requesterWorkerId,
            note || "Status changed",
            client,
          );
        }

        await client.query("COMMIT");
        // Real-time: notify assigned worker about status change and notify supervisors
        try {
          const io = req.app.get("io");
          const assignedId = updated.assigned_to_id;
          if (io && assignedId) {
            console.log(
              `[tasks] emitting taskUpdated -> worker-${assignedId} (task ${updated.id})`,
            );
            const { workerRoom, supervisorRoom, farmRoom } = buildRoomNames({
              workerId: assignedId,
              supervisorId: updated.created_by_supervisor_id || null,
              farmId: updated.farm_id || null,
            });
            io.to(workerRoom).emit("taskUpdated", updated);
            if (supervisorRoom) {
              io.to(supervisorRoom).emit("jobUpdated", updated);
              io.to(supervisorRoom).emit("taskUpdated", updated);
            }
            if (farmRoom) io.to(farmRoom).emit("taskUpdated", updated);
          }
        } catch (err) {
          console.error("Socket emit failed (status update):", err);
        }

        try {
          await workersLearningService.refreshLearningFromTask(updated.id);
        } catch (learningError) {
          console.error("Worker learning refresh failed:", learningError?.message || learningError);
        }

        return res.json({
          success: true,
          data: updated,
          message: `Status updated to ${normalizedStatus}`,
        });
      } catch (txError) {
        await client.query("ROLLBACK");
        throw txError;
      } finally {
        client.release();
      }
    }

    const taskIndex = mockTasks.findIndex((t) => t.id === parseInt(id));
    if (taskIndex === -1) {
      return res.status(404).json({ success: false, error: "Task not found" });
    }
    const current = mockTasks[taskIndex];
    if (Number(current.assigned_to_id) !== requesterWorkerId) {
      return res.status(403).json({
        success: false,
        error: "Only the assigned worker can update this task",
      });
    }
    if (
      expectedUpdatedAt &&
      new Date(current.updated_at).getTime() !== new Date(expectedUpdatedAt).getTime()
    ) {
      return res.status(409).json({
        success: false,
        error: "Task was already updated by another request. Refresh and retry.",
      });
    }
    const allowedNext = STATUS_FLOW[current.status] || [];
    if (!allowedNext.includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        error: `Invalid transition: ${current.status} -> ${normalizedStatus}`,
      });
    }
    mockTasks[taskIndex].status = normalizedStatus;
    if (progressValue !== undefined)
      mockTasks[taskIndex].progress = progressValue;
    mockTasks[taskIndex].updated_at = new Date().toISOString();
    // Real-time: notify assigned worker about status change and notify supervisors (mock)
    try {
      const io = req.app.get("io");
      const updated = mockTasks[taskIndex];
      const assignedId = updated.assigned_to_id;
      if (io && assignedId) {
        console.log(
          `[tasks] emitting taskUpdated -> worker-${assignedId} (task ${updated.id}) [mock]`,
        );
        const { workerRoom, supervisorRoom, farmRoom } = buildRoomNames({
          workerId: assignedId,
          supervisorId: updated.created_by_supervisor_id || null,
          farmId: updated.farm_id || null,
        });
        io.to(workerRoom).emit("taskUpdated", updated);
        if (supervisorRoom) {
          io.to(supervisorRoom).emit("jobUpdated", updated);
          io.to(supervisorRoom).emit("taskUpdated", updated);
        }
        if (farmRoom) io.to(farmRoom).emit("taskUpdated", updated);
      }
    } catch (err) {
      console.error("Socket emit failed (status update mock):", err);
    }

    res.json({
      success: true,
      data: mockTasks[taskIndex],
      message: `Status updated to ${normalizedStatus}`,
    });
  } catch (error) {
    console.error("Error updating status:", error);
    res.status(500).json({ success: false, error: "Failed to update status" });
  }
});

// Expose in-memory tasks so other routes (like /api/workers) can derive statistics
function getTasksList() {
  return mockTasks;
}

router.getTasksList = getTasksList;

module.exports = router;
