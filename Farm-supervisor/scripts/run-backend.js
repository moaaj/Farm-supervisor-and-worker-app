/**
 * Starts the Farm-supervisor API from ./backend (port 3001 by default).
 * Ensures backend dependencies exist (installs on first run / missing node_modules).
 */

const fs = require("fs");
const path = require("path");
const { spawnSync, spawn } = require("child_process");

const backendDir = path.join(__dirname, "..", "backend");
const backendModules = path.join(backendDir, "node_modules");

function ensureBackendDeps() {
  if (fs.existsSync(backendModules)) return;
  console.log(
    "[Farm-supervisor] Backend dependencies missing — running npm install in ./backend …\n",
  );
  const result = spawnSync("npm", ["install", "--no-audit", "--no-fund"], {
    cwd: backendDir,
    stdio: "inherit",
    shell: true,
  });
  if (result.status !== 0 && result.status !== null) {
    process.exit(result.status);
  }
}

ensureBackendDeps();

function hasInitializedSchema() {
  const checkScript = `
    const pool = require('./db/config');
    (async () => {
      try {
        await pool.query("SELECT 1 FROM users LIMIT 1");
        await pool.query("SELECT 1 FROM tasks LIMIT 1");
        await pool.end();
        process.exit(0);
      } catch (error) {
        try { await pool.end(); } catch (_) {}
        process.exit(1);
      }
    })();
  `;

  const check = spawnSync("node", ["-e", checkScript], {
    cwd: backendDir,
    stdio: "ignore",
    shell: true,
  });
  return check.status === 0;
}

function bootstrapDatabase() {
  if (process.env.FORCE_DB_BOOTSTRAP === "1") {
    console.log("[Farm-supervisor] FORCE_DB_BOOTSTRAP=1 → running full db/init.js …\n");
  } else if (hasInitializedSchema()) {
    console.log("[Farm-supervisor] DB schema already initialized — skipping db/init.js for faster startup.\n");
    return;
  }

  console.log("[Farm-supervisor] Running DB bootstrap (db/init.js) …\n");
  const result = spawnSync("node", ["db/init.js"], {
    cwd: backendDir,
    stdio: "inherit",
    shell: true,
  });
  if (result.status !== 0 && result.status !== null) {
    process.exit(result.status);
  }
}

bootstrapDatabase();

console.log(
  "[Farm-supervisor] API → http://localhost:3001/api (health: /api/health)\n",
);

const child = spawn("node", ["server.js"], {
  cwd: backendDir,
  stdio: "inherit",
  shell: true,
});

child.on("error", (err) => {
  console.error("Backend failed to start:", err.message);
  process.exit(1);
});

child.on("exit", (code) => {
  process.exit(code !== null ? code : 0);
});
