const tasksRepository = require("./tasks.repository");
const realtimeEmitter = require("../../realtime/event-emitter");
const pool = require("../../../db/config");
const logger = require("../../infra/logging/logger");

let timer = null;
let hasLoggedDbUnavailable = false;
let hasLoggedTickFailure = false;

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
  // Task outbox events (created via legacy Postgres task routes) are the only
  // source `dispatchOnce` reads from. When Postgres isn't configured at all
  // there is nothing to dispatch, so skip starting the interval entirely
  // instead of polling a DB that doesn't exist.
  if (!pool.isConfigured) {
    if (!hasLoggedDbUnavailable) {
      hasLoggedDbUnavailable = true;
      logger.warn("outbox_dispatcher_disabled_no_db", {
        message: "DATABASE_URL not set; outbox dispatcher will not start (API-only mode).",
      });
    }
    return;
  }
  timer = setInterval(() => {
    dispatchOnce(io)
      .then(() => {
        // DB recovered after an outage; allow the next failure to be logged again.
        hasLoggedTickFailure = false;
      })
      .catch((e) => {
        // Postgres may be configured but unreachable (e.g. instance paused/down).
        // Dedupe repeated identical failures so a dead DB doesn't spam logs
        // forever on a 1.2s cadence; only the first failure per outage is logged.
        if (!hasLoggedTickFailure) {
          hasLoggedTickFailure = true;
          logger.error("outbox_tick_failed", { error: e?.message || String(e) });
        }
      });
  }, 1200);
}

module.exports = {
  startOutboxDispatcher,
};
