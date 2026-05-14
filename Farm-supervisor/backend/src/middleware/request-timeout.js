const logger = require("../infra/logging/logger");

function requestTimeout(ms = Number(process.env.REQUEST_TIMEOUT_MS || 15000)) {
  return (req, res, next) => {
    res.setTimeout(ms, () => {
      logger.warn("request_timeout", {
        requestId: req.requestId || req.correlationId || null,
        endpoint: req.originalUrl,
        method: req.method,
        timeoutMs: ms,
      });
      if (!res.headersSent) {
        res.status(503).json({
          success: false,
          error: "Request timeout",
          requestId: req.requestId || req.correlationId || null,
        });
      }
    });
    next();
  };
}

module.exports = requestTimeout;
