const express = require("express");
const http = require("http");
const cors = require("cors");
require("dotenv").config();
const { setupSocket } = require("./src/realtime/socket");
const realtimeEmitter = require("./src/realtime/event-emitter");
const { startOutboxDispatcher } = require("./src/modules/tasks/outbox.dispatcher");
const pool = require("./db/config");
const logger = require("./src/infra/logging/logger");
const metrics = require("./src/infra/monitoring/metrics.service");
const { evaluateAlerts } = require("./src/infra/monitoring/alerts.service");
const queueService = require("./src/infra/queue/queue.service");
const jobTracker = require("./src/infra/queue/job-tracker.service");
const cacheService = require("./src/infra/cache/cache.service");
const aiService = require("./src/modules/ai/ai.service");
const { registerPhotoProcessingWorker } = require("./src/modules/tasks/photo-processing.worker");
const featureFlags = require("./src/infra/feature-flags/feature-flags.service");
const { mountVersionedApi, createVersionRouter } = require("./src/api/versioning");
const requestContext = require("./src/middleware/request-context");
const requestLogger = require("./src/middleware/request-logger");
const requestTimeout = require("./src/middleware/request-timeout");
const errorHandler = require("./src/middleware/error-handler");
const { apiRateLimit } = require("./src/middleware/rate-limit");
const { warmCanopyNetAuth } = require("./src/modules/canopynet/canopynetAuth");
const { CANOPY_BASE_URL } = require("./src/modules/canopynet/canopyBaseUrl");

const app = express();
const isProduction = process.env.NODE_ENV === "production";
const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || "0.0.0.0";
const server = http.createServer(app);
let isShuttingDown = false;

const allowedOrigins = (process.env.CORS_ORIGIN || process.env.CORS_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Socket.IO: centralized room and event setup
const io = setupSocket(server);
app.set("io", io);
realtimeEmitter.setSocketIo(io);
startOutboxDispatcher(io);
registerPhotoProcessingWorker();
jobTracker.registerDeadLetterSync();

// Middleware
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (!allowedOrigins.length) {
        if (isProduction) {
          return callback(new Error("CORS origin not configured for production"));
        }
        return callback(null, true);
      }
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("Origin not allowed by CORS"));
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: "10mb" })); // Allow large base64 profile images
// Disable ETag so mobile clients never get 304 responses with empty bodies.
app.disable("etag");
app.use("/api", apiRateLimit);
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  res.set("Pragma", "no-cache");
  next();
});
app.use(requestContext);
app.use(requestTimeout());
app.use(requestLogger);

// Import routes
// NOTE: Per product decision, the app now ONLY calls the real CanopyNet API
// (https://testcanopynet.bijokdev.com) for auth/tasks/workers/areas/phases/
// blocks/attendance. The legacy Postgres-backed routers below are kept in
// the repo (unmounted) for reference but are no longer wired up.
// const tasksRoutes = require("./routes/tasks");
// const authRoutes = require("./routes/auth");
// const { createUsersRouter } = require("./routes/users");
// const workersRoutes = require("./routes/workers");
// const assetsRoutes = require("./routes/assets");
// const areasRoutes = require("./routes/areas");
// const aiChatRoutes = require("./routes/ai-chat");
// const dashboardRoutes = require("./routes/dashboard");
const recommendWorkersRoutes = require("./routes/recommend-workers");
const tasksDomainRoutes = require("./src/modules/tasks/tasks.route");
const aiDomainRoutes = require("./src/modules/ai/ai.route");
const workersDomainRoutes = require("./src/modules/workers/workers.route");
const canopynetRoutes = require("./src/modules/canopynet/canopynet.route");
const canopyAuthRoutes = require("./src/modules/canopy/canopyAuth.route");
const canopyTasksRoutes = require("./src/modules/canopy/canopyTasks.route");
const canopyWorkersRoutes = require("./src/modules/canopy/canopyWorkers.route");
const canopyAreasRoutes = require("./src/modules/canopy/canopyAreas.route");
const canopyAttendanceRoutes = require("./src/modules/canopy/canopyAttendance.route");
const canopyTaskWorkersRoutes = require("./src/modules/canopy/canopyTaskWorkers.route");

