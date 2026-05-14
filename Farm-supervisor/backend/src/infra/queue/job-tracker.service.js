const pool = require("../../../db/config");
const queue = require("./queue.service");
const logger = require("../logging/logger");

async function createJobRecord({ jobKey, jobName, payload, maxAttempts = 3 }) {
  await pool.query(
    `INSERT INTO background_jobs (job_key, job_name, status, payload, max_attempts)
     VALUES ($1, $2, 'queued', $3::jsonb, $4)
     ON CONFLICT (job_key)
     DO UPDATE SET
       payload = EXCLUDED.payload,
       max_attempts = EXCLUDED.max_attempts,
       updated_at = CURRENT_TIMESTAMP`,
    [jobKey, jobName, JSON.stringify(payload || {}), maxAttempts],
  );
}

async function markJobStatus(jobKey, status, { result, errorMessage, attempts, deadLettered } = {}) {
  await pool.query(
    `UPDATE background_jobs
     SET status = $2,
         result = COALESCE($3::jsonb, result),
         error_message = COALESCE($4, error_message),
         attempts = COALESCE($5, attempts),
         dead_lettered = COALESCE($6, dead_lettered),
         updated_at = CURRENT_TIMESTAMP,
         completed_at = CASE WHEN $2 IN ('completed', 'failed', 'dead-letter') THEN CURRENT_TIMESTAMP ELSE completed_at END
     WHERE job_key = $1`,
    [
      jobKey,
      status,
      result ? JSON.stringify(result) : null,
      errorMessage || null,
      attempts ?? null,
      deadLettered ?? null,
    ],
  );
}

function registerDeadLetterSync() {
  queue.registerDeadLetterHandler(async (record) => {
    try {
      const jobKey = record?.payload?.jobKey;
      if (!jobKey) return;
      await markJobStatus(jobKey, "dead-letter", {
        errorMessage: record.reason || "Dead-lettered by queue",
        deadLettered: true,
      });
    } catch (error) {
      logger.error("dead_letter_sync_failed", { error: error?.message || "unknown" });
    }
  });
}

module.exports = {
  createJobRecord,
  markJobStatus,
  registerDeadLetterSync,
};
