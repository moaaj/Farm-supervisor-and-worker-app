require("dotenv").config();
const pool = require("../db/config");
const { hashPassword } = require("../utils/auth");

async function run() {
  const username = "supervisor";
  const password = "password123";

  const userResult = await pool.query(
    `SELECT id, role, full_name, email, username, password_hash, status
     FROM users
     WHERE username = $1 OR email = $1`,
    [username],
  );

  console.log("User rows:", JSON.stringify(userResult.rows, null, 2));
  if (userResult.rows.length > 0) {
    const user = userResult.rows[0];
    console.log("Expected hash:", hashPassword(password));
    console.log("Stored hash:  ", user.password_hash);
    console.log("Password match:", user.password_hash === hashPassword(password));
  }

  await pool.end();
}

run().catch(async (err) => {
  console.error(err);
  try {
    await pool.end();
  } catch (_) {}
  process.exit(1);
});
