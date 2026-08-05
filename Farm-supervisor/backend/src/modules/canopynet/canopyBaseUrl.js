/**
 * Single source of truth for the upstream CanopyNet base URL.
 *
 * A malformed CANOPYNET_BASE_URL (pasted with surrounding quotes, a missing
 * scheme, or a stray newline) makes every `fetch` throw "TypeError: fetch
 * failed" instantly — which looks exactly like an unreachable network but
 * fails in ~5ms. Sanitize and validate the value here, fall back to the
 * known-good default, and log loudly rather than booting with a broken URL.
 */
const logger = require("../../infra/logging/logger");

// The API host. Note `testcanopynet.bijokdev.com` is the web dashboard, which
// only incidentally proxies /api — it is not the API and must not be used here.
const DEFAULT_CANOPY_BASE_URL = "https://canopynet.bijokdev.com";

/**
 * A shell that rewrites POSIX-looking arguments (Git Bash/MSYS) turns
 * `https://host` into `C:\...\cwd\https:\host`. That mangled value still
 * parses as a URL once a scheme is prepended (host becomes the drive letter),
 * so reject anything that looks like a local filesystem path outright.
 */
function looksLikeFilesystemPath(value) {
  return /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith("\\\\") || value.includes("\\");
}

/** A real upstream host is dotted (or an explicit localhost), never a bare drive letter. */
function isPlausibleHostname(hostname) {
  if (!hostname) return false;
  if (hostname === "localhost") return true;
  if (!/^[a-zA-Z0-9._-]+$/.test(hostname)) return false;
  return hostname.includes(".");
}

function sanitize(rawValue) {
  let value = String(rawValue).trim();
  // Strip a matching pair of surrounding quotes, e.g. "https://host" or 'https://host'.
  while (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  value = value.replace(/\/+$/, "");
  if (!value) return value;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value)) {
    value = `https://${value}`;
  }
  return value;
}

function resolveCanopyBaseUrl(rawValue = process.env.CANOPYNET_BASE_URL) {
  if (rawValue == null || String(rawValue).trim() === "") {
    return DEFAULT_CANOPY_BASE_URL;
  }

  const sanitized = sanitize(rawValue);
  let parsed = null;
  if (!looksLikeFilesystemPath(sanitized)) {
    try {
      parsed = new URL(sanitized);
    } catch {
      parsed = null;
    }
  }

  const validProtocol = parsed?.protocol === "http:" || parsed?.protocol === "https:";
  if (!parsed || !validProtocol || !isPlausibleHostname(parsed.hostname)) {
    logger.warn("canopynet_base_url_invalid", {
      rawValue: String(rawValue),
      sanitized,
      protocol: parsed?.protocol,
      hostname: parsed?.hostname,
      fallback: DEFAULT_CANOPY_BASE_URL,
      hint: "CANOPYNET_BASE_URL is malformed; using the built-in default instead.",
    });
    return DEFAULT_CANOPY_BASE_URL;
  }

  if (sanitized !== String(rawValue)) {
    logger.warn("canopynet_base_url_sanitized", {
      rawValue: String(rawValue),
      resolved: sanitized,
      hint: "CANOPYNET_BASE_URL needed cleanup (quotes/whitespace/scheme/trailing slash).",
    });
  }

  return sanitized;
}

const CANOPY_BASE_URL = resolveCanopyBaseUrl();

function getCanopyBaseUrl() {
  return CANOPY_BASE_URL;
}

module.exports = {
  CANOPY_BASE_URL,
  getCanopyBaseUrl,
  resolveCanopyBaseUrl,
  DEFAULT_CANOPY_BASE_URL,
};
