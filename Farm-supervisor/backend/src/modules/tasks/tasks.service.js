const tasksRepository = require("./tasks.repository");
const workerRecommendationService = require("../workers/workerRecommendation.service");
const cache = require("../../infra/cache/cache.service");
const { parsePagination, buildPaginationMeta } = require("../../infra/http/pagination");

const STATUS = {
  PENDING: "Pending",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
};

function mapTaskEntity(task, photos = [], aiInsights = []) {
  return {
    ...task,
    relationships: {
      assignedTo: task.assigned_to_id
        ? {
            id: task.assigned_to_id,
            name: task.assigned_to_name || null,
          }
        : null,
      createdBy: task.created_by_supervisor_id
        ? { id: task.created_by_supervisor_id, role: "supervisor" }
        : null,
      photos,
      aiInsights,
    },
  };
}

function deriveAiInsights(task) {
  const insights = [];
  if (task.status === "Pending") insights.push("Task is pending assignment progress.");
  if (task.status === "In Progress") insights.push("Task is actively being worked on.");
  if (task.status === "Completed") insights.push("Task completed successfully.");
  if (task.priority === "High") insights.push("High priority task should be monitored.");
  return insights;
}

async function listTasks(filters = {}) {
  const pagination = parsePagination(filters, { defaultLimit: 25, maxLimit: 100 });
  const cacheKey = `tasks:list:${JSON.stringify({ ...filters, page: pagination.page, limit: pagination.limit })}`;
  const cached = await cache.get(cacheKey);
  if (cached) return cached;

  const [tasks, total] = await Promise.all([
    tasksRepository.findAll({ ...filters, page: pagination.page, limit: pagination.limit }),
    tasksRepository.countAll(filters),
  ]);
  const mapped = {
    data: tasks.map((task) => mapTaskEntity(task, [], deriveAiInsights(task))),
    ...buildPaginationMeta({ page: pagination.page, limit: pagination.limit, total }),
  };
  await cache.set(cacheKey, mapped, 20);
  return mapped;
}

async function createTask(payload) {
  if (!payload.title || !payload.taskType || !payload.startDate || !payload.endDate) {
    throw new Error("Missing required fields: title, taskType, startDate, endDate");
  }

  const supervisorId =
    Number(payload.createdBySupervisorId || payload.createdBy) ||
    (await tasksRepository.findSupervisorId());

  const result = await tasksRepository.create({
    ...payload,
    createdBySupervisorId: supervisorId,
  });
  const createdTask = result.task;
  if (result.created) {
    await cache.delByPrefix("tasks:list:");
  }
  let recommendations = [];
  try {
    const recommended = await workerRecommendationService.recommendWorkersForTask({
      taskType: createdTask.task_type,
      topK: 3,
    });
    recommendations = recommended.recommendations || [];
  } catch {
    recommendations = [];
  }
  return {
    data: {
      ...mapTaskEntity(createdTask, [], deriveAiInsights(createdTask)),
      recommendedWorkers: recommendations,
    },
    created: result.created,
  };
}

function normalizeStatus(input) {
  const raw = String(input || "").trim().toLowerCase();
  if (raw === "pending") return STATUS.PENDING;
  if (raw === "in progress" || raw === "in-progress" || raw === "in_progress") return STATUS.IN_PROGRESS;
  if (raw === "completed") return STATUS.COMPLETED;
  return null;
}

async function updateTaskStatus(taskId, status, progress, workerId, expectedUpdatedAt) {
  const normalizedStatus = normalizeStatus(status);
  if (!normalizedStatus) {
    throw new Error("Status is required");
  }
  if (!workerId) {
    throw new Error("workerId is required");
  }

  let nextProgress = progress;
  if (normalizedStatus === STATUS.COMPLETED) nextProgress = 100;
  if (normalizedStatus === STATUS.PENDING) nextProgress = 0;
  if (normalizedStatus === STATUS.IN_PROGRESS && (nextProgress == null || nextProgress < 1)) nextProgress = 1;

  const result = await tasksRepository.updateStatus(
    taskId,
    normalizedStatus,
    nextProgress,
    workerId,
    expectedUpdatedAt,
  );

  if (result.kind === "invalid_transition") {
    return { kind: "invalid_transition", data: null, message: result.message };
  }
  if (result.kind !== "updated") {
    return { kind: result.kind, data: null };
  }

  const updated = await tasksRepository.findByIdWithRelationships(taskId);
  if (!updated) return null;
  await cache.delByPrefix("tasks:list:");

  return { kind: "updated", data: mapTaskEntity(updated, [], deriveAiInsights(updated)) };
}

async function getTaskPhotos(taskId, query = {}) {
  const pagination = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });
  const [photos, total] = await Promise.all([
    tasksRepository.findTaskPhotos(taskId, pagination),
    tasksRepository.countTaskPhotos(taskId),
  ]);
  return {
    data: photos,
    ...buildPaginationMeta({ page: pagination.page, limit: pagination.limit, total }),
  };
}

async function notifyPhotoUploaded(taskId, photo) {
  const task = await tasksRepository.findByIdWithRelationships(taskId);
  if (!task) return { ok: false, reason: "task_not_found" };
  return { ok: true, task, photo };
}

async function notifyAiInsightReady(taskId, insight) {
  const task = await tasksRepository.findByIdWithRelationships(taskId);
  if (!task) return { ok: false, reason: "task_not_found" };
  return { ok: true, task, insight };
}

module.exports = {
  listTasks,
  createTask,
  updateTaskStatus,
  getTaskPhotos,
  normalizeStatus,
  notifyPhotoUploaded,
  notifyAiInsightReady,
};
