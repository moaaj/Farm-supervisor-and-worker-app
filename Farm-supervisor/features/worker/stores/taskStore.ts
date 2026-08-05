import { create } from 'zustand';

import { ensureBackendHealthy, jobsAPI } from '@/features/worker/services/api';
import { Task } from '@/features/worker/types';

type TaskMap = Record<string, Task>;

/** Backend row shape for Farm-supervisor /api/tasks. */
export interface JobRow {
  id?: string | number;
  title?: string;
  description?: string;
  task_type?: string;
  task_subtype?: string;
  status?: 'Pending' | 'In Progress' | 'Completed' | 'Cancelled' | string;
  current_status?: string;
  priority?: 'Low' | 'Medium' | 'High' | string;
  assigned_to_id?: number | string;
  assigned_to?: string;
  assigned_to_name?: string;
  start_date?: string;
  end_date?: string;
  due_date?: string;
  created_at?: string;
  updated_at?: string;
  progress?: number;
  current_progress?: number;
  estimated_hours?: number;
  area_id?: number | string;
  area_name?: string;
  location_id?: string;
  location_name?: string;
  asset_id?: number | string;
  asset_name?: string;
  [key: string]: unknown;
}

interface FetchTaskOptions {
  force?: boolean;
  workerId?: string | null;
  hasRealToken?: boolean;
}

export interface TaskStoreState {
  taskIds: string[];
  taskMap: TaskMap;
  loading: boolean;
  error: string | null;
  lastFetchedAt: number;
  inFlightFetch: Promise<Task[]> | null;
  fetchTasksSafe: (options?: FetchTaskOptions) => Promise<Task[]>;
  fetchTaskById: (id: string) => Promise<Task | null>;
  replaceTasks: (tasks: Task[]) => void;
  upsertTask: (task: Task) => void;
  removeTask: (taskId: string) => void;
  addOptimisticTask: (task: Task) => void;
  reconcileOptimisticTask: (tempTaskId: string, confirmedTask: Task) => void;
  updateTaskOptimistic: (
    taskId: string,
    patch: Partial<Task>,
  ) => { previous: Task | null };
  rollbackTaskUpdate: (taskId: string, previous: Task | null) => void;
  clearTasks: () => void;
}

const REFRESH_COOLDOWN_MS = 1500;

const STATUS_MAP: Record<string, Task['status']> = {
  Pending: 'pending',
  pending: 'pending',
  'In Progress': 'in_progress',
  in_progress: 'in_progress',
  Completed: 'completed',
  completed: 'completed',
  Cancelled: 'pending',
  cancelled: 'pending',
  verified: 'verified',
};

const PRIORITY_MAP: Record<string, Task['priority']> = {
  Low: 'low',
  low: 'low',
  Medium: 'medium',
  medium: 'medium',
  High: 'high',
  high: 'high',
  urgent: 'urgent',
  Urgent: 'urgent',
};

/** Map API job row to Task for list and detail screens. */
export function jobRowToTask(j: JobRow): Task {
  const statusRaw =
    (j.current_status === 'cancelled' ? 'pending' : j.current_status) ||
    j.status ||
    'Pending';
  const status = STATUS_MAP[statusRaw] || 'pending';

  const priorityRaw = j.priority || 'Medium';
  const priority = PRIORITY_MAP[priorityRaw] || 'medium';

  const progress =
    typeof j.progress === 'number'
      ? j.progress
      : typeof j.current_progress === 'number'
        ? j.current_progress
        : 0;

  return {
    id: String(j.id ?? ''),
    title: String(j.title || '').trim(),
    description: String(j.description || '').trim(),
    status,
    priority,
    dueDate:
      j.end_date || j.due_date || j.start_date || new Date().toISOString(),
    createdAt: j.created_at || new Date().toISOString(),
    updatedAt: j.updated_at || new Date().toISOString(),
    progress,
    estimatedHours:
      typeof j.estimated_hours === 'number' ? j.estimated_hours : 0,
    photos: [],
    assignedTo: {
      id: j.assigned_to_id
        ? String(j.assigned_to_id)
        : j.assigned_to
          ? String(j.assigned_to)
          : '',
      name: j.assigned_to_name || '—',
      role: '',
      phone: '',
      email: '',
      status: 'online',
    },
    location: {
      id: j.area_id
        ? String(j.area_id)
        : j.location_id
          ? String(j.location_id)
          : '',
      name: j.area_name || j.location_name || '—',
      address: '',
      latitude: 0,
      longitude: 0,
    },
  };
}

