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

function buildCanopyPath(req) {
  let suffix = req.path === "/" ? "" : req.path;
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

async function proxyToCanopy(req, res) {
  const method = req.method.toUpperCase();
  const canopyPath = buildCanopyPath(req);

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
  proxyToCanopy,
};