function buildApiRouters() {
  // Every version now maps 1:1 onto the approved CanopyNet-backed surface.
  const canopyBackedRoutes = [
    { path: "/tasks", router: canopyTasksRoutes },
    { path: "/auth", router: canopyAuthRoutes },
    { path: "/supervisor", router: canopyAuthRoutes },
    { path: "/workers", router: canopyWorkersRoutes },
    { path: "/areas", router: canopyAreasRoutes },
    { path: "/attendance", router: canopyAttendanceRoutes },
    { path: "/task-workers", router: canopyTaskWorkersRoutes },
    { path: "/recommend-workers", router: recommendWorkersRoutes },
    { path: "/domain/tasks", router: tasksDomainRoutes },
    { path: "/domain/ai", router: aiDomainRoutes },
    { path: "/domain/workers", router: workersDomainRoutes },
    { path: "/canopynet", router: canopynetRoutes },
  ];

  const legacyRouter = createVersionRouter(canopyBackedRoutes);
  const v1Router = createVersionRouter(canopyBackedRoutes);
  const v2Router = createVersionRouter(canopyBackedRoutes);
  return { legacyRouter, v1Router, v2Router };
}

mountVersionedApi(app, buildApiRouters);

app.get("/api", (_req, res) => {
  res.json({
    success: true,
    message: "Farm Supervisor API",
    versions: {
      legacy: "/api",
      v1: "/api/v1",
      v2: "/api/v2",
    },
    endpoints: {
      health: "/api/health",
      ready: "/api/ready",
      metrics: "/api/metrics",
      auth: "/api/auth/login",
      tasks: "/api/tasks",
      workers: "/api/workers",
      areas: "/api/areas",
      attendance: "/api/attendance",
      canopynet: "/api/canopynet (phases/blocks only)",
    },
  });
});

app.get("/api/feature-flags", async (_req, res, next) => {
  try {
    res.json(await featureFlags.getAllFlags());
  } catch (error) {
    next(error);
  }
});

app.post("/api/feature-flags/:name", async (req, res, next) => {
  try {
    const adminToken = process.env.FEATURE_FLAGS_ADMIN_TOKEN;
    if (adminToken) {
      const provided = String(req.get("x-admin-token") || "");
      if (provided !== adminToken) {
        return res.status(403).json({ success: false, error: "Forbidden" });
      }
    } else if (isProduction) {
      return res.status(403).json({
        success: false,
        error: "Feature flag overrides disabled in production without FEATURE_FLAGS_ADMIN_TOKEN",
      });
    }
    const name = req.params.name;
    const enabled = Boolean(req.body?.enabled);
    const all = await featureFlags.setOverride(name, enabled);
    res.json({ success: true, name, enabled, runtimeOverrides: all });
  } catch (error) {
    next(error);
  }
});

// Health check (liveness)
app.get(["/health", "/api/health"], (req, res) => {
  const queueStats = queueService.getQueueStats();
  const snapshot = metrics.getSnapshot();
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    requestId: req.requestId || req.correlationId || null,
    uptimeSec: Math.floor(process.uptime()),
    queue: {
      mode: queueStats.mode,
      pending: queueStats.pending,
      deadLetterSize: queueStats.deadLetterSize,
    },
    cache: cacheService.getCacheHealth(),
    metrics: {
      requestsTotal: snapshot.counters.requestsTotal,
      errorsTotal: snapshot.counters.errorsTotal,
      errorRate: snapshot.rates.errorRate,
      p95Ms: snapshot.latency.p95Ms,
    },
    aiCircuitBreaker: aiService.getAiCircuitState ? aiService.getAiCircuitState() : null,
  });
});

