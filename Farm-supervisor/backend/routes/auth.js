const express = require("express");
const router = express.Router();
const pool = require("../db/config");
const { hashPassword, verifyPassword, generateToken } = require("../utils/auth");
const {
  VALID_ROLES,
  authenticateUser,
  findUserById,
  findUserByLogin,
} = require("../models/users");

function toUserPayload(user) {
  return {
    id: user.id,
    role: user.role,
    fullName: user.full_name,
    email: user.email,
    username: user.username,
    employeeCode: user.employee_code,
    status: user.status,
    profileImage: user.profile_image,
    phone: user.phone,
    createdAt: user.created_at,
    lastLogin: user.last_login,
  };
}

router.post("/signup", async (req, res) => {
  try {
    const {
      fullName,
      name,
      email,
      username,
      password,
      phone,
      role,
      supervisorId,
      employeeId,
      employeeCode,
      skills,
      availability,
      experience,
      location,
      remarks,
    } = req.body || {};

    const resolvedName = String(fullName || name || "").trim();
    const resolvedEmail = String(email || "").trim().toLowerCase();
    const resolvedPassword = String(password || "");
    const resolvedRole = role ? String(role).toLowerCase() : "worker";
    const resolvedEmployeeCode = String(
      supervisorId || employeeId || employeeCode || "",
    )
      .trim()
      .toUpperCase();

    if (!resolvedName || !resolvedEmail || !resolvedPassword) {
      return res.status(400).json({
        success: false,
        message: "Name, email, and password are required",
      });
    }
    if (!VALID_ROLES.includes(resolvedRole)) {
      return res.status(400).json({
        success: false,
        message: "Role must be worker or supervisor",
      });
    }
    if (resolvedPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters",
      });
    }

    const resolvedUsername = String(
      username || resolvedEmail.split("@")[0] || resolvedName.replace(/\s+/g, "."),
    )
      .trim()
      .toLowerCase();

    const existing = resolvedEmployeeCode
      ? await pool.query(
          "SELECT id FROM users WHERE email = $1 OR username = $2 OR employee_code = $3",
          [resolvedEmail, resolvedUsername, resolvedEmployeeCode],
        )
      : await pool.query(
          "SELECT id FROM users WHERE email = $1 OR username = $2",
          [resolvedEmail, resolvedUsername],
        );
    if (existing.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Email or username already exists",
      });
    }

    const userInsert = await pool.query(
      `INSERT INTO users (role, full_name, email, username, password_hash, employee_code, status, phone)
       VALUES ($1, $2, $3, $4, $5, $6, 'Active', $7)
       RETURNING id`,
      [
        resolvedRole,
        resolvedName,
        resolvedEmail,
        resolvedUsername,
        hashPassword(resolvedPassword),
        resolvedEmployeeCode || null,
        phone || null,
      ],
    );
    const userId = userInsert.rows[0].id;

    if (resolvedRole === "worker") {
      await pool.query(
        `INSERT INTO workers (id, expertise, availability, experience, location, remarks)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          userId,
          Array.isArray(skills)
            ? skills
            : typeof skills === "string"
              ? skills.split(",").map((s) => s.trim())
              : [],
          availability || "Available",
          experience || 0,
          location || "Block A",
          remarks || "",
        ],
      );
    } else {
      await pool.query(
        "INSERT INTO supervisors (id) VALUES ($1) ON CONFLICT (id) DO NOTHING",
        [userId],
      );
    }

    return res.status(201).json({
      success: true,
      message: `${resolvedRole} account created successfully`,
      userId,
    });
  } catch (error) {
    console.error("Signup error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create account. Please try again.",
    });
  }
});

// ============================================
// LOGIN - Authenticate user (worker or supervisor)
// ============================================
router.post("/login", async (req, res) => {
  try {
    const { username, password, role } = req.body;
    const login = String(username || "").trim().toLowerCase();
    const plainPassword = String(password || "");

    if (!login || !plainPassword) {
      return res.status(400).json({ success: false, message: "Username and password are required" });
    }
    if (role && !VALID_ROLES.includes(String(role).toLowerCase())) {
      return res.status(400).json({ success: false, message: "Role must be worker or supervisor" });
    }
    const loginRecord = await findUserByLogin(login);
    if (!loginRecord) {
      return res.status(401).json({ success: false, message: "Invalid username or password" });
    }
    if (role && loginRecord.role !== String(role).toLowerCase()) {
      return res.status(403).json({
        success: false,
        message: `This account is registered as ${loginRecord.role}. Please use the correct app/account type.`,
      });
    }

    const user = await authenticateUser({
      login,
      password: plainPassword,
      role: role ? String(role).toLowerCase() : null,
    });
    if (!user) {
      return res.status(401).json({ success: false, message: "Invalid username or password" });
    }
    if (user.status !== "Active") {
      return res.status(403).json({ success: false, message: "Account is not active. Please contact administrator." });
    }

    await pool.query("UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = $1", [user.id]);
    const updated = await findUserById(user.id);
    if (!updated) {
      return res.status(401).json({ success: false, message: "Invalid username or password" });
    }
    const token = generateToken(updated.id, {
      userId: updated.id,
      role: updated.role,
      farmId: updated.farm_id || Number(process.env.DEFAULT_FARM_ID || 1),
    });
    if (!token) {
      return res.status(500).json({ success: false, message: "Login failed. Please try again." });
    }
    res.json({
      success: true,
      message: "Login successful",
      token,
      refreshToken: generateToken(`${updated.id}_refresh`, { type: "refresh" }),
      user: toUserPayload(updated),
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ success: false, message: "Login failed. Please try again." });
  }
});

// ============================================
// LOGOUT - End session
// ============================================
router.post("/logout", async (req, res) => {
  res.json({ success: true, message: "Logged out successfully" });
});

// ============================================
// GET PROFILE - Get current supervisor profile
// ============================================
router.get("/profile", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ success: false, message: "Authorization required" });
    }
    const result = await pool.query(
      `SELECT id, role, full_name, email, username, employee_code, status, profile_image, phone, created_at, last_login
       FROM users WHERE role = 'supervisor' ORDER BY id LIMIT 1`,
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Supervisor not found" });
    }
    res.json({ success: true, user: toUserPayload(result.rows[0]) });
  } catch (error) {
    console.error("Profile error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch profile" });
  }
});

// ============================================
// CHECK EMAIL - Check if email is available
// ============================================
router.get("/check-email/:email", async (req, res) => {
  try {
    const { email } = req.params;
    const result = await pool.query("SELECT id FROM users WHERE email = $1", [email.toLowerCase()]);
    res.json({ success: true, available: result.rows.length === 0 });
  } catch (error) {
    console.error('Check email error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to check email'
    });
  }
});

// ============================================
// CHECK USERNAME - Check if username is available
// ============================================
router.get("/check-username/:username", async (req, res) => {
  try {
    const { username } = req.params;
    const result = await pool.query("SELECT id FROM users WHERE username = $1", [username.toLowerCase()]);
    res.json({ success: true, available: result.rows.length === 0 });
  } catch (error) {
    console.error('Check username error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to check username'
    });
  }
});

// ============================================
// UPDATE PROFILE - Update supervisor profile
// ============================================
router.put("/profile", async (req, res) => {
  try {
    const { id, fullName, email, phone, profileImage } = req.body;
    if (!id) return res.status(400).json({ success: false, message: "User ID is required" });
    if (email) {
      const emailCheck = await pool.query("SELECT id FROM users WHERE email = $1 AND id != $2", [email.toLowerCase(), id]);
      if (emailCheck.rows.length > 0) {
        return res.status(409).json({ success: false, message: "Email already in use by another account" });
      }
    }
    const result = await pool.query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           email = COALESCE($2, email),
           phone = COALESCE($3, phone),
           profile_image = COALESCE($4, profile_image),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $5 AND role = 'supervisor'
       RETURNING id, role, full_name, email, username, employee_code, status, profile_image, phone, created_at, last_login`,
      [fullName, email?.toLowerCase(), phone, profileImage, id],
    );
    if (result.rows.length === 0) return res.status(404).json({ success: false, message: "Supervisor not found" });
    res.json({ success: true, message: "Profile updated successfully", user: toUserPayload(result.rows[0]) });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update profile'
    });
  }
});

