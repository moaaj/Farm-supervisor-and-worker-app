const recommendationService = require("./workerRecommendation.service");
const workersRepository = require("./workers.repository");
const recommendationCache = new Map();
const inFlight = new Map();
const TTL_MS = Number(process.env.WORKER_RECOMMENDATION_TTL_MS || 30000);

async function getRecommendations(payload = {}) {
  const taskType = String(payload.taskType || "").trim();
  const area = String(payload.area || "").trim();
  const topK = Number(payload.topK) || 3;
  const key = `${taskType}::${area}::${topK}`;
  const now = Date.now();
  const cached = recommendationCache.get(key);
  if (cached && now - cached.ts < TTL_MS) {
    return { ...cached.value, cached: true, latencyMs: 0 };
  }

  if (inFlight.has(key)) {
    return inFlight.get(key);
  }

  const promise = (async () => {
    const startedAt = Date.now();
    const value = await recommendationService.recommendWorkersForTask({
      taskType,
      area,
      topK,
    });
    const latencyMs = Date.now() - startedAt;
    const out = { ...value, cached: false, latencyMs };
    recommendationCache.set(key, { ts: Date.now(), value: out });
    return out;
  })();

  inFlight.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(key);
  }
}

module.exports = {
  getRecommendations,
  async logSelection({ recommendationId, selectedWorkerId, taskId }) {
    if (!recommendationId) return;
    await workersRepository.linkRecommendationSelection({
      recommendationId,
      selectedWorkerId,
      taskId,
    });
  },
  async saveFeedback({ recommendationId, useful, note }) {
    if (!recommendationId) return;
    await workersRepository.saveRecommendationFeedback({
      recommendationId,
      useful: useful == null ? null : Boolean(useful),
      note,
    });
  },
  async refreshLearningFromTask(taskId) {
    const task = await workersRepository.getTaskForLearning(taskId);
    if (!task?.assigned_to_id || !task?.task_type) return;
    await workersRepository.recomputeWorkerTaskTypePerformance(
      task.assigned_to_id,
      task.task_type,
    );
  },
};
