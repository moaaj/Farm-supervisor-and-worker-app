const { spawn } = require("child_process");

const expoArgs = process.argv.slice(2);
let backend = null;

async function healthCheck(url, timeoutMs = 1200) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function ensureBackend() {
  const isRunning = await healthCheck("http://localhost:3001/api/health");
  if (isRunning) {
    console.log("[Farm-supervisor] Reusing existing backend on :3001");
    return;
  }
  backend = spawn("node", ["scripts/run-backend.js"], {
    stdio: "inherit",
    shell: true,
  });
  backend.on("error", (error) => {
    console.error("Failed to start backend server:", error);
    expo.kill("SIGTERM");
    process.exit(1);
  });
}

const expo = spawn("npx", ["expo", "start", "--port", "8082", ...expoArgs], {
  stdio: "inherit",
  shell: true,
  env: {
    ...process.env,
    BROWSER: process.env.BROWSER || "chrome",
    EXPO_NO_DOCTOR: process.env.EXPO_NO_DOCTOR || "1",
    // Skip the online dependency/version check that writes to
    // ~/.expo/versions-cache and fails with EPERM on Windows/OneDrive.
    // NOTE: do NOT set EXPO_OFFLINE here — offline mode makes Expo advertise
    // the dev host as "localhost", which breaks LAN access from a phone.
    EXPO_NO_DEPENDENCY_VALIDATION: "1",
  },
});

function stopBackend() {
  if (backend && !backend.killed) {
    backend.kill("SIGTERM");
  }
}

expo.on("exit", (code) => {
  stopBackend();
  process.exit(code ?? 0);
});

expo.on("error", (error) => {
  console.error("Failed to start Expo:", error);
  stopBackend();
  process.exit(1);
});

["SIGINT", "SIGTERM"].forEach((signal) => {
  process.on(signal, () => {
    expo.kill("SIGTERM");
    stopBackend();
    process.exit(0);
  });
});

ensureBackend().catch((error) => {
  console.error("Failed to check backend status:", error);
  process.exit(1);
});
