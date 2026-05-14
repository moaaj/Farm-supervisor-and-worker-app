require("dotenv").config();
const pool = require("../db/config");
const { hashPassword } = require("../utils/auth");

async function run() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const upsert = await client.query(
      `INSERT INTO users (role, full_name, email, username, password_hash, employee_code, status)
       VALUES ('supervisor', 'Default Supervisor', 'supervisor@farm.local', 'supervisor', $1, 'SUP-001', 'Active')
       ON CONFLICT (username) DO UPDATE SET
         role = 'supervisor',
         full_name = 'Default Supervisor',
         email = 'supervisor@farm.local',
         password_hash = EXCLUDED.password_hash,
         status = 'Active'
       RETURNING id`,
      [hashPassword("password123")],
    );

    const supervisorId = upsert.rows[0].id;

    await client.query(
      "INSERT INTO supervisors (id) VALUES ($1) ON CONFLICT (id) DO NOTHING",
      [supervisorId],
    );

    await client.query(
      `UPDATE tasks
       SET assigned_to_id = NULL, assigned_to_name = NULL
       WHERE assigned_to_id IS NOT NULL AND assigned_to_id <> $1`,
      [supervisorId],
    );

    await client.query(
      `UPDATE tasks
       SET created_by_supervisor_id = $1
       WHERE created_by_supervisor_id IS NULL OR created_by_supervisor_id <> $1`,
      [supervisorId],
    );

    await client.query("DELETE FROM workers WHERE id <> $1", [supervisorId]);
    await client.query("DELETE FROM supervisors WHERE id <> $1", [supervisorId]);
    await client.query("DELETE FROM users WHERE id <> $1", [supervisorId]);

    await client.query("COMMIT");

    const remaining = await client.query(
      "SELECT id, username, role, status FROM users ORDER BY id",
    );
    console.log("Remaining users:", JSON.stringify(remaining.rows, null, 2));
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((error) => {
  console.error("Cleanup failed:", error);
  process.exit(1);
});
