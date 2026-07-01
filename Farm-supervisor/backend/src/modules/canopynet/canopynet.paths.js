/**
 * CanopyNet API path catalog (https://testcanopynet.bijokdev.com).
 * Endpoints marked NOT USED in CanopyNet docs are omitted.
 */
const CANOPYNET_PATHS = {
  auth: {
    register: "/api/auth/register",
    login: "/api/auth/login",
    workerLogin: "/api/auth/worker/login",
  },
  assets: {
    list: "/api/assets",
    unassigned: "/api/assets/unassigned",
    assignGps: (id) => `/api/assets/${id}/assign_gps`,
    history: (id) => `/api/assets/${id}/history`,
  },
  gps: {
    list: "/api/gps",
    unassigned: "/api/gps/unassigned",
  },
  workers: {
    list: "/api/workers",
    byId: (id) => `/api/workers/${id}`,
  },
  attendance: {
    clockIn: "/api/attendance/clock-in",
    clockOut: "/api/attendance/clock-out",
    daily: "/api/attendance/daily",
    byWorker: (workerId) => `/api/attendance/${workerId}`,
  },
  tasks: {
    list: "/api/tasks",
    workDivisions: "/api/work-divisions",
    blockWorkers: "/api/block-workers",
    taskAssignedWorkers: "/api/task-assigned-workers",
    taskAssignedAssets: "/api/task-assigned-assets",
  },
  location: {
    phases: "/api/phases",
    blocks: "/api/blocks",
    trees: "/api/trees",
    logs: "/api/logs",
  },
  ugv: {
    operations: "/api/ugv-operations",
    list: "/api/ugv",
    paths: "/api/ugvpaths",
    pathsByDate: (ugvId) => `/api/ugvpaths/${ugvId}/dates`,
    pathDetail: (ugvId, date) => `/api/ugvpaths/${ugvId}/${date}`,
  },
  iot: {
    analyticsDashboard: "/api/analytics/dashboard",
    meshNodes: "/api/mesh/nodes",
    meshNodeById: (id) => `/api/mesh/nodes/${id}`,
    voltage: "/api/voltage",
    voltageByPole: (poleId) => `/api/voltage/${poleId}`,
    voltageStatusLogs: "/api/voltage/status-logs",
    loraData: "/api/lora/data",
    loraClick: "/api/lora/click",
    devices: "/api/devices",
  },
  weather: {
    current: "/api/weather",
    logs: "/api/weather/logs",
  },
};

