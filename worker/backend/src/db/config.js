const { Pool } = require("pg");
require("dotenv").config();

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 5432,
  database: process.env.DB_NAME || "farm_supervisor",
  user: process.env.DB_USER || "postgres",
  password: process.env.DB_PASSWORD || "postgres",
});

pool.on("connect", () => {
  console.log("📦 Connected to Worker PostgreSQL database");
});

pool.on("error", (err) => {
  console.error("❌ Worker PostgreSQL connection error:", err);
});

module.exports = pool;