// ============================================
// CHANGE PASSWORD - Update supervisor password
// ============================================
router.put("/change-password", async (req, res) => {
  try {
    const { id, currentPassword, newPassword } = req.body;
    if (!id || !currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: "All fields are required" });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: "New password must be at least 6 characters" });
    }
    const result = await pool.query(
      "SELECT password_hash FROM users WHERE id = $1 AND role = 'supervisor'",
      [id],
    );
    if (result.rows.length === 0) return res.status(404).json({ success: false, message: "Supervisor not found" });
    if (!verifyPassword(currentPassword, result.rows[0].password_hash)) {
      return res.status(401).json({ success: false, message: "Current password is incorrect" });
    }
    await pool.query("UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", [
      hashPassword(newPassword),
      id,
    ]);
    res.json({ success: true, message: "Password changed successfully" });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to change password'
    });
  }
});

// ============================================
// GET PROFILE BY ID - Get specific supervisor profile
// ============================================
router.get("/profile/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const user = await pool.query(
      `SELECT id, role, full_name, email, username, employee_code, status, profile_image, phone, created_at, last_login
       FROM users WHERE id = $1 AND role = 'supervisor'`,
      [id],
    );
    if (user.rows.length === 0) return res.status(404).json({ success: false, message: "Supervisor not found" });
    res.json({ success: true, user: toUserPayload(user.rows[0]) });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch profile'
    });
  }
});

module.exports = router;

