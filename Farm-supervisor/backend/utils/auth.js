const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "farm-supervisor-dev-secret";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";
const USE_SCRYPT_HASH = process.env.USE_SCRYPT_HASH === "true";
const SCRYPT_KEY_LEN = 64;
const SCRYPT_PARAMS = {
  N: Number(process.env.SCRYPT_N || 16384),
  r: Number(process.env.SCRYPT_R || 8),
  p: Number(process.env.SCRYPT_P || 1),
  maxmem: 64 * 1024 * 1024,
};

function isLegacySha256Hash(hash) {
  return /^[a-f0-9]{64}$/i.test(String(hash || ""));
}

function hashPasswordSha256(password) {
  return crypto.createHash("sha256").update(password).digest("hex");
}

function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, SCRYPT_KEY_LEN, SCRYPT_PARAMS);
  return `scrypt:v1:${salt}:${derived.toString("hex")}`;
}

function verifyScryptPassword(password, hash) {
  const parts = String(hash || "").split(":");
  if (parts.length !== 4 || parts[0] !== "scrypt" || parts[1] !== "v1") return false;
  const [, , salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(String(password), salt, SCRYPT_KEY_LEN, SCRYPT_PARAMS);
  const expected = Buffer.from(expectedHex, "hex");
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

function hashPassword(password) {
  if (USE_SCRYPT_HASH) {
    return hashPasswordScrypt(password);
  }
  return hashPasswordSha256(password);
}

function verifyPassword(password, hash) {
  if (!hash) return false;
  if (isLegacySha256Hash(hash)) {
    const candidate = hashPasswordSha256(password);
    const a = Buffer.from(candidate, "utf8");
    const b = Buffer.from(hash, "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  if (String(hash).startsWith("scrypt:v1:")) {
    return verifyScryptPassword(password, hash);
  }
  return false;
}

function shouldUpgradePasswordHash(hash) {
  return USE_SCRYPT_HASH && isLegacySha256Hash(hash);
}

function generateToken(subject, extraClaims = {}) {
  return jwt.sign(
    {
      sub: String(subject),
      jti: crypto.randomBytes(12).toString("hex"),
      ...extraClaims,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN },
  );
}

function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

module.exports = {
  hashPassword,
  verifyPassword,
  shouldUpgradePasswordHash,
  generateToken,
  verifyToken,
};
