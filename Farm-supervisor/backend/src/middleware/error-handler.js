const logger = require("../infra/logging/logger");
const metrics = require("../infra/monitoring/metrics.service");

function errorHandler(err, req, res, _next) {
  const status = err?.statusCode || 500;
  const message = err?.message || "Internal server error";
  metrics.recordError();
  logger.error("unhandled_error", {
    requestId: req?.requestId || req?.correlationId || null,
    userId: req?.userId || null,
    endpoint: req?.originalUrl || null,
    method: req?.method || null,
    statusCode: status,
    errorMessage: message,
    stack: err?.stack || null,
  });
  if (res.headersSent) return;
  res.status(status).json({
    success: false,
    error: message,
    requestId: req?.requestId || req?.correlationId || null,
    correlationId: req?.requestId || req?.correlationId || null,
  });
}

module.exports = errorHandler;
