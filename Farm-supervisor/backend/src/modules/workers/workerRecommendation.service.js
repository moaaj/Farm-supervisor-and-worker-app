const workersRepository = require("./workers.repository");

const WEIGHTS = {
  skillMatch: 0.4,
  similarTaskPerformance: 0.23,
  completionRate: 0.14,
  reliability: 0.13,
  workload: 0.1,
};

function safeRate(numerator, denominator) {
  if (!denominator || denominator <= 0) return 0;
  return numerator / denominator;
}

function normalizeWorkload(activeTasks) {
  // 0 active => 1.0 score, >=5 active => 0.0 score
  const clamped = Math.max(0, Math.min(5, Number(activeTasks || 0)));
  return 1 - clamped / 5;
}

function scoreWorker(worker, taskType, area) {
  const expertise = Array.isArray(worker.expertise) ? worker.expertise : [];
  const areaMatch =
    area && worker.location
      ? String(worker.location).toLowerCase().includes(String(area).toLowerCase())
      : false;
  const rawSkill = expertise.some((s) => String(s).toLowerCase() === String(taskType || "").toLowerCase()) ? 1 : 0.35;
  const skillMatch = Math.min(1, rawSkill + (areaMatch ? 0.08 : 0));
  const similarTaskPerformance = safeRate(worker.similar_completed, worker.similar_total);
  const completionRate = Math.max(
    safeRate(worker.completed_tasks, worker.total_tasks),
    Number(worker.learned_completion_rate || 0),
  );
  const reliability = Math.max(
    safeRate(worker.on_time_completed, worker.completed_tasks),
    Number(worker.learned_reliability_rate || 0),
  );
  const workload = normalizeWorkload(worker.active_tasks);
  const adaptiveWeight = Math.max(0.7, Math.min(1.3, Number(worker.adaptive_weight || 1)));

  const baseScoreRaw =
    skillMatch * WEIGHTS.skillMatch +
    similarTaskPerformance * WEIGHTS.similarTaskPerformance +
    completionRate * WEIGHTS.completionRate +
    reliability * WEIGHTS.reliability +
    workload * WEIGHTS.workload;
  const scoreRaw = Math.max(0, Math.min(1, baseScoreRaw * adaptiveWeight));

  const score = Math.round(scoreRaw * 100);

  const explanation = [
    `${skillMatch >= 1 ? "Strong" : "Partial"} skill match for ${taskType || "task type"}`,
    area ? `${areaMatch ? "Local area familiarity" : "Cross-area assignment"} for ${area}` : null,
    `similar completion ${(similarTaskPerformance * 100).toFixed(0)}%`,
    `overall completion ${(completionRate * 100).toFixed(0)}%`,
    `on-time reliability ${(reliability * 100).toFixed(0)}%`,
    `active workload ${worker.active_tasks || 0}`,
  ].filter(Boolean).join(" • ");

  return {
    workerId: worker.id,
    workerName: worker.name,
    score,
    factors: {
      skillMatch: Number((skillMatch * 100).toFixed(1)),
      similarTaskPerformance: Number((similarTaskPerformance * 100).toFixed(1)),
      completionRate: Number((completionRate * 100).toFixed(1)),
      reliability: Number((reliability * 100).toFixed(1)),
      workloadBalance: Number((workload * 100).toFixed(1)),
      adaptiveWeight: Number(adaptiveWeight.toFixed(2)),
    },
    explanation,
  };
}

async function recommendWorkersForTask({ taskType, area, topK = 3 }) {
  const workers = await workersRepository.getAllWorkersWithStats(taskType);
  const scored = workers.map((w) => scoreWorker(w, taskType, area));
  scored.sort((a, b) => b.score - a.score);
  const recommendationId = `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await workersRepository.createRecommendationEvent({
    recommendationId,
    taskType: taskType || "General Work",
    area: area || null,
    recommendedWorkerIds: scored.slice(0, topK).map((s) => s.workerId),
  });
  return {
    recommendationId,
    taskType: taskType || null,
    area: area || null,
    weights: WEIGHTS,
    recommendations: scored.slice(0, topK),
    totalWorkersEvaluated: scored.length,
  };
}

module.exports = {
  recommendWorkersForTask,
};
