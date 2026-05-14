const rateLimit = require("express-rate-limit");

function keyByUserOrIp(req) {
  return String(req.userId || req.get("x-user-id") || req.ip || "unknown");
}

const apiRateLimit = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60 * 1000),
  max: Number(process.env.RATE_LIMIT_MAX_PER_WINDOW || 120),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: keyByUserOrIp,
  message: {
    success: false,
    error: "Too many requests. Please retry shortly.",
  },
});

module.exports = {
  apiRateLimit,
};
