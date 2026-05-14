/**
 * Minimal Worker API + Socket.IO for local stubbing only.
 * Default port 3010 — Farm-supervisor owns 3001; do not bind the stub there.
 * For real API + DB, run Farm-supervisor/backend (port 3001) and point the Worker app at it.
 */
const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
require("dotenv").config();

const app = express();
const PORT = Number(process.env.PORT) || 3010;
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: "*" },
  path: "/socket.io",
});

io.on("connection", (socket) => {
  socket.on("join-worker", (workerId) => {
    if (workerId != null) socket.join(`worker-${workerId}`);
  });
  socket.on("joinSupervisor", () => {
    socket.join("supervisor");
  });
});

app.set("io", io);

app.use(cors());
app.use(express.json({ limit: "10mb" }));

const DEMO_USERS = [
  { username: "testuser", password: "password123", name: "Test Worker" },
  {
    username: "rahim@plantation.com",
    password: "password123",
    name: "Rahim",
  },
];

function findDemo(username, password) {
  const u = String(username || "").trim().toLowerCase();
  return DEMO_USERS.find(
    (d) => d.username.toLowerCase() === u && d.password === password,
  );
}

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body || {};
  const demo = findDemo(username, password);
  if (!demo) {
    return res.status(401).json({ message: "Invalid credentials" });
  }
  return res.json({
    token: `stub-token-${demo.username.replace(/[^a-z0-9]/gi, "-")}`,
    user: {
      id: "demo-worker-1",
      name: demo.name,
      email: username.includes("@") ? username : "test@example.com",
      employee_id: "DEMO-001",
      phone: "",
    },
  });
});

app.post("/api/workers/login", (req, res) => {
  const { username, password } = req.body || {};
  const demo = findDemo(username, password);
  if (!demo) {
    return res.status(401).json({ message: "Invalid credentials" });
  }
  return res.json({
    workerId: "demo-worker-1",
    worker: {
      id: "demo-worker-1",
      name: demo.name,
      email: username.includes("@") ? username : "test@example.com",
      employee_id: "DEMO-001",
      phone: "",
    },
  });
});

app.post("/api/workers", (req, res) => {
  res.status(201).json({
    success: true,
    message: "Worker registered (stub — no persistence)",
  });
});

app.get("/api/tasks", (req, res) => {
  res.json({ success: true, data: [] });
});

app.get("/api/tasks/:id", (req, res) => {
  res.status(404).json({ success: false, message: "Task not found (stub)" });
});

app.patch("/api/tasks/:id/status", (req, res) => {
  res.json({
    success: true,
    data: { id: req.params.id, ...(req.body || {}) },
  });
});

server.listen(PORT, () => {
  console.log(`Worker dev API + Socket.IO: http://localhost:${PORT}`);
  console.log(`  REST: http://localhost:${PORT}/api/health`);
  console.log(`  Socket.IO path: /socket.io`);
});
