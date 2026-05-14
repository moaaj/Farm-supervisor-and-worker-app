const { buildRoomNames } = require("./socket");
const logger = require("../infra/logging/logger");

let ioInstance = null;
const sentEvents = new Map();
const DEDUPE_WINDOW_MS = 5000;
const MAX_DEDUPE_KEYS = 10000;

function setSocketIo(io) {
  ioInstance = io;
}

function eventVersion(payload = {}) {
  return (
    payload.updated_at ||
    payload.created_at ||
    payload.id ||
    payload.photo?.id ||
    payload.insight?.id ||
    Date.now()
  );
}

function shouldEmit(eventName, uniqueId, payload) {
  const key = `${eventName}:${uniqueId}:${eventVersion(payload)}`;
  const now = Date.now();
  if (sentEvents.size > MAX_DEDUPE_KEYS) {
    for (const [k, ts] of sentEvents.entries()) {
      if (now - ts > DEDUPE_WINDOW_MS) sentEvents.delete(k);
    }
  }
  const seenAt = sentEvents.get(key);
  if (seenAt && now - seenAt < DEDUPE_WINDOW_MS) return false;
  sentEvents.set(key, now);
  return true;
}

function withEventEnvelope(eventType, payload) {
  return {
    eventId: `${eventType}:${payload?.taskId || payload?.id || "entity"}:${Date.now()}`,
    emittedAt: new Date().toISOString(),
    ...payload,
  };
}

function emitToTargets({ eventName, payload, supervisorId, workerId, farmId }) {
  const { supervisorRoom, supervisorLegacyRoom, workerRoom, workerLegacyRoom, farmRoom } = buildRoomNames({
    supervisorId: supervisorId || null,
    workerId: workerId || null,
    farmId: farmId || Number(process.env.DEFAULT_FARM_ID || 1),
  });
  if (workerRoom) ioInstance.to(workerRoom).emit(eventName, payload);
  if (workerLegacyRoom) ioInstance.to(workerLegacyRoom).emit(eventName, payload);
  if (supervisorRoom) ioInstance.to(supervisorRoom).emit(eventName, payload);
  if (supervisorLegacyRoom) ioInstance.to(supervisorLegacyRoom).emit(eventName, payload);
  if (farmRoom) ioInstance.to(farmRoom).emit(eventName, payload);
}

function emitTaskCreated(task) {
  if (!ioInstance || !task?.assigned_to_id) return;
  if (!shouldEmit("taskCreated", task.id, task)) return;
  const payload = withEventEnvelope("taskCreated", { ...task });
  emitToTargets({
    eventName: "taskCreated",
    payload,
    workerId: task.assigned_to_id,
    supervisorId: task.created_by_supervisor_id || null,
    farmId: task.farm_id || null,
  });
}

function emitTaskUpdated(task) {
  if (!ioInstance || !task?.id) return;
  if (!shouldEmit("taskUpdated", task.id, task)) return;
  const payload = withEventEnvelope("taskUpdated", { ...task });
  emitToTargets({
    eventName: "taskUpdated",
    payload,
    workerId: task.assigned_to_id || null,
    supervisorId: task.created_by_supervisor_id || null,
    farmId: task.farm_id || null,
  });
}

function emitPhotoUploaded({ task, photo }) {
  if (!ioInstance || !task?.id) return;
  const payload = withEventEnvelope("photoUploaded", { taskId: task.id, task, photo });
  if (!shouldEmit("photoUploaded", `${task.id}:${photo?.id || photo?.created_at || "photo"}`, payload)) return;
  emitToTargets({
    eventName: "photoUploaded",
    payload,
    supervisorId: task.created_by_supervisor_id || null,
    workerId: task.assigned_to_id || null,
    farmId: task.farm_id || null,
  });
}

function emitAiInsightReady({ task, insight }) {
  if (!ioInstance || !task?.id) return;
  const payload = withEventEnvelope("aiInsightReady", { taskId: task.id, task, insight });
  if (!shouldEmit("aiInsightReady", `${task.id}:${insight?.id || insight?.type || "insight"}`, payload)) return;
  emitToTargets({
    eventName: "aiInsightReady",
    payload,
    supervisorId: task.created_by_supervisor_id || null,
    workerId: task.assigned_to_id || null,
    farmId: task.farm_id || null,
  });
  logger.info("ai_insight_event_emitted", { taskId: task.id, insightId: insight?.id || null });
}

function emitWorkerCreated(worker) {
  if (!ioInstance || !worker?.id) return;
  if (!shouldEmit("workerCreated", worker.id, worker)) return;
  const payload = withEventEnvelope("workerCreated", { ...worker });
  emitToTargets({
    eventName: "workerCreated",
    payload,
    farmId: worker.farm_id || null,
  });
}

module.exports = {
  setSocketIo,
  emitTaskCreated,
  emitTaskUpdated,
  emitPhotoUploaded,
  emitAiInsightReady,
  emitWorkerCreated,
};
