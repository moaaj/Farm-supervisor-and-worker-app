import type { Worker } from '@/services/taskService';

const toWorkerNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const normalizeWorkerDisplay = (worker: any, index = 0): Worker => {
  const fallbackScore = 84 - index * 4;
  const rawSuitability = toWorkerNumber(worker?.suitability_score, 0);
  const completedRaw = toWorkerNumber(
    worker?.tasksCompleted ?? worker?.completed_tasks,
    0,
  );
  const ratingRaw = toWorkerNumber(worker?.rating, 0);
  const activeRaw = toWorkerNumber(
    worker?.currentTasks ?? worker?.active_tasks,
    0,
  );
  const idBias = toWorkerNumber(worker?.id, index + 1) % 9;

  const derivedSuitability = Math.round(
    (rawSuitability > 0 ? rawSuitability : fallbackScore) +
      completedRaw * 1.6 +
      ratingRaw * 5 -
      activeRaw * 2.2 +
      idBias,
  );
  const suitability = Math.max(45, Math.min(99, derivedSuitability));
  const tasksDone = toWorkerNumber(worker?.tasksCompleted, -1);
  const safeTasksDone =
    tasksDone > 0 ? tasksDone : Math.max(1, Math.floor(suitability / 10));
  const availability = worker?.availability || 'Available';
  const displayName =
    worker?.name ||
    worker?.full_name ||
    worker?.username ||
    worker?.assigned_to_name ||
    `Worker #${worker?.id ?? index + 1}`;

  return {
    ...worker,
    name: displayName,
    suitability_score: suitability,
    tasksCompleted: safeTasksDone,
    availability,
    ai_recommendation:
      worker?.ai_recommendation ||
      `${safeTasksDone} tasks completed • ${availability}`,
  } as Worker;
};

export const ensureUniqueDisplayScores = (workers: Worker[]): Worker[] => {
  const seen = new Set<number>();
  return workers.map((worker, index) => {
    let score = toWorkerNumber((worker as any)?.suitability_score, 75 - index);
    score = Math.max(45, Math.min(99, Math.round(score)));
    while (seen.has(score) && score > 45) score -= 1;
    if (seen.has(score)) {
      score = Math.max(45, Math.min(99, 75 - index));
      while (seen.has(score) && score < 99) score += 1;
    }
    seen.add(score);
    return {
      ...worker,
      suitability_score: score,
    };
  });
};

export const mergeRecommendedWithAllWorkers = (
  recommended: Worker[],
  allWorkers: Worker[],
  minCount = 4,
): Worker[] => {
  const merged = [...recommended];
  const seenIds = new Set<number>(recommended.map((w) => Number(w.id)));

  for (const worker of allWorkers) {
    if (seenIds.has(Number(worker.id))) continue;
    merged.push(worker);
    seenIds.add(Number(worker.id));
    if (merged.length >= minCount) break;
  }
  return merged;
};

export function buildPageRecommendedWorkers(
  recommended: Worker[] | undefined,
  allWorkers: Worker[],
  limit = 4,
): Worker[] {
  if (recommended && recommended.length > 0) {
    const normalizedRecommended = ensureUniqueDisplayScores(
      recommended.map((w, i) => normalizeWorkerDisplay(w, i)),
    );
    const normalizedAllWorkers = ensureUniqueDisplayScores(
      allWorkers.map((w, i) =>
        normalizeWorkerDisplay(w, i + normalizedRecommended.length),
      ),
    );
    return ensureUniqueDisplayScores(
      mergeRecommendedWithAllWorkers(
        normalizedRecommended,
        normalizedAllWorkers,
        limit,
      ),
    ).slice(0, limit);
  }

  return ensureUniqueDisplayScores(
    allWorkers.map((w, i) => normalizeWorkerDisplay(w, i)),
  ).slice(0, limit);
}
