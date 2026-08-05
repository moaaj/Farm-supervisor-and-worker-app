const logger = require("../../infra/logging/logger");
const { CANOPY_BASE_URL } = require("./canopyBaseUrl");

// Without this bound a stalled CanopyNet keeps /api/canopynet hanging for the
// caller's full request timeout instead of failing fast.
const LOGIN_TIMEOUT_MS = 10000;

/** @type {{ token: string | null, expiresAt: number }} */
let cached = { token: null, expiresAt: 0 };
/** @type {Promise<string | null> | null} */
let loginPromise = null;
/** @type {string | null} */
let lastLoginError = null;

function extractToken(payload) {
  if (!payload || typeof payload !== "object") return null;
  return (
    payload.token ||
    payload.accessToken ||
    payload.access_token ||
    payload.jwt ||
    (payload.data &&
      (payload.data.token || payload.data.accessToken || payload.data.access_token)) ||
    null
  );
}

async function tryLogin(body) {
  const url = `${CANOPY_BASE_URL}/api/auth/login`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOGIN_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    const timedOut = err?.name === "AbortError";
    logger.error("canopynet_fetch_failed", {
      client: "canopynetAuth",
      method: "POST",
      url,
      timeoutMs: LOGIN_TIMEOUT_MS,
      timedOut,
      errName: err?.name,
      errMessage: err?.message,
      errCode: err?.code,
      causeCode: err?.cause?.code,
      causeMessage: err?.cause?.message,
      causeErrno: err?.cause?.errno,
    });
    lastLoginError = timedOut
      ? "CanopyNet login timed out"
      : "CanopyNet unreachable during service login";
    return null;
  } finally {
    clearTimeout(timer);
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      (typeof payload?.message === "string" && payload.message) ||
      (typeof payload?.error === "string" && payload.error) ||
      `CanopyNet login failed (${response.status})`;
    lastLoginError = message;
    return null;
  }
  lastLoginError = null;
  return extractToken(payload);
}

/**
 * Obtain and cache a CanopyNet JWT using CANOPYNET_EMAIL + CANOPYNET_PASSWORD (or USERNAME).
 */
async function getServerCanopyToken() {
  if (cached.token && Date.now() < cached.expiresAt) {
    return cached.token;
  }

  if (!loginPromise) {
    loginPromise = (async () => {
      const identity =
        process.env.CANOPYNET_EMAIL ||
        process.env.CANOPYNET_USERNAME ||
        "";
      const password = process.env.CANOPYNET_PASSWORD || "";
      if (!identity || !password) {
        return null;
      }

      const preferUsername = Boolean(process.env.CANOPYNET_USERNAME);
      const attempts = preferUsername
        ? [{ username: identity, password }]
        : [
            { email: identity, password },
            { username: identity, password },
          ];

      let token = null;
      lastLoginError = null;
      for (const body of attempts) {
        token = await tryLogin(body);
        if (token) {
          lastLoginError = null;
          break;
        }
      }

      if (token) {
        cached = {
          token,
          expiresAt: Date.now() + 50 * 60 * 1000,
        };
      }
      return token;
    })().finally(() => {
      loginPromise = null;
    });
  }

  return loginPromise;
}

function invalidateCanopyToken() {
  cached = { token: null, expiresAt: 0 };
}

function getLastLoginError() {
  return lastLoginError;
}

function formatBearer(value) {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("Bearer ") ? trimmed : `Bearer ${trimmed}`;
}

/**
 * Resolve Authorization for upstream CanopyNet calls.
 * Prefers server credentials so farm-app JWTs do not break protected routes.
 */
async function resolveCanopyAuthorization(incomingReq) {
  const explicit =
    incomingReq?.headers?.["x-canopynet-token"] ||
    incomingReq?.headers?.["x-canopynet-authorization"];
  if (explicit) {
    return formatBearer(String(explicit));
  }

  const serverToken = await getServerCanopyToken();
  if (serverToken) {
    return `Bearer ${serverToken}`;
  }

  return formatBearer(incomingReq?.headers?.authorization);
}

async function getAuthStatus() {
  const configured = Boolean(
    (process.env.CANOPYNET_EMAIL || process.env.CANOPYNET_USERNAME) &&
      process.env.CANOPYNET_PASSWORD,
  );
  const token = configured ? await getServerCanopyToken() : null;
  return {
    configured,
    authenticated: Boolean(token),
    loginError: configured && !token ? lastLoginError : null,
  };
}

module.exports = {
  getServerCanopyToken,
  invalidateCanopyToken,
  resolveCanopyAuthorization,
  getAuthStatus,
  getLastLoginError,
  warmCanopyNetAuth: getServerCanopyToken,
};
