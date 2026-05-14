const logger = require("../infra/logging/logger");
const metrics = require("../infra/monitoring/metrics.service");

function requestLogger(req, res, next) {
  const startedAt = Date.now();
  res.on("finish", () => {
    const latencyMs = Date.now() - startedAt;
    const endpoint = `${req.method} ${req.baseUrl || ""}${req.path || req.originalUrl}`;
    metrics.recordRequest({
      endpoint,
      latencyMs,
      statusCode: res.statusCode,
    });
    logger.info("http_request", {
      requestId: req.requestId || req.correlationId || null,
      userId: req.userId || null,
      endpoint,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      latencyMs,
      ip: req.ip,
      userAgent: req.get("user-agent"),
    });
  });
  next();
}

module.exports = requestLogger;
