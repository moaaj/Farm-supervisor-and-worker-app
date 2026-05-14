import { create } from 'zustand';

import { fetchTasks, type Task } from '@/services/taskService';

type TaskMap = Record<number, Task>;

interface FetchTaskOptions {
  force?: boolean;
}

interface TaskStoreState {
  taskIds: number[];
  taskMap: TaskMap;
  loading: boolean;
  error: string | null;
  lastFetchedAt: number;
  inFlightFetch: Promise<Task[]> | null;
  fetchTasksSafe: (options?: FetchTaskOptions) => Promise<Task[]>;
  replaceTasks: (tasks: Task[]) => void;
  upsertTask: (task: Task) => void;
  removeTask: (taskId: number) => void;
  addOptimisticTask: (task: Task) => void;
  reconcileOptimisticTask: (tempTaskId: number, confirmedTask: Task) => void;
  updateTaskOptimistic: (
    taskId: number,
    patch: Partial<Task>,
  ) => { previous: Task | null };
  rollbackTaskUpdate: (taskId: number, previous: Task | null) => void;
}

const REFRESH_COOLDOWN_MS = 1500;

const normalizeTask = (task: Task): Task => ({
  ...task,
  id: Number(task.id),
  title: String(task.title || '').trim(),
  description: String(task.description || '').trim(),
  task_type: String(task.task_type || '').trim(),
  task_subtype: task.task_subtype ? String(task.task_subtype).trim() : null,
  status: String(task.status || 'Pending').trim() as Task['status'],
  priority: String(task.priority || 'Medium').trim() as Task['priority'],
  assigned_to_id:
    task.assigned_to_id == null ? null : Number(task.assigned_to_id),
  assigned_to_name: task.assigned_to_name
    ? String(task.assigned_to_name).trim()
    : null,
  progress: Number.isFinite(Number(task.progress)) ? Number(task.progress) : 0,
});

const normalizeTaskList = (tasks: Task[]): Task[] => {
  const deduped = new Map<number, Task>();
  for (const rawTask of tasks || []) {
    if (!rawTask || rawTask.id == null) continue;
    const task = normalizeTask(rawTask);
    deduped.set(task.id, task);
  }
  return Array.from(deduped.values()).sort(
    (a, b) =>
      new Date(b.updated_at || b.created_at || 0).getTime() -
      new Date(a.updated_at || a.created_at || 0).getTime(),
  );
};

const listToState = (tasks: Task[]) => {
  const taskMap: TaskMap = {};
  const taskIds: number[] = [];
  tasks.forEach((task) => {
    taskMap[task.id] = task;
    taskIds.push(task.id);
  });
  return { taskMap, taskIds };
};

const sortTaskIdsByDate = (ids: number[], map: TaskMap) => {
  ids.sort((a, b) => {
    const aTask = map[a];
    const bTask = map[b];
    return (
      new Date(bTask?.updated_at || bTask?.created_at || 0).getTime() -
      new Date(aTask?.updated_at || aTask?.created_at || 0).getTime()
    );
  });
  return ids;
};

