const rateLimit = require("express-rate-limit");

function keyByUserOrIp(req) {
  const ip = rateLimit.ipKeyGenerator(req);
  return String(req.userId || req.get("x-user-id") || ip || "unknown");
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

const authRateLimit = rateLimit({
  windowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  max: Number(process.env.AUTH_RATE_LIMIT_MAX || 20),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => rateLimit.ipKeyGenerator(req),
  message: {
    success: false,
    message: "Too many authentication attempts. Please try again later.",
  },
});

module.exports = {
  apiRateLimit,
  authRateLimit,
};
