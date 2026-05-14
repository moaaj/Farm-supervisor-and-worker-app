const logger = require("../logging/logger");
const metrics = require("./metrics.service");

const DEFAULTS = {
  ERROR_RATE_THRESHOLD: Number(process.env.ALERT_ERROR_RATE_THRESHOLD || 0.1),
  SLOW_API_P95_MS: Number(process.env.ALERT_SLOW_API_P95_MS || 500),
  FAILED_AI_JOBS_THRESHOLD: Number(process.env.ALERT_FAILED_AI_JOBS_THRESHOLD || 3),
  QUEUE_BACKLOG_THRESHOLD: Number(process.env.ALERT_QUEUE_BACKLOG_THRESHOLD || 50),
};

function evaluateAlerts(queueStats = {}) {
  const snapshot = metrics.getSnapshot();
  const alerts = [];

  if (snapshot.rates.errorRate >= DEFAULTS.ERROR_RATE_THRESHOLD) {
    alerts.push({
      type: "high_error_rate",
      severity: "high",
      message: `Error rate ${snapshot.rates.errorRate} exceeded threshold ${DEFAULTS.ERROR_RATE_THRESHOLD}`,
    });
  }

  if (snapshot.latency.p95Ms > DEFAULTS.SLOW_API_P95_MS) {
    alerts.push({
      type: "slow_api",
      severity: "medium",
      message: `API p95 ${snapshot.latency.p95Ms}ms exceeded ${DEFAULTS.SLOW_API_P95_MS}ms`,
    });
  }

  const failedAiJobs = Number(queueStats.failedByJob?.["ai.photo-analysis"] || 0);
  if (failedAiJobs >= DEFAULTS.FAILED_AI_JOBS_THRESHOLD) {
    alerts.push({
      type: "failed_ai_jobs",
      severity: "high",
      message: `Failed AI jobs ${failedAiJobs} exceeded threshold ${DEFAULTS.FAILED_AI_JOBS_THRESHOLD}`,
    });
  }

  const backlog = Number(queueStats.pending || 0);
  if (backlog >= DEFAULTS.QUEUE_BACKLOG_THRESHOLD) {
    alerts.push({
      type: "queue_backlog",
      severity: "medium",
      message: `Queue backlog ${backlog} exceeded threshold ${DEFAULTS.QUEUE_BACKLOG_THRESHOLD}`,
    });
  }

  for (const alert of alerts) {
    logger.warn("monitoring_alert", {
      ...alert,
      errorRate: snapshot.rates.errorRate,
      p95Ms: snapshot.latency.p95Ms,
      queuePending: backlog,
    });
  }

  return alerts;
}

module.exports = {
  evaluateAlerts,
};
