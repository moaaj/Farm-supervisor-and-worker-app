/**
 * Thin HTTP client that forwards the CALLING USER'S OWN CanopyNet JWT to the
 * real CanopyNet API (https://testcanopynet.bijokdev.com). Unlike
 * `canopynet/canopyClient.js` (which prefers a shared server-level service
 * account for read-only IoT telemetry), every request here is made as the
 * signed-in user so CanopyNet's own auth/tasks/workers/areas/attendance
 * endpoints see the correct identity.
 */

const logger = require("../../infra/logging/logger");
const { CANOPY_BASE_URL } = require("../canopynet/canopyBaseUrl");

// CanopyNet occasionally has slow/transient upstream hiccups (observed: a GET
// that normally takes ~150ms taking 10s+ and coming back as a 502). Bound each
// attempt with a timeout and retry once so a single blip doesn't surface as a
// user-facing "Failed to fetch" error.
const REQUEST_TIMEOUT_MS = 8000;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hostnameOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

async function parseResponseBody(response) {
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return response.json();
  }
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function isHtmlPayload(payload) {
  return (
    typeof payload === "string" &&
    /^\s*<!DOCTYPE html|^\s*<html/i.test(payload.trim())
  );
}

function htmlErrorMessage(status) {
  if (status === 502 || status === 503 || status === 504) {
    return "CanopyNet server unavailable. Please try again later.";
  }
  if (status === 404) return "CanopyNet route not found";
  if (status === 401 || status === 403) return "CanopyNet authorization required";
  return `CanopyNet request failed (${status})`;
}

function extractErrorMessage(payload, status) {
  if (payload == null) return `CanopyNet request failed with status ${status}`;
  if (isHtmlPayload(payload)) return htmlErrorMessage(status);
  if (typeof payload === "string" && payload.trim()) return payload.trim();
  if (typeof payload.message === "string" && payload.message.trim()) {
    return payload.message.trim();
  }
  if (typeof payload.error === "string" && payload.error.trim()) {
    return payload.error.trim();
  }
  return "CanopyNet request failed";
}

/**
 * @param {string} method
 * @param {string} path e.g. "/api/tasks/me/tasks"
 * @param {{ token?: string | null, body?: unknown }} [options]
 */
async function attemptRequest(method, url, headers, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const fetchOptions = { method, headers, signal: controller.signal };
  if (body !== undefined) {
    fetchOptions.body = JSON.stringify(body);
  }

  let response;
  const startedAt = Date.now();
  try {
    response = await fetch(url, fetchOptions);
  } catch (err) {
    const timedOut = err?.name === "AbortError";
    logger.error("canopynet_fetch_failed", {
      client: "canopyDirect",
      method,
      url,
      hostname: hostnameOf(url),
      timeoutMs: REQUEST_TIMEOUT_MS,
      elapsedMs: Date.now() - startedAt,
      timedOut,
      errName: err?.name,
      errMessage: err?.message,
      errCode: err?.code,
      errErrno: err?.errno,
      causeName: err?.cause?.name,
      causeCode: err?.cause?.code,
      causeMessage: err?.cause?.message,
      causeErrno: err?.cause?.errno,
      causeSyscall: err?.cause?.syscall,
      causeHost: err?.cause?.hostname,
      causeAddress: err?.cause?.address,
      causePort: err?.cause?.port,
      nestedCauseCode: err?.cause?.cause?.code,
      nestedCauseMessage: err?.cause?.cause?.message,
    });
    throw {
      status: 502,
      message: timedOut ? "CanopyNet request timed out" : "CanopyNet unreachable",
      retryable: true,
    };
  } finally {
    clearTimeout(timer);
  }

  const payload = await parseResponseBody(response);

  if (isHtmlPayload(payload)) {
    const status = response.status === 200 ? 404 : response.status;
    throw { status, message: htmlErrorMessage(status), retryable: RETRYABLE_STATUSES.has(status) };
  }

  if (!response.ok) {
    throw {
      status: response.status,
      message: extractErrorMessage(payload, response.status),
      retryable: RETRYABLE_STATUSES.has(response.status),
    };
  }

  return payload;
}

/**
 * @param {string} method
 * @param {string} path e.g. "/api/tasks/me/tasks"
 * @param {{ token?: string | null, body?: unknown }} [options]
 */
async function canopyDirectRequest(method, path, options = {}) {
  const { token, body } = options;
  const url = `${CANOPY_BASE_URL}${path}`;
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = token.startsWith("Bearer ") ? token : `Bearer ${token}`;
  }

  // GET/HEAD are safe to retry; mutating requests are only retried when they
  // never reached CanopyNet (network error/timeout), never after a response.
  const isIdempotent = method.toUpperCase() === "GET" || method.toUpperCase() === "HEAD";

  try {
    return await attemptRequest(method, url, headers, body);
  } catch (err) {
    if (!err?.retryable) throw err;
    if (!isIdempotent) throw err;
    await sleep(300);
    try {
      return await attemptRequest(method, url, headers, body);
    } catch (retryErr) {
      throw retryErr;
    }
  }
}

function bearerFromReq(req) {
  const header = req?.headers?.authorization;
  if (!header || typeof header !== "string") return null;
  const trimmed = header.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("Bearer ") ? trimmed.slice(7).trim() : trimmed;
}

/** Decode (without verifying signature — CanopyNet already signed it) the JWT payload. */
function decodeCanopyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(
      "utf8",
    );
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

module.exports = {
  canopyDirectRequest,
  bearerFromReq,
  decodeCanopyToken,
  CANOPY_BASE_URL,
};
