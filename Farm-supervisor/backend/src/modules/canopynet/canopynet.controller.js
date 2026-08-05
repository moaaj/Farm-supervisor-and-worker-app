const path = require("path");
const {
  canopyGet,
  canopyPost,
  canopyPut,
  canopyDelete,
  canopyRequest,
} = require("./canopyClient");
const { CANOPYNET_ENDPOINT_GROUPS, usesApiPrefix, CANOPY_PATH_ALIASES } = require("./canopynet.paths");
const { getAuthStatus } = require("./canopynetAuth");

const CANOPY_BASE_URL = process.env.CANOPYNET_BASE_URL || "https://testcanopynet.bijokdev.com";

/**
 * Resolve `.`/`..` segments (e.g. "/phases/../workers") before the allowlist
 * check AND before building the upstream URL, so a traversal path can't pass
 * the "/phases"-prefix check and then get re-interpreted by fetch's URL
 * parser as a request to an unapproved CanopyNet path (using the server's
 * privileged service-account credentials).
 */
function normalizeSuffix(rawPath) {
  const bare = String(rawPath || "").split("?")[0];
  if (bare === "" || bare === "/") return "";
  const normalized = path.posix.normalize(bare);
  return normalized === "/" ? "" : normalized;
}

function buildCanopyPath(req, normalizedSuffix) {
  let suffix = normalizedSuffix;
  if (CANOPY_PATH_ALIASES[suffix]) {
    suffix = CANOPY_PATH_ALIASES[suffix];
  }
  const query = new URLSearchParams(
    Object.entries(req.query || {}).flatMap(([key, value]) => {
      if (value == null) return [];
      if (Array.isArray(value)) {
        return value.map((entry) => [key, String(entry)]);
      }
      return [[key, String(value)]];
    }),
  ).toString();
  const pathCore = usesApiPrefix(suffix) ? `/api${suffix}` : suffix || "/";
  return `${pathCore}${query ? `?${query}` : ""}`;
}

/**
 * This generic proxy is now restricted to Phases & Blocks only — every other
 * CanopyNet capability (auth, tasks, workers, areas, attendance) has its own
 * dedicated route under /api/* and non-approved features (assets, GPS, mesh
 * nodes, voltage, LoRa, devices, UGV, weather, analytics) have been removed
 * from the app entirely.
 */
const ALLOWED_PROXY_PREFIXES = ["/phases", "/blocks"];

function isAllowedProxyPath(normalizedSuffix) {
  return ALLOWED_PROXY_PREFIXES.some(
    (prefix) => normalizedSuffix === prefix || normalizedSuffix.startsWith(`${prefix}/`),
  );
}

async function proxyToCanopy(req, res) {
  const method = req.method.toUpperCase();
  const requestSuffix = normalizeSuffix(req.path);

  if (!isAllowedProxyPath(requestSuffix)) {
    return res.status(403).json({
      success: false,
      error: "This CanopyNet endpoint is not part of the app's approved API surface",
    });
  }

  const canopyPath = buildCanopyPath(req, requestSuffix);

  try {
    let data;
    switch (method) {
      case "GET":
        data = await canopyGet(canopyPath, req);
        break;
      case "POST":
        data = await canopyPost(canopyPath, req.body, req);
        break;
      case "PUT":
        data = await canopyPut(canopyPath, req.body, req);
        break;
      case "PATCH":
        data = await canopyRequest("PATCH", canopyPath, req, req.body);
        break;
      case "DELETE":
        data = await canopyDelete(canopyPath, req);
        break;
      default:
        return res.status(405).json({
          success: false,
          error: `Method ${method} not supported for CanopyNet proxy`,
        });
    }

    if (data == null) {
      return res.status(204).end();
    }
    return res.json(data);
  } catch (error) {
    const status = Number(error?.status) || 502;
    return res.status(status).json({
      success: false,
      error: error?.message || "CanopyNet request failed",
      source: "canopynet",
    });
  }
}

/**
 * CanopyNet has no flat /blocks endpoint — blocks are nested under
 * /api/phases/{id}/blocks. Aggregate them so the apps get one list.
 */
async function getAllBlocks(req, res) {
  try {
    const phases = await canopyGet("/api/phases", req);
    const phaseList = Array.isArray(phases) ? phases : [];
    const results = await Promise.all(
      phaseList.map(async (phase) => {
        try {
          const blocks = await canopyGet(`/api/phases/${phase.id}/blocks`, req);
          return (Array.isArray(blocks) ? blocks : []).map((block) => ({
            ...block,
            phaseId: phase.id,
            phaseName: phase.name,
          }));
        } catch {
          return [];
        }
      }),
    );
    res.json(results.flat());
  } catch (error) {
    const status = Number(error?.status) || 502;
    res.status(status).json({
      success: false,
      error: error?.message || "CanopyNet request failed",
      source: "canopynet",
    });
  }
}

async function getCatalog(_req, res) {
  const authStatus = await getAuthStatus();
  res.json({
    success: true,
    baseUrl: CANOPY_BASE_URL,
    proxyPrefix: "/api/canopynet",
    swaggerHint: `${CANOPY_BASE_URL}/swagger`,
    auth: authStatus,
    groups: CANOPYNET_ENDPOINT_GROUPS,
    usage: {
      description:
        "Call Farm Supervisor API paths under /api/canopynet/*; server injects CanopyNet JWT when CANOPYNET_EMAIL/PASSWORD are set.",
      example: "GET /api/canopynet/workers",
    },
  });
}

module.exports = {
  getCatalog,
  getAllBlocks,
  proxyToCanopy,
};
