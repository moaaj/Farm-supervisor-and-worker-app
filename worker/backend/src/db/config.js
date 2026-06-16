const { Pool } = require("pg");
require("dotenv").config();

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);
const isProduction = process.env.NODE_ENV === "production";

const poolDefaults = {
  max: Number(process.env.DB_POOL_MAX || 20),
  idleTimeoutMillis: Number(process.env.DB_POOL_IDLE_MS || 30000),
  connectionTimeoutMillis: Number(process.env.DB_POOL_CONNECT_TIMEOUT_MS || 5000),
  allowExitOnIdle: false,
};

const pool = new Pool(
  hasDatabaseUrl
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DB_SSL === "true" || isProduction ? { rejectUnauthorized: false } : false,
        ...poolDefaults,
      }
    : {
        host: process.env.DB_HOST || "localhost",
        port: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 5432,
        database: process.env.DB_NAME || "farm_supervisor",
        user: process.env.DB_USER || "postgres",
        password: process.env.DB_PASSWORD || "postgres",
        ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : false,
        ...poolDefaults,
      },
);

pool.on("connect", () => {
  console.log("📦 Worker backend connected to PostgreSQL (shared farm_supervisor schema)");
});

pool.on("error", (err) => {
  console.error("❌ Worker PostgreSQL connection error:", err);
});

async function verifyDatabaseConnection(retries = 5) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (error) {
      const isLastAttempt = attempt === retries;
      console.error(`❌ DB connection attempt ${attempt}/${retries} failed:`, error.message);
      if (isLastAttempt) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1200));
    }
  }
}

pool.verifyConnection = verifyDatabaseConnection;

module.exports = pool;
