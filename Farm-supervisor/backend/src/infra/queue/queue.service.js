let bullQueue = null;
let bullWorker = null;
const handlers = new Map();
const logger = require("../logging/logger");
const metrics = require("../monitoring/metrics.service");
const deadLetterQueue = [];
const deadLetterHandlers = [];
const inProcessStats = {
  pending: 0,
  processed: 0,
  failed: 0,
  failedByJob: {},
};

try {
  // Optional dependency. Fallback to in-process queue if unavailable.
  // eslint-disable-next-line global-require, import/no-extraneous-dependencies
  const { Queue, Worker } = require("bullmq");
  if (process.env.REDIS_URL) {
    const connection = { url: process.env.REDIS_URL };
    bullQueue = new Queue("farm-jobs", { connection });
    bullWorker = new Worker(
      "farm-jobs",
      async (job) => {
        const handler = handlers.get(job.name);
        if (!handler) return;
        await handler(job.data);
      },
      { connection },
    );
    bullWorker.on("completed", () => {
      metrics.recordQueueEvent("processed");
      inProcessStats.processed += 1;
      inProcessStats.pending = Math.max(0, inProcessStats.pending - 1);
    });
    bullWorker.on("failed", (job, err) => {
      metrics.recordQueueEvent("failed");
      inProcessStats.failed += 1;
      inProcessStats.pending = Math.max(0, inProcessStats.pending - 1);
      const jobName = job?.name || "unknown";
      inProcessStats.failedByJob[jobName] = (inProcessStats.failedByJob[jobName] || 0) + 1;
      deadLetterQueue.push({
        jobName,
        payload: job?.data || null,
        failedAt: new Date().toISOString(),
        reason: err?.message || "unknown failure",
        mode: "bullmq",
      });
      for (const handler of deadLetterHandlers) {
        Promise.resolve(handler(deadLetterQueue[deadLetterQueue.length - 1])).catch(() => null);
      }
      metrics.recordQueueEvent("dead-letter");
      logger.error("queue_job_failed", {
        queue: "farm-jobs",
        jobName,
        reason: err?.message || "unknown failure",
      });
    });
  }
} catch {
  bullQueue = null;
  bullWorker = null;
}

function registerProcessor(jobName, handler) {
  handlers.set(jobName, handler);
}

async function enqueue(jobName, payload, options = {}) {
  inProcessStats.pending += 1;
  metrics.recordQueueEvent("enqueued");
  if (bullQueue) {
    await bullQueue.add(jobName, payload, {
      attempts: options.attempts || 3,
      backoff: options.backoff || { type: "exponential", delay: 500 },
      removeOnComplete: 1000,
      removeOnFail: false,
    });
    return { queued: true, mode: "bullmq" };
  }

  // In-process fallback for local/dev
  const handler = handlers.get(jobName);
  if (handler) {
    setImmediate(() => {
      const attempts = Math.max(1, Number(options.attempts || 3));
      const initialDelay = Math.max(100, Number(options.backoff?.delay || 500));
      const run = async (attempt) => {
        try {
          await Promise.resolve(handler(payload));
          inProcessStats.processed += 1;
          inProcessStats.pending = Math.max(0, inProcessStats.pending - 1);
          metrics.recordQueueEvent("processed");
        } catch (e) {
          if (attempt < attempts) {
            const backoff = initialDelay * 2 ** (attempt - 1);
            setTimeout(() => {
              run(attempt + 1).catch(() => null);
            }, backoff);
            return;
          }
          inProcessStats.failed += 1;
          inProcessStats.pending = Math.max(0, inProcessStats.pending - 1);
          inProcessStats.failedByJob[jobName] = (inProcessStats.failedByJob[jobName] || 0) + 1;
          metrics.recordQueueEvent("failed");
          deadLetterQueue.push({
            jobName,
            payload,
            failedAt: new Date().toISOString(),
            reason: e?.message || "unknown failure",
            mode: "in-process",
          });
          for (const handler of deadLetterHandlers) {
            Promise.resolve(handler(deadLetterQueue[deadLetterQueue.length - 1])).catch(() => null);
          }
          metrics.recordQueueEvent("dead-letter");
          logger.error("in_process_job_failed", {
            jobName,
            reason: e?.message || "unknown failure",
            attempts,
          });
        }
      };
      run(1).catch(() => null);
    });
    return { queued: true, mode: "in-process" };
  }
  inProcessStats.pending = Math.max(0, inProcessStats.pending - 1);
  return { queued: false, mode: "none" };
}

function getQueueStats() {
  return {
    mode: bullQueue ? "bullmq" : "in-process",
    pending: inProcessStats.pending,
    processed: inProcessStats.processed,
    failed: inProcessStats.failed,
    failedByJob: { ...inProcessStats.failedByJob },
    deadLetterSize: deadLetterQueue.length,
    deadLetters: deadLetterQueue.slice(-20),
  };
}

function registerDeadLetterHandler(handler) {
  if (typeof handler === "function") deadLetterHandlers.push(handler);
}

module.exports = {
  registerProcessor,
  registerDeadLetterHandler,
  enqueue,
  getQueueStats,
  hasExternalQueue: Boolean(bullQueue && bullWorker),
};
