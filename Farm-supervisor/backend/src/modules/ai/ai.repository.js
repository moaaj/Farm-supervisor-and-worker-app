const pool = require("../../../db/config");
const queryCache = new Map();
const QUERY_CACHE_TTL_MS = Number(process.env.AI_QUERY_CACHE_TTL_MS || 15000);

function getCached(key) {
  const row = queryCache.get(key);
  if (!row) return null;
  if (Date.now() - row.ts > QUERY_CACHE_TTL_MS) {
    queryCache.delete(key);
    return null;
  }
  return row.value;
}

function setCached(key, value) {
  queryCache.set(key, { ts: Date.now(), value });
  if (queryCache.size > 500) {
    for (const [k, v] of queryCache.entries()) {
      if (Date.now() - v.ts > QUERY_CACHE_TTL_MS) queryCache.delete(k);
    }
  }
}

async function getDelayedTasks(limit = 10) {
  const cacheKey = `delayed:${limit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;
  const result = await pool.query(
    `
      SELECT
        t.id, t.title, t.status, t.priority, t.end_date, t.progress, t.updated_at,
        u.full_name AS assigned_to_name
      FROM tasks t
      LEFT JOIN users u ON u.id = t.assigned_to_id AND u.role = 'worker'
      WHERE t.end_date < CURRENT_DATE
        AND t.status <> 'Completed'
      ORDER BY t.end_date ASC
      LIMIT $1
    `,
    [limit],
  );
  setCached(cacheKey, result.rows);
  return result.rows;
}

async function getWorkerPerformance(limit = 10) {
  const cacheKey = `workerPerf:${limit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;
  const result = await pool.query(
    `
      SELECT
        u.id AS worker_id,
        u.full_name AS worker_name,
        COUNT(t.id)::int AS total_tasks,
        COUNT(*) FILTER (WHERE t.status = 'Completed')::int AS completed_tasks,
        COUNT(*) FILTER (WHERE t.status <> 'Completed')::int AS open_tasks
      FROM users u
      LEFT JOIN tasks t ON t.assigned_to_id = u.id
      WHERE u.role = 'worker'
      GROUP BY u.id, u.full_name
      ORDER BY completed_tasks DESC, total_tasks DESC
      LIMIT $1
    `,
    [limit],
  );
  const mapped = result.rows.map((row) => ({
    ...row,
    completion_rate:
      Number(row.total_tasks) > 0
        ? Math.round((Number(row.completed_tasks) / Number(row.total_tasks)) * 100)
        : 0,
  }));
  setCached(cacheKey, mapped);
  return mapped;
}

async function getTodayPhotoIssues(limit = 10) {
  const cacheKey = `photoIssues:${limit}:${new Date().toISOString().slice(0, 10)}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;
  const result = await pool.query(
    `
      SELECT
        p.id,
        p.task_id,
        p.image_url,
        p.created_at,
        p.ai_verified,
        p.ai_confidence,
        p.caption,
        t.title AS task_title
      FROM task_photos p
      LEFT JOIN tasks t ON t.id = p.task_id
      WHERE DATE(p.created_at) = CURRENT_DATE
        AND (p.ai_verified = false OR p.ai_confidence IS NULL OR p.ai_confidence < 60)
      ORDER BY p.created_at DESC
      LIMIT $1
    `,
    [limit],
  );
  setCached(cacheKey, result.rows);
  return result.rows;
}

async function getTaskSummary() {
  const cacheKey = "taskSummary";
  const cached = getCached(cacheKey);
  if (cached) return cached;
  const result = await pool.query(
    `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'Pending')::int AS pending,
        COUNT(*) FILTER (WHERE status = 'In Progress')::int AS in_progress,
        COUNT(*) FILTER (WHERE status = 'Completed')::int AS completed
      FROM tasks
    `,
  );
  const summary = result.rows[0] || { total: 0, pending: 0, in_progress: 0, completed: 0 };
  setCached(cacheKey, summary);
  return summary;
}

async function getLatestTaskPhotos(limit = 12) {
  const cacheKey = `latestPhotos:${limit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;
  const result = await pool.query(
    `
      SELECT
        p.id,
        p.task_id,
        p.image_url,
        p.caption,
        p.ai_confidence,
        p.ai_verified,
        p.created_at,
        t.title AS task_title,
        t.status AS task_status,
        t.area_name
      FROM task_photos p
      LEFT JOIN tasks t ON t.id = p.task_id
      ORDER BY p.created_at DESC
      LIMIT $1
    `,
    [limit],
  );
  setCached(cacheKey, result.rows);
  return result.rows;
}

async function updateTaskPhotoAiResult(photoId, insight) {
  if (!photoId) return;
  try {
    await pool.query(
      `UPDATE task_photos
       SET ai_confidence = $1,
           ai_verified = $2
       WHERE id = $3`,
      [insight?.confidence ?? null, insight?.verified ?? null, Number(photoId)],
    );
  } catch {
    // Keep pipeline resilient if this optional sync fails.
  }
}

async function saveConversationTurn(sessionId, role, content) {
  if (!sessionId || !role || !content) return;
  try {
    await pool.query(
      `INSERT INTO ai_chat_memory (session_id, role, content)
       VALUES ($1, $2, $3)`,
      [sessionId, role, content],
    );
  } catch {
    // Optional long-term memory table may not exist yet.
  }
}

async function getRecentSessionTurns(sessionId, limit = 10) {
  if (!sessionId) return [];
  try {
    const result = await pool.query(
      `SELECT role, content, created_at
       FROM ai_chat_memory
       WHERE session_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [sessionId, limit],
    );
    return result.rows.reverse();
  } catch {
    return [];
  }
}

module.exports = {
  getDelayedTasks,
  getWorkerPerformance,
  getTodayPhotoIssues,
  getTaskSummary,
  getLatestTaskPhotos,
  updateTaskPhotoAiResult,
  saveConversationTurn,
  getRecentSessionTurns,
};
