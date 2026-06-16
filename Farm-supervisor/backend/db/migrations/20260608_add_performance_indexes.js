const pool = require("../config");

async function run() {
  try {
    // Composite indexes for common task list filters and sorts.
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_status_created_at
      ON tasks(status, created_at DESC);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_supervisor_created
      ON tasks(created_by_supervisor_id, created_at DESC);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_task_type
      ON tasks(task_type);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_assigned_task_type
      ON tasks(assigned_to_id, task_type);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_tasks_created_at_range
      ON tasks(created_at);
    `);

    // Worker recommendation and photo lookups.
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_task_photos_task_id
      ON task_photos(task_id);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_task_photos_worker_id
      ON task_photos(worker_id);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_workers_expertise_gin
      ON workers USING GIN(expertise);
    `);

    // User filters.
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_users_status
      ON users(status);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_users_role_status
      ON users(role, status);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_users_email_lower
      ON users(lower(email));
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_users_username_lower
      ON users(lower(username));
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_task_status_history_changed_by
      ON task_status_history(changed_by_user_id);
    `);

    // eslint-disable-next-line no-console
    console.log("Performance indexes migration complete.");
  } finally {
    await pool.end();
  }
}

run().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("Performance indexes migration failed:", error);
  process.exit(1);
});
