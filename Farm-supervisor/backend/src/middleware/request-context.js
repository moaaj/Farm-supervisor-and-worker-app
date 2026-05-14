const { randomUUID } = require("crypto");

function requestContext(req, res, next) {
  const requestId = req.get("x-request-id") || req.get("x-correlation-id") || randomUUID();
  req.requestId = requestId;
  req.correlationId = requestId;
  req.userId = req.user?.id || req.get("x-user-id") || null;
  res.setHeader("x-request-id", requestId);
  res.setHeader("x-correlation-id", requestId);
  req.requestStartedAt = Date.now();
  next();
}

module.exports = requestContext;
