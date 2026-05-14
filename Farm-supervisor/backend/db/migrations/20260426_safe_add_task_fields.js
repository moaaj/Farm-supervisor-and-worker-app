const pool = require("../config");

async function run() {
  try {
    // 1) Expand schema only. Never drop/rename in same deployment.
    await pool.query(`
      ALTER TABLE tasks
      ADD COLUMN IF NOT EXISTS metadata_json JSONB DEFAULT '{}'::jsonb;
    `);

    await pool.query(`
      ALTER TABLE tasks
      ADD COLUMN IF NOT EXISTS client_version VARCHAR(30);
    `);

    // 2) Backfill safely for old rows to support mixed readers.
    await pool.query(`
      UPDATE tasks
      SET metadata_json = '{}'::jsonb
      WHERE metadata_json IS NULL;
    `);

    // 3) Add index only after column exists.
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_client_version ON tasks(client_version);
    `);

    // 4) Keep old columns and old response shape unchanged.
    // App code can gradually start writing/reading new fields.
    // Removal of old fields should happen in a later major version only.
    // (No destructive migration in this file.)
    // eslint-disable-next-line no-console
    console.log("Safe migration complete: added metadata_json and client_version.");
  } finally {
    await pool.end();
  }
}

run().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("Safe migration failed:", error);
  process.exit(1);
});
