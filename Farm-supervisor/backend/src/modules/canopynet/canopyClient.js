const {
  resolveCanopyAuthorization,
  invalidateCanopyToken,
} = require("./canopynetAuth");
const logger = require("../../infra/logging/logger");
const { CANOPY_BASE_URL } = require("./canopyBaseUrl");

// Same bounded-timeout + single-retry treatment as canopy/canopyDirect.client.js,
// so a slow/transient CanopyNet hiccup on phases/blocks doesn't hang the request
// or surface as an unbounded "Failed to fetch".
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

/** Human-readable message for an HTML/error response, based on HTTP status. */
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
  if (isHtmlPayload(payload)) {
    return htmlErrorMessage(status);
  }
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
 * Core HTTP client for the external CanopyNet API.
 * @param {string} method
 * @param {string} path
 * @param {import('express').Request} incomingReq
 * @param {unknown} [body]
 * @param {{ isRetry?: boolean, isTransientRetry?: boolean }} [options]
 */
async function canopyRequest(method, path, incomingReq, body, options = {}) {
  const url = `${CANOPY_BASE_URL}${path}`;
  const headers = {
    "Content-Type": "application/json",
  };

  const authorization = await resolveCanopyAuthorization(incomingReq);
  if (authorization) {
    headers.Authorization = authorization;
  }

  const fetchOptions = {
    method,
    headers,
  };

  if (body !== undefined) {
    fetchOptions.body = JSON.stringify(body);
  }

  const isIdempotent = method.toUpperCase() === "GET" || method.toUpperCase() === "HEAD";
  const canRetryTransient = isIdempotent && !options.isTransientRetry;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  fetchOptions.signal = controller.signal;

  let response;
  const startedAt = Date.now();
  try {
    response = await fetch(url, fetchOptions);
  } catch (err) {
    logger.error("canopynet_fetch_failed", {
      client: "canopyClient",
      method,
      url,
      hostname: hostnameOf(url),
      timeoutMs: REQUEST_TIMEOUT_MS,
      elapsedMs: Date.now() - startedAt,
      willRetry: Boolean(canRetryTransient),
      timedOut: err?.name === "AbortError",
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
    if (canRetryTransient) {
      await sleep(300);
      return canopyRequest(method, path, incomingReq, body, { ...options, isTransientRetry: true });
    }
    const timedOut = err?.name === "AbortError";
    throw { status: 502, message: timedOut ? "CanopyNet request timed out" : "CanopyNet unreachable" };
  } finally {
    clearTimeout(timer);
  }

  const payload = await parseResponseBody(response);

  if (isHtmlPayload(payload)) {
    const status = response.status === 200 ? 404 : response.status;
    if (canRetryTransient && RETRYABLE_STATUSES.has(status)) {
      await sleep(300);
      return canopyRequest(method, path, incomingReq, body, { ...options, isTransientRetry: true });
    }
    throw {
      status,
      message: htmlErrorMessage(status),
    };
  }

  if (response.status === 401 && !options.isRetry) {
    invalidateCanopyToken();
    return canopyRequest(method, path, incomingReq, body, { ...options, isRetry: true });
  }

  if (!response.ok) {
    if (canRetryTransient && RETRYABLE_STATUSES.has(response.status)) {
      await sleep(300);
      return canopyRequest(method, path, incomingReq, body, { ...options, isTransientRetry: true });
    }
    throw {
      status: response.status,
      message: extractErrorMessage(payload, response.status),
    };
  }

  return payload;
}

async function canopyGet(path, req) {
  return canopyRequest("GET", path, req);
}

async function canopyPost(path, body, req) {
  return canopyRequest("POST", path, req, body);
}

async function canopyPut(path, body, req) {
  return canopyRequest("PUT", path, req, body);
}

async function canopyDelete(path, req) {
  return canopyRequest("DELETE", path, req);
}

module.exports = {
  canopyRequest,
  canopyGet,
  canopyPost,
  canopyPut,
  canopyDelete,
};
