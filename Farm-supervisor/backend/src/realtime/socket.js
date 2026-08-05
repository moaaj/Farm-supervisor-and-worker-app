const { Server } = require("socket.io");
const { createAdapter } = require("@socket.io/redis-adapter");
const { createClient } = require("redis");
const logger = require("../infra/logging/logger");
const { verifyToken } = require("../../utils/auth");

function buildRoomNames({ workerId, supervisorId, farmId } = {}) {
  return {
    workerRoom: workerId ? `worker:${workerId}` : null,
    workerLegacyRoom: workerId ? `worker-${workerId}` : null,
    supervisorRoom: supervisorId ? `supervisor:${supervisorId}` : null,
    supervisorLegacyRoom: supervisorId ? `supervisor-${supervisorId}` : "supervisor",
    farmRoom: farmId ? `farm:${farmId}` : null,
  };
}

function getTokenFromSocket(socket) {
  return (
    socket.handshake?.auth?.token ||
    socket.handshake?.headers?.authorization?.replace(/^Bearer\s+/i, "") ||
    null
  );
}

async function attachRedisAdapter(io) {
  if (!process.env.REDIS_URL) return { enabled: false };
  const pubClient = createClient({ url: process.env.REDIS_URL });
  const subClient = pubClient.duplicate();
  await pubClient.connect();
  await subClient.connect();
  io.adapter(createAdapter(pubClient, subClient));
  logger.info("socket_redis_adapter_enabled");
  return { enabled: true, pubClient, subClient };
}

function setupSocket(server) {
  const allowedOrigins = (process.env.CORS_ORIGIN || process.env.CORS_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const io = new Server(server, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (!allowedOrigins.length) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("Origin not allowed by Socket.IO CORS"));
      },
      credentials: true,
      methods: ["GET", "POST"],
    },
    path: "/socket.io",
    // Allow polling as a fallback so clients on restrictive/mobile networks
    // still connect (and upgrade to websocket when possible).
    transports: ["websocket", "polling"],
    pingTimeout: Number(process.env.SOCKET_PING_TIMEOUT_MS || 20000),
    pingInterval: Number(process.env.SOCKET_PING_INTERVAL_MS || 25000),
  });

  io.use((socket, next) => {
    const token = getTokenFromSocket(socket);
    if (!token) return next(new Error("Socket auth token required"));
    const decoded = verifyToken(token);
    if (!decoded) return next(new Error("Invalid socket token"));
    socket.user = {
      userId: Number(decoded.userId || decoded.sub),
      role: decoded.role || "worker",
      farmId: Number(decoded.farmId || process.env.DEFAULT_FARM_ID || 1),
    };
    return next();
  });

  attachRedisAdapter(io).catch((error) => {
    logger.error("socket_redis_adapter_failed", { error: error?.message || "unknown" });
  });

  io.on("connection", (socket) => {
    const { userId, role, farmId } = socket.user || {};
    const rooms = buildRoomNames({
      workerId: role === "worker" ? userId : null,
      supervisorId: role === "supervisor" ? userId : null,
      farmId,
    });
    if (rooms.workerRoom) socket.join(rooms.workerRoom);
    if (rooms.workerLegacyRoom) socket.join(rooms.workerLegacyRoom);
    if (rooms.supervisorRoom) socket.join(rooms.supervisorRoom);
    if (rooms.supervisorLegacyRoom) socket.join(rooms.supervisorLegacyRoom);
    if (rooms.farmRoom) socket.join(rooms.farmRoom);

    socket.removeAllListeners("join-worker");
    socket.removeAllListeners("join-supervisor");
    socket.removeAllListeners("joinSupervisor");
    socket.removeAllListeners("join-farm");

    socket.on("join-worker", (workerId) => {
      const { workerRoom, workerLegacyRoom } = buildRoomNames({ workerId: Number(workerId), farmId });
      if (workerRoom) socket.join(workerRoom);
      if (workerLegacyRoom) socket.join(workerLegacyRoom);
    });

    socket.on("join-supervisor", (supervisorId) => {
      const { supervisorRoom, supervisorLegacyRoom } = buildRoomNames({
        supervisorId: Number(supervisorId),
        farmId,
      });
      if (supervisorRoom) socket.join(supervisorRoom);
      if (supervisorLegacyRoom) socket.join(supervisorLegacyRoom);
    });

    socket.on("join-farm", (inputFarmId) => {
      const { farmRoom } = buildRoomNames({ farmId: Number(inputFarmId || farmId) });
      if (farmRoom) socket.join(farmRoom);
    });

    // Backward compatibility for existing clients.
    socket.on("joinSupervisor", () => {
      if (rooms.supervisorRoom) socket.join(rooms.supervisorRoom);
      if (rooms.supervisorLegacyRoom) socket.join(rooms.supervisorLegacyRoom);
      if (rooms.farmRoom) socket.join(rooms.farmRoom);
    });

    socket.on("disconnect", () => {
      socket.removeAllListeners();
    });
  });

  return io;
}

module.exports = {
  setupSocket,
  buildRoomNames,
};
