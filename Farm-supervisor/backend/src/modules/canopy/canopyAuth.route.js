/**
 * Session/auth endpoints backed entirely by the real CanopyNet API.
 * Mounted at /api/auth (replacing the old Postgres-backed router).
 *
 * Approved upstream calls only:
 *   POST /api/auth/login
 *   POST /api/auth/worker/login
 *   POST /api/auth/register
 *   POST /api/auth/logout
 *   GET  /api/workers/{id}   (used only to enrich a worker's profile after login)
 */
const express = require("express");
const { canopyDirectRequest, bearerFromReq, decodeCanopyToken } = require("./canopyDirect.client");

const router = express.Router();

function normalizeRole(rawRole) {
  const value = String(rawRole || "").trim().toLowerCase();
  if (!value) return "supervisor";
  if (value.includes("worker")) return "worker";
  if (value.includes("admin") || value.includes("supervisor") || value.includes("normal")) {
    return "supervisor";
  }
  return value;
}

/** Map a CanopyNet user object (from login/register) into the shape the app expects. */
function toUserPayload(canopyUser, roleHint) {
  const role = normalizeRole(canopyUser?.role || roleHint);
  const displayName =
    canopyUser?.name || (role === "worker" ? canopyUser?.username : null) || canopyUser?.username || "";
  return {
    id: canopyUser?.id,
    role,
    fullName: displayName,
    email: canopyUser?.email || "",
    username: role === "worker" ? canopyUser?.code || String(canopyUser?.id ?? "") : canopyUser?.username,
    supervisorId: canopyUser?.code || String(canopyUser?.id ?? ""),
    employeeCode: canopyUser?.code || undefined,
    status: "Active",
    profileImage: canopyUser?.avatar_url || undefined,
    phone: canopyUser?.phone || undefined,
    createdAt: canopyUser?.created_at || undefined,
    lastLogin: undefined,
  };
}

async function enrichWorkerProfile(user, token) {
  if (!user?.id) return user;
  try {
    const worker = await canopyDirectRequest("GET", `/api/workers/${user.id}`, { token });
    return {
      ...user,
      fullName: worker?.name || user.fullName,
      email: worker?.email || user.email,
      username: worker?.code || user.username,
      supervisorId: worker?.code || user.supervisorId,
      employeeCode: worker?.code || user.employeeCode,
      phone: worker?.phone || user.phone,
      status: worker?.status || user.status,
      createdAt: worker?.created_at || user.createdAt,
    };
  } catch {
    return user;
  }
}

router.post("/login", async (req, res) => {
  try {
    const { username, password, role } = req.body || {};
    const loginId = String(username || "").trim();
    const plainPassword = String(password || "");
    const requestedRole = normalizeRole(role);

    if (!loginId) {
      return res.status(400).json({ success: false, message: "Username is required" });
    }

    let canopyResult = null;
    let lastError = null;

    if (requestedRole === "worker") {
      // Worker accounts authenticate with just a code — never fall back to
      // the admin/manager password login for this role.
      try {
        canopyResult = await canopyDirectRequest("POST", "/api/auth/worker/login", {
          body: { workerCode: loginId },
        });
      } catch (error) {
        lastError = error;
      }
      if (!canopyResult || !canopyResult.token) {
        const status = Number(lastError?.status) || 401;
        return res.status(status === 502 ? 502 : 401).json({
          success: false,
          message: lastError?.message || "Invalid worker code",
        });
      }
    } else {
      if (!plainPassword) {
        return res.status(400).json({ success: false, message: "Password is required" });
      }
      try {
        canopyResult = await canopyDirectRequest("POST", "/api/auth/login", {
          body: { username: loginId, password: plainPassword },
        });
      } catch (error) {
        lastError = error;
      }
      if (!canopyResult || !canopyResult.token) {
        const status = Number(lastError?.status) || 401;
        return res.status(status === 502 ? 502 : 401).json({
          success: false,
          message: lastError?.message || "Invalid username or password",
        });
      }
    }

    let user = toUserPayload(canopyResult.user, requestedRole);
    if (user.role === "worker") {
      user = await enrichWorkerProfile(user, canopyResult.token);
    }

    return res.json({
      success: true,
      message: canopyResult.message || "Login successful",
      token: canopyResult.token,
      user,
    });
  } catch (error) {
    console.error("CanopyNet login error:", error);
    return res.status(500).json({ success: false, message: "Login failed. Please try again." });
  }
});

