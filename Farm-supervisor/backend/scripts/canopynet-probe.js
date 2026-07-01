/**
 * Probe all CanopyNet proxy routes. Requires backend running on :3001.
 * Set CANOPYNET_EMAIL + CANOPYNET_PASSWORD in backend/.env for protected routes.
 */
require("dotenv").config();

const BASE = process.env.API_BASE || "http://127.0.0.1:3001/api/canopynet";
const today = new Date().toISOString().slice(0, 10);

const ENDPOINTS = [
  ["GET", ""],
  ["GET", "/weather"],
  ["GET", "/weather/logs"],
  ["GET", "/gps"],
  ["GET", "/voltage"],
  ["GET", "/analytics/dashboard"],
  ["GET", "/devices"],
  ["GET", "/blocks"],
  ["GET", "/workers"],
  ["GET", "/assets"],
  ["GET", "/tasks"],
  ["GET", "/phases"],
  ["GET", "/mesh/nodes"],
  ["GET", `/attendance/daily?date=${today}`],
  ["GET", "/ugv"],
  ["GET", "/lora/data"],
  ["POST", "/auth/login"],
];

async function probe([method, path]) {
  const url = `${BASE}${path}`;
  const opts = {
    method,
    headers: { "Content-Type": "application/json", "X-CanopyNet-Auth": "1" },
  };
  if (method === "POST" && path.includes("login")) {
    opts.body = JSON.stringify({
      email: process.env.CANOPYNET_EMAIL || process.env.CANOPYNET_USERNAME || "",
      password: process.env.CANOPYNET_PASSWORD || "",
    });
  }
  try {
    const res = await fetch(url, opts);
    return { path: path || "/", status: res.status, ok: res.ok };
  } catch (e) {
    return { path: path || "/", status: 0, ok: false, error: e.message };
  }
}

async function main() {
  console.log("CanopyNet probe →", BASE);
  const catalog = await fetch(BASE).then((r) => r.json()).catch(() => ({}));
  console.log("Auth status:", catalog.auth || "unknown");
  console.log("---");
  const results = await Promise.all(ENDPOINTS.map(probe));
  for (const r of results) {
    const icon = r.ok ? "OK" : r.status === 401 ? "AUTH" : "FAIL";
    console.log(`${icon.padEnd(5)} ${r.status} ${r.path}`);
  }
  const ok = results.filter((r) => r.ok).length;
  console.log(`---\n${ok}/${results.length} returned 2xx`);
  process.exit(ok === results.length ? 0 : 1);
}

main();