export const useTaskStore = create<TaskStoreState>((set, get) => ({
  taskIds: [],
  taskMap: {},
  loading: false,
  error: null,
  lastFetchedAt: 0,
  inFlightFetch: null,

  replaceTasks: (tasks: Task[]) => {
    const normalized = normalizeTaskList(tasks);
    const { taskIds, taskMap } = listToState(normalized);
    set({
      taskIds,
      taskMap,
      error: null,
      lastFetchedAt: Date.now(),
    });
  },

  upsertTask: (task: Task) => {
    const normalized = normalizeTask(task);
    const current = get();
    const nextMap = { ...current.taskMap };
    const nextIds = [...current.taskIds];

    // If this task confirms an optimistic insert (same client_request_id), remove temp copy first.
    const requestId = (normalized as any).client_request_id;
    if (requestId) {
      for (const id of nextIds) {
        const existing = nextMap[id] as any;
        if (
          existing &&
          id !== normalized.id &&
          existing.client_request_id &&
          existing.client_request_id === requestId
        ) {
          delete nextMap[id];
        }
      }
    }

    nextMap[normalized.id] = normalized;
    const dedupedIds = Array.from(
      new Set(
        [...nextIds.filter((id) => nextMap[id] != null), normalized.id].filter(
          (id) => nextMap[id] != null,
        ),
      ),
    );
    set({ taskMap: nextMap, taskIds: sortTaskIdsByDate(dedupedIds, nextMap) });
  },

  removeTask: (taskId: number) => {
    const current = get();
    const nextMap = { ...current.taskMap };
    delete nextMap[taskId];
    set({
      taskMap: nextMap,
      taskIds: current.taskIds.filter((id) => id !== taskId),
    });
  },

  addOptimisticTask: (task: Task) => {
    const normalized = normalizeTask(task);
    const current = get();
    const nextMap = { ...current.taskMap, [normalized.id]: normalized };
    const nextIds = Array.from(new Set([normalized.id, ...current.taskIds]));
    set({
      taskMap: nextMap,
      taskIds: sortTaskIdsByDate(nextIds, nextMap),
    });
  },

  reconcileOptimisticTask: (tempTaskId: number, confirmedTask: Task) => {
    const normalized = normalizeTask(confirmedTask);
    const current = get();
    const nextMap = { ...current.taskMap };
    delete nextMap[tempTaskId];
    nextMap[normalized.id] = normalized;
    const nextIds = Array.from(
      new Set(
        current.taskIds
          .filter((id) => id !== tempTaskId)
          .concat(normalized.id)
          .filter((id) => nextMap[id] != null),
      ),
    );
    set({
      taskMap: nextMap,
      taskIds: sortTaskIdsByDate(nextIds, nextMap),
    });
  },

  updateTaskOptimistic: (taskId: number, patch: Partial<Task>) => {
    const current = get();
    const existing = current.taskMap[taskId] || null;
    if (!existing) return { previous: null };
    const next = normalizeTask({
      ...existing,
      ...patch,
      updated_at: new Date().toISOString(),
    } as Task);
    const nextMap = { ...current.taskMap, [taskId]: next };
    const nextIds = sortTaskIdsByDate([...current.taskIds], nextMap);
    set({ taskMap: nextMap, taskIds: nextIds });
    return { previous: existing };
  },

  rollbackTaskUpdate: (taskId: number, previous: Task | null) => {
    if (!previous) return;
    const current = get();
    const nextMap = { ...current.taskMap, [taskId]: previous };
    const nextIds = sortTaskIdsByDate([...current.taskIds], nextMap);
    set({ taskMap: nextMap, taskIds: nextIds });
  },

  fetchTasksSafe: async (options?: FetchTaskOptions) => {
    const { force = false } = options || {};
    const state = get();

    if (state.inFlightFetch) {
      return state.inFlightFetch;
    }

    const recentlyFetched =
      Date.now() - state.lastFetchedAt < REFRESH_COOLDOWN_MS;
    if (!force && recentlyFetched && state.taskIds.length > 0) {
      return state.taskIds.map((id) => state.taskMap[id]).filter(Boolean);
    }

    const request = (async () => {
      set({ loading: true, error: null });
      const response = await fetchTasks();
      if (!response.success || !response.data) {
        const message = response.error || response.message || 'Failed to fetch tasks';
        set({ error: message });
        return state.taskIds.map((id) => state.taskMap[id]).filter(Boolean);
      }
      const normalized = normalizeTaskList(response.data);
      const { taskIds, taskMap } = listToState(normalized);
      set({
        taskIds,
        taskMap,
        error: null,
        lastFetchedAt: Date.now(),
      });
      return normalized;
    })();

    set({ inFlightFetch: request });
    try {
      return await request;
    } finally {
      set({ inFlightFetch: null, loading: false });
    }
  },
}));

export const selectTasks = (state: TaskStoreState): Task[] =>
  state.taskIds.map((id) => state.taskMap[id]).filter(Boolean);