/** Flat list for discovery / Swagger alignment */
const CANOPYNET_ENDPOINT_GROUPS = [
  {
    group: "Authentication",
    endpoints: [
      { method: "POST", path: "/api/auth/register", proxy: "/api/canopynet/auth/register" },
      { method: "POST", path: "/api/auth/login", proxy: "/api/canopynet/auth/login" },
      { method: "POST", path: "/api/auth/worker/login", proxy: "/api/canopynet/auth/worker/login" },
    ],
  },
  {
    group: "Assets & GPS",
    endpoints: [
      { method: "GET", path: "/api/assets", proxy: "/api/canopynet/assets" },
      { method: "GET", path: "/api/assets/unassigned", proxy: "/api/canopynet/assets/unassigned" },
      { method: "POST", path: "/api/assets/{id}/assign_gps", proxy: "/api/canopynet/assets/:id/assign_gps" },
      { method: "GET", path: "/api/assets/{id}/history", proxy: "/api/canopynet/assets/:id/history" },
      { method: "GET", path: "/api/gps", proxy: "/api/canopynet/gps" },
      { method: "GET", path: "/api/gps/unassigned", proxy: "/api/canopynet/gps/unassigned" },
    ],
  },
  {
    group: "Workers & Attendance",
    endpoints: [
      { method: "GET", path: "/api/workers", proxy: "/api/canopynet/workers" },
      { method: "GET", path: "/api/workers/{id}", proxy: "/api/canopynet/workers/:id" },
      { method: "POST", path: "/api/attendance/clock-in", proxy: "/api/canopynet/attendance/clock-in" },
      { method: "POST", path: "/api/attendance/clock-out", proxy: "/api/canopynet/attendance/clock-out" },
      { method: "GET", path: "/api/attendance/daily", proxy: "/api/canopynet/attendance/daily" },
      { method: "GET", path: "/api/attendance/{workerId}", proxy: "/api/canopynet/attendance/:workerId" },
    ],
  },
  {
    group: "Tasks & Activities",
    endpoints: [
      { method: "GET", path: "/api/tasks", proxy: "/api/canopynet/tasks" },
      { method: "GET", path: "/api/work-divisions", proxy: "/api/canopynet/work-divisions" },
      { method: "GET", path: "/api/block-workers", proxy: "/api/canopynet/block-workers" },
      { method: "GET", path: "/api/task-assigned-workers", proxy: "/api/canopynet/task-assigned-workers" },
      { method: "GET", path: "/api/task-assigned-assets", proxy: "/api/canopynet/task-assigned-assets" },
    ],
  },
  {
    group: "Location Hierarchy",
    endpoints: [
      { method: "GET", path: "/api/phases", proxy: "/api/canopynet/phases" },
      { method: "GET", path: "/api/blocks", proxy: "/api/canopynet/blocks" },
      { method: "GET", path: "/api/trees", proxy: "/api/canopynet/trees" },
      { method: "GET", path: "/api/logs", proxy: "/api/canopynet/logs" },
    ],
  },
  {
    group: "UGV & Robotics",
    endpoints: [
      { method: "GET", path: "/api/ugv-operations", proxy: "/api/canopynet/ugv-operations" },
      { method: "GET", path: "/api/ugv", proxy: "/api/canopynet/ugv" },
      { method: "GET", path: "/api/ugvpaths", proxy: "/api/canopynet/ugvpaths" },
      { method: "GET", path: "/api/ugvpaths/{ugvId}/dates", proxy: "/api/canopynet/ugvpaths/:ugvId/dates" },
      { method: "GET", path: "/api/ugvpaths/{ugvId}/{date}", proxy: "/api/canopynet/ugvpaths/:ugvId/:date" },
    ],
  },
  {
    group: "IoT & Monitoring",
    endpoints: [
      { method: "GET", path: "/api/analytics/dashboard", proxy: "/api/canopynet/analytics/dashboard" },
      { method: "GET", path: "/api/mesh/nodes", proxy: "/api/canopynet/mesh/nodes" },
      { method: "GET", path: "/api/mesh/nodes/{id}", proxy: "/api/canopynet/mesh/nodes/:id" },
      { method: "GET", path: "/api/voltage", proxy: "/api/canopynet/voltage" },
      { method: "GET", path: "/api/voltage/{poleId}", proxy: "/api/canopynet/voltage/:poleId" },
      { method: "GET", path: "/api/voltage/status-logs", proxy: "/api/canopynet/voltage/status-logs" },
      { method: "GET", path: "/api/lora/data", proxy: "/api/canopynet/lora/data" },
      { method: "POST", path: "/api/lora/click", proxy: "/api/canopynet/lora/click" },
      { method: "GET", path: "/api/devices", proxy: "/api/canopynet/devices" },
    ],
  },
  {
    group: "Weather Station",
    endpoints: [
      { method: "GET", path: "/api/weather", proxy: "/api/canopynet/weather" },
      { method: "GET", path: "/api/weather/logs", proxy: "/api/canopynet/weather/logs" },
    ],
  },
];

/**
 * CanopyNet routes that live at the root (no /api prefix on upstream).
 * Verified against https://testcanopynet.bijokdev.com
 */
const PATHS_WITHOUT_API_PREFIX = [
  "devices",
  "blocks",
  "trees",
  "logs",
  "ugv",
  "ugvpaths",
  "ugv-operations",
  "lora/data",
  "lora/click",
];

/** Proxy path suffix → upstream CanopyNet path suffix (before /api prefix logic). */
const CANOPY_PATH_ALIASES = {
  "/login": "/auth/login",
  "/register": "/auth/register",
  "/worker/login": "/auth/worker/login",
  "/auth/login": "/auth/login",
  "/auth/register": "/auth/register",
  "/auth/worker/login": "/auth/worker/login",
};

function usesApiPrefix(relativePath) {
  const bare = String(relativePath || "")
    .replace(/^\//, "")
    .split("?")[0];
  if (!bare) return true;
  return !PATHS_WITHOUT_API_PREFIX.some(
    (prefix) => bare === prefix || bare.startsWith(`${prefix}/`),
  );
}

module.exports = {
  CANOPYNET_PATHS,
  CANOPYNET_ENDPOINT_GROUPS,
  PATHS_WITHOUT_API_PREFIX,
  CANOPY_PATH_ALIASES,
  usesApiPrefix,
};