/** Convert a minimal real-time payload into a Task for the store. */
export function realtimePayloadToTask(payload: {
  id: string | number;
  title?: string;
  description?: string;
  assigned_at?: string;
  updated_at?: string;
  created_at?: string;
  due_date?: string;
  status?: string;
  progress?: number;
  [key: string]: unknown;
}): Task {
  const assignedTime =
    payload.assigned_at ||
    payload.updated_at ||
    payload.created_at ||
    payload.due_date ||
    new Date().toISOString();

  const base = jobRowToTask({
    ...payload,
    id: payload.id,
    title: payload.title || 'Untitled task',
    description:
      typeof payload.description === 'string' ? payload.description : '',
    created_at: payload.created_at || assignedTime,
    updated_at: payload.updated_at || assignedTime,
    status: (payload.status as JobRow['status']) || 'Pending',
    progress: typeof payload.progress === 'number' ? payload.progress : 0,
  });

  return base;
}

const normalizeTask = (task: Task): Task => {
  const normalized = jobRowToTask({
    ...task,
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    progress: task.progress,
    created_at: task.createdAt,
    updated_at: task.updatedAt,
    end_date: task.dueDate,
    assigned_to_id: task.assignedTo?.id,
    assigned_to_name: task.assignedTo?.name,
    area_id: task.location?.id,
    area_name: task.location?.name,
    estimated_hours: task.estimatedHours,
  });
  return {
    ...normalized,
    photos: task.photos ?? [],
    actualHours: task.actualHours,
    assignedTo: task.assignedTo?.name
      ? task.assignedTo
      : normalized.assignedTo,
    location: task.location?.name ? task.location : normalized.location,
  };
};

const normalizeTaskList = (tasks: Task[]): Task[] => {
  const deduped = new Map<string, Task>();
  for (const rawTask of tasks || []) {
    if (!rawTask?.id) continue;
    const task = normalizeTask(rawTask);
    deduped.set(task.id, task);
  }
  return Array.from(deduped.values()).sort(
    (a, b) =>
      new Date(b.updatedAt || b.createdAt || 0).getTime() -
      new Date(a.updatedAt || a.createdAt || 0).getTime(),
  );
};

const listToState = (tasks: Task[]) => {
  const taskMap: TaskMap = {};
  const taskIds: string[] = [];
  tasks.forEach((task) => {
    taskMap[task.id] = task;
    taskIds.push(task.id);
  });
  return { taskMap, taskIds };
};

