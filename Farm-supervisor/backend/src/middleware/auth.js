const { verifyToken } = require("../../utils/auth");

function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  return authHeader.slice(7).trim();
}

function attachUserFromToken(req) {
  const token = extractBearerToken(req);
  if (!token) return null;
  const decoded = verifyToken(token);
  if (!decoded) return null;
  const userId = Number(decoded.userId || decoded.sub);
  if (!userId || Number.isNaN(userId)) return null;
  return {
    userId,
    role: decoded.role || null,
    farmId: Number(decoded.farmId || process.env.DEFAULT_FARM_ID || 1),
  };
}

function optionalAuth(req, _res, next) {
  const user = attachUserFromToken(req);
  if (user) {
    req.user = user;
    req.userId = user.userId;
  }
  next();
}

function requireAuth(req, res, next) {
  const user = attachUserFromToken(req);
  if (!user) {
    return res.status(401).json({ success: false, message: "Authorization required" });
  }
  req.user = user;
  req.userId = user.userId;
  return next();
}

function requireRole(...roles) {
  const allowed = roles.map((r) => String(r).toLowerCase());
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authorization required" });
    }
    if (!allowed.includes(String(req.user.role || "").toLowerCase())) {
      return res.status(403).json({ success: false, message: "Insufficient permissions" });
    }
    return next();
  };
}

function requireSelfOrRole(paramName = "id", ...roles) {
  const allowed = roles.map((r) => String(r).toLowerCase());
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authorization required" });
    }
    const targetId = Number(req.params[paramName] || req.body?.id);
    if (targetId === req.user.userId) return next();
    if (allowed.includes(String(req.user.role || "").toLowerCase())) return next();
    return res.status(403).json({ success: false, message: "Insufficient permissions" });
  };
}

module.exports = {
  optionalAuth,
  requireAuth,
  requireRole,
  requireSelfOrRole,
  attachUserFromToken,
};
