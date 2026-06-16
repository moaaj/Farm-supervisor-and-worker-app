const pool = require("../src/db/config");

async function run() {
  try {
    await pool.verifyConnection();
    // eslint-disable-next-line no-console
    console.log("Worker backend DB connection OK (shared farm_supervisor database).");
  } finally {
    await pool.end();
  }
}

run().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("Worker backend DB verification failed:", error);
  process.exit(1);
});