const sortTaskIdsByDate = (ids: string[], map: TaskMap) => {
  ids.sort((a, b) => {
    const aTask = map[a];
    const bTask = map[b];
    return (
      new Date(bTask?.updatedAt || bTask?.createdAt || 0).getTime() -
      new Date(aTask?.updatedAt || aTask?.createdAt || 0).getTime()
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

  clearTasks: () => {
    set({
      taskIds: [],
      taskMap: {},
      error: null,
      lastFetchedAt: 0,
    });
  },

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
    if (!normalized.id) return;
    const current = get();
    const nextMap = { ...current.taskMap };
    const nextIds = [...current.taskIds];

    const requestId = (normalized as Task & { client_request_id?: string })
      .client_request_id;
    if (requestId) {
      for (const id of nextIds) {
        const existing = nextMap[id] as Task & { client_request_id?: string };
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
        [...nextIds.filter((id: string) => nextMap[id] != null), normalized.id].filter(
          (id: string) => nextMap[id] != null,
        ),
      ),
    );
    set({ taskMap: nextMap, taskIds: sortTaskIdsByDate(dedupedIds, nextMap) });
  },

  removeTask: (taskId: string) => {
    const current = get();
    const nextMap = { ...current.taskMap };
    delete nextMap[taskId];
    set({
      taskMap: nextMap,
      taskIds: current.taskIds.filter((id: string) => id !== taskId),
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

  reconcileOptimisticTask: (tempTaskId: string, confirmedTask: Task) => {
    const normalized = normalizeTask(confirmedTask);
    const current = get();
    const nextMap = { ...current.taskMap };
    delete nextMap[tempTaskId];
    nextMap[normalized.id] = normalized;
    const nextIds: string[] = Array.from(
      new Set(
        current.taskIds
          .filter((id: string) => id !== tempTaskId)
          .concat(normalized.id)
          .filter((id: string) => nextMap[id] != null),
      ),
    );
    set({
      taskMap: nextMap,
      taskIds: sortTaskIdsByDate(nextIds, nextMap),
    });
  },

  updateTaskOptimistic: (taskId: string, patch: Partial<Task>) => {
    const current = get();
    const existing = current.taskMap[taskId] || null;
    if (!existing) return { previous: null };
    const next = normalizeTask({
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
    const nextMap = { ...current.taskMap, [taskId]: next };
    const nextIds = sortTaskIdsByDate([...current.taskIds], nextMap);
    set({ taskMap: nextMap, taskIds: nextIds });
    return { previous: existing };
  },

  rollbackTaskUpdate: (taskId: string, previous: Task | null) => {
    if (!previous) return;
    const current = get();
    const nextMap = { ...current.taskMap, [taskId]: previous };
    const nextIds = sortTaskIdsByDate([...current.taskIds], nextMap);
    set({ taskMap: nextMap, taskIds: nextIds });
  },

  fetchTaskById: async (id: string) => {
    const cached = get().taskMap[id];
    if (cached) return cached;
    try {
      const res = await jobsAPI.getById(id);
      const task = jobRowToTask(res as JobRow);
      if (task.id) {
        get().upsertTask(task);
        return task;
      }
    } catch {
      // caller handles fallback
    }
    return null;
  },

  fetchTasksSafe: async (options?: FetchTaskOptions) => {
    const { force = false, workerId, hasRealToken = true } = options || {};
    const state = get();

    if (!workerId || !hasRealToken) {
      state.clearTasks();
      return [];
    }

    if (state.inFlightFetch) {
      return state.inFlightFetch;
    }

    const recentlyFetched =
      Date.now() - state.lastFetchedAt < REFRESH_COOLDOWN_MS;
    if (!force && recentlyFetched && state.taskIds.length > 0) {
      return state.taskIds.map((id: string) => state.taskMap[id]).filter(Boolean);
    }

    const request = (async () => {
      set({ loading: true, error: null });
      try {
        const healthy = await ensureBackendHealthy();
        if (!healthy) {
          const message =
            'Backend is unreachable. Check API_BASE_URL and that server is running.';
          set({ error: message });
          return state.taskIds.map((id: string) => state.taskMap[id]).filter(Boolean);
        }

        const rows = (await jobsAPI.getAll({
          workerId,
          fetchAll: true,
          limit: 50,
        })) as JobRow[];

        const mapped = Array.isArray(rows)
          ? rows.map((row) => jobRowToTask(row))
          : [];
        const normalized = normalizeTaskList(mapped);
        const { taskIds, taskMap } = listToState(normalized);
        set({
          taskIds,
          taskMap,
          error: null,
          lastFetchedAt: Date.now(),
        });
        return normalized;
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Could not load tasks.';
        const friendly = /401|403|token|unauthorized/i.test(msg)
          ? 'Please log in with your worker account to see assigned tasks.'
          : msg || 'Could not load tasks. Pull down to refresh.';
        set({ error: friendly });
        return state.taskIds.map((id: string) => state.taskMap[id]).filter(Boolean);
      }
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

export const selectActiveTasks = (state: TaskStoreState): Task[] =>
  selectTasks(state).filter(
    (t) => t.status === 'pending' || t.status === 'in_progress',
  );
