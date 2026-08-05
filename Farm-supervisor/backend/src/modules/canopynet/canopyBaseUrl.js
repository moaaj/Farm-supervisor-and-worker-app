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

const DEFAULT_CANOPY_BASE_URL = "https://testcanopynet.bijokdev.com";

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
  try {
    parsed = new URL(sanitized);
  } catch {
    parsed = null;
  }

  if (!parsed || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) {
    logger.warn("canopynet_base_url_invalid", {
      rawValue: String(rawValue),
      sanitized,
      protocol: parsed?.protocol,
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