router.post("/signup", async (req, res) => {
  try {
    const { fullName, name, email, username, password, role, supervisorId } = req.body || {};
    const resolvedRole = normalizeRole(role);
    const resolvedUsername = String(
      username || email?.split("@")[0] || supervisorId || name || fullName || "",
    ).trim();
    const resolvedPassword = String(password || "");

    if (!resolvedUsername || !resolvedPassword) {
      return res.status(400).json({
        success: false,
        message: "Username and password are required",
      });
    }
    if (resolvedPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters",
      });
    }

    const canopyResult = await canopyDirectRequest("POST", "/api/auth/register", {
      body: {
        username: resolvedUsername,
        password: resolvedPassword,
        role: resolvedRole,
        email: email || undefined,
      },
    });

    return res.status(201).json({
      success: true,
      message: canopyResult?.message || `${resolvedRole} account created successfully`,
      userId: canopyResult?.user?.id,
    });
  } catch (error) {
    console.error("CanopyNet signup error:", error);
    const status = Number(error?.status) || 500;
    return res.status(status === 502 ? 502 : 400).json({
      success: false,
      message: error?.message || "Failed to create account. Please try again.",
    });
  }
});

router.post("/logout", async (req, res) => {
  const token = bearerFromReq(req);
  try {
    if (token) {
      await canopyDirectRequest("POST", "/api/auth/logout", { token });
    }
  } catch {
    // JWTs are stateless — client-side removal is what matters.
  }
  return res.json({ success: true, message: "Logged out successfully" });
});

// CanopyNet has no pre-registration availability check — it enforces
// uniqueness at /api/auth/register time instead. These stubs keep the
// signup screen's live-validation UX working; the register call remains
// the source of truth for "already exists" errors.
router.get("/check-email/:email", async (_req, res) => {
  res.json({ success: true, available: true });
});

router.get("/check-username/:username", async (_req, res) => {
  res.json({ success: true, available: true });
});

router.get("/profile", async (req, res) => {
  const token = bearerFromReq(req);
  if (!token) {
    return res.status(401).json({ success: false, message: "Authorization required" });
  }
  const decoded = decodeCanopyToken(token);
  if (!decoded) {
    return res.status(401).json({ success: false, message: "Invalid session token" });
  }
  const role = normalizeRole(decoded.role);
  let user = toUserPayload(
    { id: decoded.user_id ?? decoded.id, username: decoded.username, role: decoded.role },
    role,
  );
  if (role === "worker") {
    user = await enrichWorkerProfile(user, token);
  }
  return res.json({ success: true, user });
});

router.get("/profile/:id", async (req, res) => {
  const token = bearerFromReq(req);
  if (!token) {
    return res.status(401).json({ success: false, message: "Authorization required" });
  }
  const decoded = decodeCanopyToken(token);
  if (!decoded) {
    return res.status(401).json({ success: false, message: "Invalid session token" });
  }
  const role = normalizeRole(decoded.role);
  let user = toUserPayload(
    { id: decoded.user_id ?? decoded.id, username: decoded.username, role: decoded.role },
    role,
  );
  if (role === "worker") {
    user = await enrichWorkerProfile(user, token);
  }
  return res.json({ success: true, user });
});

// CanopyNet only exposes a self-service profile update for workers
// (PUT /api/workers/{id}/profile — email/phone/avatar). There is no
// equivalent endpoint for admin/supervisor accounts.
router.put("/profile", async (req, res) => {
  const token = bearerFromReq(req);
  if (!token) {
    return res.status(401).json({ success: false, message: "Authorization required" });
  }
  const decoded = decodeCanopyToken(token);
  if (!decoded) {
    return res.status(401).json({ success: false, message: "Invalid session token" });
  }
  const role = normalizeRole(decoded.role);
  const userId = decoded.user_id ?? decoded.id;

  if (role !== "worker") {
    return res.status(400).json({
      success: false,
      message: "Admin profile details are managed in CanopyNet directly and can't be edited here.",
    });
  }

  try {
    const { fullName, email, phone, profileImage } = req.body || {};
    await canopyDirectRequest("PUT", `/api/workers/${userId}/profile`, {
      token,
      body: { email, phone, avatar_url: profileImage },
    });
    let user = toUserPayload({ id: userId, username: fullName, role: "worker" }, "worker");
    user = await enrichWorkerProfile(user, token);
    return res.json({ success: true, message: "Profile updated successfully", user });
  } catch (error) {
    const status = Number(error?.status) || 500;
    return res.status(status === 502 ? 502 : 400).json({
      success: false,
      message: error?.message || "Failed to update profile",
    });
  }
});

// CanopyNet has no password-change endpoint in its documented API.
router.put("/change-password", async (_req, res) => {
  return res.status(400).json({
    success: false,
    message: "Password changes aren't available yet — this isn't part of the CanopyNet API.",
  });
});

module.exports = router;
