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
  env: { ...process.env, BROWSER: process.env.BROWSER || "chrome" },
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