// Readiness check (dependencies)
app.get(["/ready", "/api/ready"], async (_req, res) => {
  if (isShuttingDown) {
    return res.status(503).json({
      status: "not_ready",
      reason: "shutting_down",
      timestamp: new Date().toISOString(),
    });
  }
  // This app can run in a pure CanopyNet-API-proxy mode with no Postgres
  // provisioned at all. In that mode "no DB" is an expected, healthy state
  // rather than a readiness failure, so we report it distinctly instead of
  // attempting (and failing) a query against a database that was never
  // configured.
  if (!pool.isConfigured) {
    return res.json({
      status: "ready",
      db: "not_configured",
      cache: cacheService.getCacheHealth(),
      queue: queueService.getQueueStats(),
      timestamp: new Date().toISOString(),
    });
  }
  try {
    await pool.query("SELECT 1");
    const cache = cacheService.getCacheHealth();
    res.json({
      status: "ready",
      db: "up",
      cache,
      queue: queueService.getQueueStats(),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error("readiness_check_failed", { error: error?.message || "unknown" });
    res.status(503).json({
      status: "not_ready",
      db: "down",
      error: error?.message || "dependency failure",
      timestamp: new Date().toISOString(),
    });
  }
});

app.get("/api/metrics", (_req, res) => {
  const queueStats = queueService.getQueueStats();
  res.json({
    app: metrics.getSnapshot(),
    queue: queueStats,
    alerts: evaluateAlerts(queueStats),
    aiCircuitBreaker: aiService.getAiCircuitState ? aiService.getAiCircuitState() : null,
    timestamp: new Date().toISOString(),
  });
});

// Centralized error handler
app.use(errorHandler);

async function startServer() {
  if (isProduction && (!process.env.JWT_SECRET || process.env.JWT_SECRET === "farm-supervisor-dev-secret")) {
    logger.error("jwt_secret_insecure", {
      message: "Set a strong JWT_SECRET in production",
    });
    process.exit(1);
  }
  // Postgres is optional: the app can run purely as a CanopyNet API proxy
  // (see src/modules/canopy/*.route.js) with no database provisioned at all.
  // Only attempt/require a DB connection when DATABASE_URL is actually set;
  // otherwise boot straight into API-only mode. If a DB URL IS configured
  // but unreachable, warn and continue rather than exit(1) — CanopyNet-backed
  // routes must keep working even if Postgres is temporarily/permanently down.
  if (!pool.isConfigured) {
    logger.warn("db_unavailable_running_in_api_only_mode", {
      message:
        "DATABASE_URL not set; booting without Postgres. Only CanopyNet-backed API routes are supported in this mode.",
    });
  } else {
    try {
      if (typeof pool.verifyConnection === "function") {
        await pool.verifyConnection(Number(process.env.DB_CONNECT_RETRIES || 5));
      } else {
        await pool.query("SELECT 1");
      }
    } catch (error) {
      logger.warn("db_unavailable_running_in_api_only_mode", {
        error: error?.message || "unknown",
        message: "Postgres configured but unreachable; continuing boot in API-only mode.",
      });
    }
  }

  // Start server (http + Socket.IO)
  server.listen(PORT, HOST, () => {
    logger.info("server_started", {
      host: HOST,
      port: PORT,
      endpoints: {
        health: `/health`,
        ready: `/ready`,
        metrics: `/api/metrics`,
      },
      corsOrigins: allowedOrigins.length ? allowedOrigins : ["*"],
    });
    logger.info("canopynet_base_url_resolved", {
      baseUrl: CANOPY_BASE_URL,
      fromEnv: Boolean(process.env.CANOPYNET_BASE_URL),
    });
    void warmCanopyNetAuth()
      .then((token) => {
        if (token) {
          logger.info("canopynet_auth_warmed", { authenticated: true });
        } else if (process.env.CANOPYNET_EMAIL || process.env.CANOPYNET_USERNAME) {
          logger.warn("canopynet_auth_warm_failed", {
            hint: "Check CANOPYNET_EMAIL and CANOPYNET_PASSWORD in backend .env",
          });
        }
      })
      .catch((error) => {
        logger.warn("canopynet_auth_warm_failed", {
          error: error?.message || "unknown",
          errName: error?.name,
          causeCode: error?.cause?.code,
          causeMessage: error?.cause?.message,
          hint: "CanopyNet warm-up failed; requests will retry on demand.",
        });
      });
  });
}

startServer().catch((error) => {
  logger.error("server_startup_failed", {
    error: error?.message || "unknown",
  });
  process.exit(1);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    logger.error("port_in_use", {
      port: PORT,
      message: "Port already in use",
      hint: "Windows: netstat -ano | findstr :3001 then taskkill /PID <pid> /F",
    });
    process.exit(1);
  }
  throw err;
});

setInterval(() => {
  evaluateAlerts(queueService.getQueueStats());
}, Number(process.env.ALERT_EVALUATION_INTERVAL_MS || 15000));

app.get("/api/lifecycle", (_req, res) => {
  res.json({
    shuttingDown: isShuttingDown,
    timestamp: new Date().toISOString(),
  });
});

function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.warn("graceful_shutdown_started", { signal });

  // Stop accepting new connections and allow rolling update handoff.
  server.close(async () => {
    try {
      await pool.end();
      logger.info("graceful_shutdown_complete", { signal });
      process.exit(0);
    } catch (error) {
      logger.error("graceful_shutdown_failed", {
        signal,
        error: error?.message || "unknown",
      });
      process.exit(1);
    }
  });

  // Force-exit guard in case long keep-alive clients block close.
  setTimeout(() => {
    logger.error("graceful_shutdown_timeout", { signal });
    process.exit(1);
  }, Number(process.env.SHUTDOWN_FORCE_EXIT_MS || 20000)).unref();
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("uncaughtException", (error) => {
  logger.error("uncaught_exception", { error: error?.stack || error?.message || String(error) });
});
process.on("unhandledRejection", (reason) => {
  logger.error("unhandled_rejection", {
    error: reason instanceof Error ? reason.stack || reason.message : String(reason),
  });
});
