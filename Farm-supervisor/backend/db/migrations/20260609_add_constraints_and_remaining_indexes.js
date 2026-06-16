const pool = require("../config");

async function run() {
  try {
    // FK and filter indexes not covered by 20260608 migration.
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_asset_id ON tasks(asset_id);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_status_end_date
      ON tasks(status, end_date)
      WHERE status <> 'Completed';
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_assigned_status
      ON tasks(assigned_to_id, status);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_task_photos_created_at
      ON task_photos(created_at DESC);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_task_photos_created_ai_review
      ON task_photos(created_at DESC)
      WHERE ai_verified = false OR ai_confidence IS NULL OR ai_confidence < 60;
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_assets_name ON assets(name);
    `);

    // Safe CHECK constraints (skip if already present).
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'users_status_check'
        ) THEN
          ALTER TABLE users
          ADD CONSTRAINT users_status_check
          CHECK (status IN ('Active', 'Inactive', 'Suspended'));
        END IF;
      END $$;
    `);

    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'workers_availability_check'
        ) THEN
          ALTER TABLE workers
          ADD CONSTRAINT workers_availability_check
          CHECK (availability IN ('Available', 'Busy', 'Unavailable', 'On Leave'));
        END IF;
      END $$;
    `);

    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'tasks_date_range_check'
        ) THEN
          ALTER TABLE tasks
          ADD CONSTRAINT tasks_date_range_check
          CHECK (end_date >= start_date);
        END IF;
      END $$;
    `);

    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'task_photos_processing_status_check'
        ) THEN
          ALTER TABLE task_photos
          ADD CONSTRAINT task_photos_processing_status_check
          CHECK (processing_status IN ('queued', 'uploaded', 'processing', 'completed', 'failed'));
        END IF;
      END $$;
    `);

    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'assets_status_check'
        ) THEN
          ALTER TABLE assets
          ADD CONSTRAINT assets_status_check
          CHECK (status IN ('Available', 'In Service', 'Maintenance', 'Retired', 'Unavailable'));
        END IF;
      END $$;
    `);

    // eslint-disable-next-line no-console
    console.log("Constraints and remaining indexes migration complete.");
  } finally {
    await pool.end();
  }
}

run().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("Constraints/indexes migration failed:", error);
  process.exit(1);
});
