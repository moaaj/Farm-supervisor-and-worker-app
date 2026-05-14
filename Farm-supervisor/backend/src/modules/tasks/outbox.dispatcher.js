const tasksRepository = require("./tasks.repository");
const realtimeEmitter = require("../../realtime/event-emitter");

let timer = null;

async function dispatchOnce(io) {
  realtimeEmitter.setSocketIo(io);
  const events = await tasksRepository.dequeuePendingOutbox(50);
  for (const ev of events) {
    try {
      if (ev.event_type === "task.created") {
        realtimeEmitter.emitTaskCreated({
          ...(ev.payload || {}),
          id: ev.payload?.taskId || ev.payload?.id,
          assigned_to_id: ev.payload?.assignedToId || null,
          created_by_supervisor_id: ev.payload?.supervisorId || null,
          farm_id: ev.payload?.farmId || null,
          created_at: ev.payload?.createdAt || new Date().toISOString(),
        });
      } else if (ev.event_type === "task.updated") {
        realtimeEmitter.emitTaskUpdated({
          ...(ev.payload || {}),
          id: ev.payload?.taskId || ev.payload?.id,
          assigned_to_id: ev.payload?.assignedToId || null,
          created_by_supervisor_id: ev.payload?.supervisorId || null,
          farm_id: ev.payload?.farmId || null,
          updated_at: ev.payload?.updatedAt || new Date().toISOString(),
        });
      }
      await tasksRepository.markOutboxProcessed(ev.id);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error("Outbox dispatch failed:", error?.message || error);
      await tasksRepository.markOutboxFailedAttempt(ev.id);
    }
  }
}

function startOutboxDispatcher(io) {
  if (timer) return;
  timer = setInterval(() => {
    dispatchOnce(io).catch((e) => {
      // eslint-disable-next-line no-console
      console.error("Outbox tick failed:", e?.message || e);
    });
  }, 1200);
}

module.exports = {
  startOutboxDispatcher,
};
