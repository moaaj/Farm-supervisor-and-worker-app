/**
 * E2E API smoke tests for Farm Supervisor backend.
 * Run: node scripts/e2e-smoke-test.js
 */
const BASE = process.env.API_BASE || "http://localhost:3001/api";

const results = [];

function record(name, ok, notes = "") {
  results.push({ name, status: ok ? "PASS" : "FAIL", notes });
  const icon = ok ? "✓" : "✗";
  console.log(`${icon} ${name}${notes ? ` — ${notes}` : ""}`);
}

async function req(method, path, { body, token, expectStatus } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (expectStatus !== undefined && res.status !== expectStatus) {
    throw new Error(`Expected ${expectStatus}, got ${res.status}: ${text.slice(0, 200)}`);
  }
  return { res, data };
}

// 1x1 red PNG as base64 data URI
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function main() {
  let supervisorToken = null;
  let workerToken = null;
  let workerId = null;
  let taskId = null;

  // Health
  try {
    const { res, data } = await req("GET", "/health");
    record("GET /api/health", res.ok && data?.status === "ok", `status=${res.status}`);
  } catch (e) {
    record("GET /api/health", false, e.message);
  }

  try {
    const { res, data } = await req("GET", "/ready");
    record("GET /api/ready", res.ok && data?.status === "ready", `status=${res.status}, db=${data?.db}`);
  } catch (e) {
    record("GET /api/ready", false, e.message);
  }

  // Supervisor login
  try {
    const { res, data } = await req("POST", "/auth/login", {
      body: { username: "supervisor", password: "password123", role: "supervisor" },
      expectStatus: 200,
    });
    supervisorToken = data?.token || data?.data?.token;
    const ok = res.ok && data?.success && supervisorToken;
    record("POST /api/auth/login (supervisor)", ok, ok ? `userId=${data.user?.id || data.data?.user?.id}` : JSON.stringify(data).slice(0, 120));
  } catch (e) {
    record("POST /api/auth/login (supervisor)", false, e.message);
  }

  // Worker login
  try {
    const { res, data } = await req("POST", "/auth/login", {
      body: { username: "rahim", password: "password123", role: "worker" },
      expectStatus: 200,
    });
    workerToken = data?.token || data?.data?.token;
    workerId = data?.user?.id || data?.data?.user?.id;
    const ok = res.ok && data?.success && workerToken && workerId;
    record("POST /api/auth/login (worker)", ok, ok ? `workerId=${workerId}` : JSON.stringify(data).slice(0, 120));
  } catch (e) {
    record("POST /api/auth/login (worker)", false, e.message);
  }

  // GET tasks with workerId filter
  try {
    const { res, data } = await req("GET", `/tasks?workerId=${workerId}`);
    const ok = res.ok && data?.success && Array.isArray(data.data);
    record("GET /api/tasks?workerId", ok, ok ? `count=${data.data.length}` : JSON.stringify(data).slice(0, 120));
  } catch (e) {
    record("GET /api/tasks?workerId", false, e.message);
  }

  // POST create task (supervisor JWT optional per route — send anyway)
  try {
    const today = new Date().toISOString().slice(0, 10);
    const end = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const { res, data } = await req("POST", "/tasks", {
      token: supervisorToken,
      body: {
        title: `E2E Test Task ${Date.now()}`,
        description: "Automated smoke test",
        taskType: "Harvesting",
        startDate: today,
        endDate: end,
        assignedToId: workerId,
        priority: "Medium",
        clientRequestId: `e2e-${Date.now()}`,
      },
    });
    taskId = data?.data?.id;
    const ok = res.ok && (res.status === 200 || res.status === 201) && data?.success && taskId;
    record("POST /api/tasks (create)", ok, ok ? `taskId=${taskId}` : JSON.stringify(data).slice(0, 120));
  } catch (e) {
    record("POST /api/tasks (create)", false, e.message);
  }

  // PATCH status Pending -> In Progress (worker)
  try {
    const { res, data } = await req("PATCH", `/tasks/${taskId}/status`, {
      body: { status: "In Progress", workerId },
      expectStatus: 200,
    });
    const ok = res.ok && data?.success;
    record("PATCH /api/tasks/:id/status (In Progress)", ok, ok ? `status=${data.data?.status}` : JSON.stringify(data).slice(0, 120));
  } catch (e) {
    record("PATCH /api/tasks/:id/status (In Progress)", false, e.message);
  }

  // POST photo
  try {
    const { res, data } = await req("POST", `/tasks/${taskId}/photos`, {
      body: {
        imageUri: TINY_PNG,
        caption: "E2E test photo",
        workerId,
        workerName: "Rahim",
      },
    });
    const ok =
      res.ok &&
      (res.status === 200 || res.status === 201) &&
      data?.success &&
      (data.data?.id || data.photo?.id);
    record("POST /api/tasks/:id/photos", ok, ok ? `photoId=${data.data?.id || data.photo?.id}` : JSON.stringify(data).slice(0, 120));
  } catch (e) {
    record("POST /api/tasks/:id/photos", false, e.message);
  }

  // PATCH status In Progress -> Completed
  try {
    const { res, data } = await req("PATCH", `/tasks/${taskId}/status`, {
      body: { status: "Completed", workerId },
      expectStatus: 200,
    });
    const ok = res.ok && data?.success && data.data?.status === "Completed";
    record("PATCH /api/tasks/:id/status (Completed)", ok, ok ? "progress=100" : JSON.stringify(data).slice(0, 120));
  } catch (e) {
    record("PATCH /api/tasks/:id/status (Completed)", false, e.message);
  }

  // GET users?role=worker
  try {
    const { res, data } = await req("GET", "/users?role=worker", { token: supervisorToken });
    const ok = res.ok && data?.success && Array.isArray(data.data) && data.data.length > 0;
    record("GET /api/users?role=worker", ok, ok ? `count=${data.data.length}` : JSON.stringify(data).slice(0, 120));
  } catch (e) {
    record("GET /api/users?role=worker", false, e.message);
  }

  // DELETE task (supervisor JWT required)
  try {
    const { res, data } = await req("DELETE", `/tasks/${taskId}`, {
      token: supervisorToken,
      expectStatus: 200,
    });
    const ok = res.ok && data?.success;
    record("DELETE /api/tasks/:id (supervisor JWT)", ok, ok ? "deleted" : JSON.stringify(data).slice(0, 120));
  } catch (e) {
    record("DELETE /api/tasks/:id (supervisor JWT)", false, e.message);
  }

  // DELETE without JWT should fail
  try {
    const today = new Date().toISOString().slice(0, 10);
    const end = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const create = await req("POST", "/tasks", {
      body: {
        title: `E2E Delete Auth Test ${Date.now()}`,
        taskType: "Weeding",
        startDate: today,
        endDate: end,
        assignedToId: workerId,
      },
    });
    const tempId = create.data?.data?.id;
    const { res } = await req("DELETE", `/tasks/${tempId}`);
    record("DELETE /api/tasks/:id (no JWT → 401)", res.status === 401, `status=${res.status}`);
    if (tempId && supervisorToken) {
      await req("DELETE", `/tasks/${tempId}`, { token: supervisorToken });
    }
  } catch (e) {
    record("DELETE /api/tasks/:id (no JWT → 401)", false, e.message);
  }

  console.log("\n--- SUMMARY ---");
  const passed = results.filter((r) => r.status === "PASS").length;
  const failed = results.filter((r) => r.status === "FAIL").length;
  console.log(`Passed: ${passed}, Failed: ${failed}, Total: ${results.length}`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("Fatal:", e);
  process.exit(1);
});
