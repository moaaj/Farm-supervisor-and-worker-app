const http = require("http");
const pool = require("./db/config");

const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://localhost:${PORT}`);

  if (url.pathname === "/health") {
    const checkDb = url.searchParams.get("db") === "1";
    let dbOk = null;
    if (checkDb) {
      try {
        await pool.query("SELECT 1");
        dbOk = true;
      } catch {
        dbOk = false;
      }
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        service: "worker-backend",
        database: "farm_supervisor",
        dbOk,
      }),
    );
    return;
  }

  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      message: "Worker backend is running",
      note: "Production Worker app uses Farm-supervisor/backend API; this service is for DB utilities only.",
    }),
  );
});

server.listen(PORT, () => {
  console.log(`Worker backend listening on http://localhost:${PORT}`);
});
