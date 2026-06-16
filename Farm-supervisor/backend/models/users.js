const pool = require("../db/config");
const { hashPassword, verifyPassword } = require("../utils/auth");

const VALID_ROLES = ["worker", "supervisor"];

function normalizeRole(role) {
  const normalized = String(role || "").toLowerCase();
  if (!VALID_ROLES.includes(normalized)) {
    throw new Error("Invalid role. Allowed roles: worker, supervisor");
  }
  return normalized;
}

function normalizeEmail(email) {
  const normalized = String(email || "").toLowerCase().trim();
  if (!normalized || !normalized.includes("@")) {
    throw new Error("A valid email is required");
  }
  return normalized;
}

function normalizeName(name) {
  const normalized = String(name || "").trim();
  if (!normalized) {
    throw new Error("Name is required");
  }
  return normalized;
}

async function findUserByLogin(login) {
  const normalized = String(login || "").toLowerCase().trim();
  if (!normalized) return null;
  const result = await pool.query(
    `SELECT id, role, full_name, email, username, password_hash, status, phone, profile_image, employee_code
     FROM users
     WHERE lower(email) = $1 OR lower(username) = $1 OR lower(coalesce(employee_code, '')) = $1`,
    [normalized],
  );
  return result.rows[0] || null;
}

async function findUserById(id) {
  const result = await pool.query(
    `SELECT id, role, full_name, email, username, status, phone, profile_image, employee_code, created_at, last_login
     FROM users
     WHERE id = $1`,
    [id],
  );
  return result.rows[0] || null;
}

async function createUser({ name, email, password, role, username, employeeCode, phone }) {
  const normalizedRole = normalizeRole(role);
  const normalizedName = normalizeName(name);
  const normalizedEmail = normalizeEmail(email);
  const normalizedUsername = String(
    username || normalizedEmail.split("@")[0] || `${normalizedRole}_${Date.now()}`,
  )
    .toLowerCase()
    .trim();
  if (!password || String(password).length < 6) {
    throw new Error("Password must be at least 6 characters");
  }

  const existing = await pool.query(
    "SELECT id FROM users WHERE lower(email) = $1 OR lower(username) = $2",
    [normalizedEmail, normalizedUsername],
  );
  if (existing.rows.length > 0) {
    throw new Error("Email or username already exists");
  }

  const result = await pool.query(
    `INSERT INTO users (role, full_name, email, username, password_hash, employee_code, status, phone)
     VALUES ($1, $2, $3, $4, $5, $6, 'Active', $7)
     RETURNING id, role, full_name, email, username, status, phone, profile_image, employee_code, created_at, last_login`,
    [
      normalizedRole,
      normalizedName,
      normalizedEmail,
      normalizedUsername,
      hashPassword(password),
      employeeCode || null,
      phone || null,
    ],
  );
  return result.rows[0];
}

async function authenticateUser({ login, password, role }) {
  const normalizedPassword = String(password || "");
  if (!normalizedPassword) return null;
  const requiredRole = role ? normalizeRole(role) : null;
  const user = await findUserByLogin(login);
  if (!user) return null;
  if (requiredRole && user.role !== requiredRole) return null;
  if (!user.password_hash) return null;
  if (!verifyPassword(normalizedPassword, user.password_hash)) return null;
  return user;
}

module.exports = {
  VALID_ROLES,
  createUser,
  authenticateUser,
  findUserByLogin,
  findUserById,
};
