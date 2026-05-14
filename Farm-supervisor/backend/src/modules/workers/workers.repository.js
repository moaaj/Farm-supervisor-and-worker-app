const pool = require("../../../db/config");

async function getAllWorkersWithStats(taskType) {
  const result = await pool.query(
    `
      SELECT
        u.id,
        u.full_name AS name,
        w.expertise,
        w.availability,
        w.location,
        COALESCE(all_stats.total_tasks, 0)::int AS total_tasks,
        COALESCE(all_stats.completed_tasks, 0)::int AS completed_tasks,
        COALESCE(all_stats.active_tasks, 0)::int AS active_tasks,
        COALESCE(all_stats.on_time_completed, 0)::int AS on_time_completed,
        COALESCE(sim_stats.similar_total, 0)::int AS similar_total,
        COALESCE(sim_stats.similar_completed, 0)::int AS similar_completed,
        COALESCE(sim_stats.avg_completion_hours, 0)::numeric AS avg_completion_hours,
        COALESCE(perf.adaptive_weight, 1.0)::numeric AS adaptive_weight,
        COALESCE(perf.completion_rate, 0)::numeric AS learned_completion_rate,
        COALESCE(perf.reliability_rate, 0)::numeric AS learned_reliability_rate
      FROM users u
      INNER JOIN workers w ON w.id = u.id
      LEFT JOIN (
        SELECT
          assigned_to_id AS worker_id,
          COUNT(*) AS total_tasks,
          COUNT(*) FILTER (WHERE status = 'Completed') AS completed_tasks,
          COUNT(*) FILTER (WHERE status IN ('Pending', 'In Progress')) AS active_tasks,
          COUNT(*) FILTER (
            WHERE status = 'Completed'
              AND end_date IS NOT NULL
              AND updated_at::date <= end_date
          ) AS on_time_completed
        FROM tasks
        WHERE assigned_to_id IS NOT NULL
        GROUP BY assigned_to_id
      ) all_stats ON all_stats.worker_id = u.id
      LEFT JOIN (
        SELECT
          assigned_to_id AS worker_id,
          COUNT(*) AS similar_total,
          COUNT(*) FILTER (WHERE status = 'Completed') AS similar_completed,
          AVG(
            CASE
              WHEN status = 'Completed' THEN EXTRACT(EPOCH FROM (updated_at - created_at)) / 3600.0
              ELSE NULL
            END
          ) AS avg_completion_hours
        FROM tasks
        WHERE assigned_to_id IS NOT NULL
          AND ($1::text IS NULL OR task_type = $1)
        GROUP BY assigned_to_id
      ) sim_stats ON sim_stats.worker_id = u.id
      LEFT JOIN worker_task_type_performance perf
        ON perf.worker_id = u.id
       AND ($1::text IS NULL OR perf.task_type = $1)
      WHERE u.role = 'worker'
      ORDER BY u.full_name ASC
    `,
    [taskType || null],
  );
  return result.rows;
}

async function createRecommendationEvent({ recommendationId, taskType, area, recommendedWorkerIds }) {
  await pool.query(
    `INSERT INTO worker_recommendation_events (
      recommendation_id, task_type, area, recommended_worker_ids
    ) VALUES ($1, $2, $3, $4)`,
    [recommendationId, taskType, area || null, JSON.stringify(recommendedWorkerIds || [])],
  );
}

async function linkRecommendationSelection({ recommendationId, selectedWorkerId, taskId }) {
  await pool.query(
    `UPDATE worker_recommendation_events
     SET selected_worker_id = $2,
         task_id = COALESCE($3, task_id),
         updated_at = CURRENT_TIMESTAMP
     WHERE recommendation_id = $1`,
    [recommendationId, selectedWorkerId || null, taskId || null],
  );
}

async function saveRecommendationFeedback({ recommendationId, useful, note }) {
  await pool.query(
    `UPDATE worker_recommendation_events
     SET supervisor_feedback_useful = $2,
         supervisor_feedback_note = $3,
         updated_at = CURRENT_TIMESTAMP
     WHERE recommendation_id = $1`,
    [recommendationId, useful, note || null],
  );
}

async function getTaskForLearning(taskId) {
  const result = await pool.query(
    `SELECT id, assigned_to_id, task_type, status, created_at, updated_at, end_date
     FROM tasks
     WHERE id = $1
     LIMIT 1`,
    [Number(taskId)],
  );
  return result.rows[0] || null;
}

async function recomputeWorkerTaskTypePerformance(workerId, taskType) {
  await pool.query(
    `
      WITH src AS (
        SELECT
          assigned_to_id AS worker_id,
          task_type,
          COUNT(*)::int AS assignments,
          COUNT(*) FILTER (WHERE status = 'Completed')::int AS successes,
          COUNT(*) FILTER (WHERE status = 'Cancelled')::int AS failed,
          COUNT(*) FILTER (
            WHERE status = 'Completed' AND end_date IS NOT NULL AND updated_at::date > end_date
          )::int AS delayed,
          COALESCE(
            AVG(
              CASE
                WHEN status = 'Completed' THEN EXTRACT(EPOCH FROM (updated_at - created_at)) / 3600.0
                ELSE NULL
              END
            ),
            0
          )::numeric AS avg_completion_hours
        FROM tasks
        WHERE assigned_to_id = $1
          AND task_type = $2
        GROUP BY assigned_to_id, task_type
      )
      INSERT INTO worker_task_type_performance (
        worker_id, task_type, assignments, successes, delayed, failed,
        avg_completion_hours, completion_rate, reliability_rate, adaptive_weight, updated_at
      )
      SELECT
        src.worker_id,
        src.task_type,
        src.assignments,
        src.successes,
        src.delayed,
        src.failed,
        src.avg_completion_hours,
        CASE WHEN src.assignments > 0 THEN src.successes::numeric / src.assignments ELSE 0 END AS completion_rate,
        CASE WHEN src.successes > 0 THEN (src.successes - src.delayed)::numeric / src.successes ELSE 0 END AS reliability_rate,
        GREATEST(
          0.7,
          LEAST(
            1.3,
            1.0
            + ((CASE WHEN src.assignments > 0 THEN src.successes::numeric / src.assignments ELSE 0 END) - 0.5) * 0.4
            + ((CASE WHEN src.successes > 0 THEN (src.successes - src.delayed)::numeric / src.successes ELSE 0 END) - 0.5) * 0.2
            - (CASE WHEN src.assignments > 0 THEN src.failed::numeric / src.assignments ELSE 0 END) * 0.3
          )
        ) AS adaptive_weight,
        CURRENT_TIMESTAMP
      FROM src
      ON CONFLICT (worker_id, task_type)
      DO UPDATE SET
        assignments = EXCLUDED.assignments,
        successes = EXCLUDED.successes,
        delayed = EXCLUDED.delayed,
        failed = EXCLUDED.failed,
        avg_completion_hours = EXCLUDED.avg_completion_hours,
        completion_rate = EXCLUDED.completion_rate,
        reliability_rate = EXCLUDED.reliability_rate,
        adaptive_weight = EXCLUDED.adaptive_weight,
        updated_at = CURRENT_TIMESTAMP
    `,
    [Number(workerId), taskType],
  );
}

module.exports = {
  getAllWorkersWithStats,
  createRecommendationEvent,
  linkRecommendationSelection,
  saveRecommendationFeedback,
  getTaskForLearning,
  recomputeWorkerTaskTypePerformance,
};
