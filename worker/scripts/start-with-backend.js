const { spawn } = require("child_process");
const path = require("path");

const expoArgs = process.argv.slice(2);
const backendEntry = path.resolve(
  __dirname,
  "../../Farm-supervisor/scripts/run-backend.js",
);

const backend = spawn("node", [backendEntry], {
  stdio: "inherit",
  shell: true,
});

const expo = spawn("npx", ["expo", "start", ...expoArgs], {
  stdio: "inherit",
  shell: true,
  env: {
    ...process.env,
    BROWSER: process.env.BROWSER || "chrome",
    // Skip the online dependency/version check that writes to
    // ~/.expo/versions-cache and fails with EPERM on Windows/OneDrive.
    // NOTE: do NOT set EXPO_OFFLINE here — offline mode makes Expo advertise
    // the dev host as "localhost", which breaks LAN access from a phone.
    EXPO_NO_DEPENDENCY_VALIDATION: "1",
    EXPO_NO_DOCTOR: "1",
  },
});

function stopBackend() {
  if (!backend.killed) {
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

backend.on("error", (error) => {
  console.error("Failed to start backend server:", error);
  expo.kill("SIGTERM");
  process.exit(1);
});

["SIGINT", "SIGTERM"].forEach((signal) => {
  process.on(signal, () => {
    expo.kill("SIGTERM");
    stopBackend();
    process.exit(0);
  });
});
