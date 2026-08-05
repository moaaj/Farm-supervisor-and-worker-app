import { API_BASE_URL } from '@/config/api';
import { getAuthHeaders, parseApiJson } from '@/services/authenticatedFetch';
import { canopyNetAPI } from '@/services/canopynetService';
import { fetchWorkers as fetchCanopyWorkers } from '@/services/workerService';
import { AuthStorage } from '@/utils/storage';

const TASKS_API = `${API_BASE_URL}/tasks`;
const TASK_WORKERS_API = `${API_BASE_URL}/task-workers`;
const AREAS_API = `${API_BASE_URL}/areas`;

// Types — kept in the app's original shape so existing screens/hooks don't
// need to change. taskService is the adapter between this shape and the
// real CanopyNet task schema (title/type/workNature/status/progress/
// targetAreaId/blockId/workDivisionId/createdById).
export interface Task {
  id: number;
  title: string;
  description: string;
  task_type: string;
  task_subtype: string | null;
  status: 'Pending' | 'In Progress' | 'Completed' | 'Verified' | 'Cancelled';
  priority: 'Low' | 'Medium' | 'High';
  assigned_to_id: number | null;
  assigned_to_name: string | null;
  start_date: string;
  end_date: string;
  progress: number;
  area_id: number | null;
  area_name: string | null;
  asset_id: number | null;
  asset_name: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface Worker {
  id: number;
  name: string;
  expertise: string[];
  availability: string;
  experience?: number;
  suitability_score: number;
  current_tasks: string[];
  tasksCompleted?: number;
  ai_recommendation?: string;
}

export interface Area {
  id: number;
  name: string;
  description: string;
}

export interface Asset {
  id: number;
  name: string;
  type: string;
  status: string;
}

export interface TaskPhoto {
  id: number;
  task_id: number;
  image_url: string;
  caption: string;
  worker_id: number | null;
  worker_name: string | null;
  created_at: string;
  ai_confidence?: number | null;
  ai_verified?: boolean | null;
  gps_verified?: boolean | null;
  gps_distance?: number | null;
}

export interface CreateTaskPayload {
  title: string;
  description?: string;
  taskType: string;
  taskSubtype?: string;
  priority: 'Low' | 'Medium' | 'High';
  assignedToId?: number;
  assignedToName?: string;
  startDate: string;
  endDate: string;
  areaId?: number;
  areaName?: string;
  assetId?: number;
  assetName?: string;
  createdBy?: string;
  clientRequestId?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  pagination?: {
    total: number;
    limit: number;
    offset: number;
  };
}

const WORK_DIVISION_FALLBACK_ID = 1;

async function currentUserId(): Promise<number | null> {
  const user = await AuthStorage.getUserData();
  return user?.id ?? null;
}

/** CanopyNet expects a full ISO date-time string; the form only collects a plain date. */
function toIsoDateTime(dateStr: string, endOfDay = false): string {
  if (!dateStr) return dateStr;
  if (dateStr.includes('T')) return dateStr;
  const time = endOfDay ? '23:59:59.999Z' : '08:00:00.000Z';
  return `${dateStr}T${time}`;
}

/** Read the backend's real error/message out of a failed response instead of a generic string. */
async function errorFromResponse(response: Response, fallback: string): Promise<Error> {
  try {
    const body = await parseApiJson<ApiResponse<unknown>>(response);
    return new Error(body?.error || body?.message || fallback);
  } catch {
    return new Error(fallback);
  }
}

type NameMaps = {
  blockNames?: Map<number, string>;
  areaNames?: Map<number, string>;
};

/** Map a real CanopyNet task object into the app's existing Task shape. */
function fromCanopyTask(
  ct: any,
  assignment?: { workerId: number | null; workerName: string | null },
  names?: NameMaps,
): Task {
  const blockId = ct?.blockId ?? null;
  const areaId = ct?.targetAreaId ?? null;
  return {
    id: Number(ct?.id),
    title: String(ct?.title || ''),
    description: String(ct?.workNature || ct?.type || ''),
    task_type: String(ct?.type || 'General Work'),
    task_subtype: ct?.workNature ? String(ct.workNature) : null,
    status: (ct?.status as Task['status']) || 'Pending',
    priority: 'Medium',
    assigned_to_id: assignment?.workerId ?? null,
    assigned_to_name: assignment?.workerName ?? null,
    start_date: ct?.startDate || '',
    end_date: ct?.endDate || '',
    progress: Number.isFinite(Number(ct?.progress)) ? Number(ct.progress) : 0,
    area_id: areaId,
    area_name: areaId != null ? names?.areaNames?.get(Number(areaId)) ?? null : null,
    asset_id: blockId,
    asset_name: blockId != null ? names?.blockNames?.get(Number(blockId)) ?? null : null,
    created_by: ct?.createdById != null ? String(ct.createdById) : '',
    created_at: ct?.createdAt || '',
    updated_at: ct?.updatedAt || '',
  };
}

type Assignment = { workerId: number | null; workerName: string | null };

// CanopyNet has no bulk task-worker-assignment listing endpoint, so fetchTasks()
// has to look up each task's assignment individually. Cache those lookups briefly
// so a refresh doesn't re-fire one request per task every time.
const ASSIGNMENT_CACHE_TTL_MS = 30 * 1000;
const assignmentCache = new Map<number, { assignment: Assignment; fetchedAt: number }>();

function setAssignmentCache(taskId: number, assignment: Assignment): void {
  assignmentCache.set(taskId, { assignment, fetchedAt: Date.now() });
}

function invalidateAssignmentCache(taskId: number): void {
  assignmentCache.delete(taskId);
}

// blockId->name, areaId->name and workerId->name are resolved from separate
// CanopyNet resources (bare tasks only carry the IDs) and change far less
// often than task assignments, so a longer-lived cache is fine here.
const REFERENCE_CACHE_TTL_MS = 5 * 60 * 1000;
let blockNameCache: { map: Map<number, string>; fetchedAt: number } | null = null;
let areaNameCache: { map: Map<number, string>; fetchedAt: number } | null = null;
let workerNameCache: { map: Map<number, string>; fetchedAt: number } | null = null;

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' ? (value as Record<string, any>) : {};
}

/**
 * blockId -> block name. CanopyNet has no single GET /api/blocks/{id} — the
 * app's `/api/canopynet/blocks` proxy already aggregates every phase's blocks
 * into one flat list (same source the create-task Phase/Block picker uses),
 * so reuse it here instead of re-implementing the phase/block fan-out.
 */
async function getBlockNameMap(): Promise<Map<number, string>> {
  if (blockNameCache && Date.now() - blockNameCache.fetchedAt < REFERENCE_CACHE_TTL_MS) {
    return blockNameCache.map;
  }
  try {
    const rawBlocks = await canopyNetAPI.getBlocks();
    const map = new Map<number, string>();
    (Array.isArray(rawBlocks) ? rawBlocks : []).forEach((b) => {
      const rec = asRecord(b);
      const id = Number(rec.id);
      if (Number.isFinite(id)) {
        map.set(id, String(rec.name ?? rec.blockname ?? rec.block_name ?? `Block ${id}`));
      }
    });
    blockNameCache = { map, fetchedAt: Date.now() };
    return map;
  } catch {
    return blockNameCache?.map ?? new Map();
  }
}

/** areaId -> area name, via CanopyNet's separate /api/areas resource. */
async function getAreaNameMap(): Promise<Map<number, string>> {
  if (areaNameCache && Date.now() - areaNameCache.fetchedAt < REFERENCE_CACHE_TTL_MS) {
    return areaNameCache.map;
  }
  try {
    const response = await fetch(AREAS_API, { headers: await getAuthHeaders() });
    const result = await parseApiJson<ApiResponse<any[]>>(response);
    const rows = Array.isArray(result?.data) ? result.data : [];
    const map = new Map<number, string>();
    rows.forEach((a) => {
      const rec = asRecord(a);
      const id = Number(rec.id);
      if (Number.isFinite(id)) map.set(id, String(rec.name ?? `Area ${id}`));
    });
    areaNameCache = { map, fetchedAt: Date.now() };
    return map;
  } catch {
    return areaNameCache?.map ?? new Map();
  }
}

/**
 * workerId -> worker name. CanopyNet's TaskWorkerAssignmentResponse only
 * returns { id, taskId, workerId } — no embedded name — so resolve it
 * against the worker list, same idea as the block/area maps above.
 */
async function getWorkerNameMap(): Promise<Map<number, string>> {
  if (workerNameCache && Date.now() - workerNameCache.fetchedAt < REFERENCE_CACHE_TTL_MS) {
    return workerNameCache.map;
  }
  try {
    const response = await fetchCanopyWorkers();
    const map = new Map<number, string>();
    (response.data ?? []).forEach((w) => {
      if (Number.isFinite(w.id)) map.set(w.id, w.name);
    });
    workerNameCache = { map, fetchedAt: Date.now() };
    return map;
  } catch {
    return workerNameCache?.map ?? new Map();
  }
}

/** Best-effort lookup of who a CanopyNet task is assigned to (separate junction resource). */
async function fetchAssignment(taskId: number): Promise<Assignment> {
  const cached = assignmentCache.get(taskId);
  if (cached && Date.now() - cached.fetchedAt < ASSIGNMENT_CACHE_TTL_MS) {
    return cached.assignment;
  }
  try {
    const response = await fetch(`${TASK_WORKERS_API}/task/${taskId}`, {
      headers: await getAuthHeaders(),
    });
    const result = await parseApiJson<ApiResponse<any[]>>(response);
    const rows = Array.isArray(result?.data) ? result.data : [];
    const first = rows[0];
    let assignment: Assignment = { workerId: null, workerName: null };
    if (first) {
      const workerId = first?.workerId ?? first?.worker_id ?? null;
      let workerName = first?.workerName ?? first?.worker_name ?? first?.name ?? null;
      // CanopyNet doesn't embed a name on the assignment record itself — resolve it.
      if (!workerName && workerId != null) {
        const workerNames = await getWorkerNameMap();
        workerName = workerNames.get(Number(workerId)) ?? null;
      }
      assignment = { workerId, workerName };
    }
    setAssignmentCache(taskId, assignment);
    return assignment;
  } catch {
    return { workerId: null, workerName: null };
  }
}

// ============ FETCH ALL TASKS ============
export const fetchTasks = async (_params?: {
  status?: string;
  priority?: string;
  area?: string;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<ApiResponse<Task[]>> => {
  try {
    const response = await fetch(TASKS_API, { headers: await getAuthHeaders() });
    if (!response.ok && response.status !== 304) {
      throw await errorFromResponse(response, 'Failed to fetch tasks');
    }
    const result = await parseApiJson<ApiResponse<any[]>>(response);
    const rawTasks = Array.isArray(result?.data) ? result.data : [];
    const [assignments, blockNames, areaNames] = await Promise.all([
      Promise.all(rawTasks.map((t) => fetchAssignment(Number(t?.id)))),
      getBlockNameMap(),
      getAreaNameMap(),
    ]);
    const tasks = rawTasks.map((t, i) =>
      fromCanopyTask(t, assignments[i], { blockNames, areaNames }),
    );
    return { success: true, data: tasks };
  } catch (error) {
    console.error('Fetch tasks error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// ============ FETCH SINGLE TASK ============
export const fetchTask = async (id: number): Promise<ApiResponse<Task>> => {
  try {
    const response = await fetch(`${TASKS_API}/${id}`, { headers: await getAuthHeaders() });
    if (!response.ok && response.status !== 304) {
      throw await errorFromResponse(response, 'Failed to fetch task');
    }
    const result = await parseApiJson<ApiResponse<any>>(response);
    if (!result?.data) return { success: false, error: 'Task not found' };
    const [assignment, blockNames, areaNames] = await Promise.all([
      fetchAssignment(id),
      getBlockNameMap(),
      getAreaNameMap(),
    ]);
    return { success: true, data: fromCanopyTask(result.data, assignment, { blockNames, areaNames }) };
  } catch (error) {
    console.error('Fetch task error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// ============ CREATE TASK ============
export const createTask = async (payload: CreateTaskPayload): Promise<ApiResponse<Task>> => {
  try {
    const userId = (await currentUserId()) ?? 0;
    const body = {
      title: payload.title,
      type: payload.taskType,
      workNature: payload.taskSubtype || payload.taskType,
      targetAreaId: null,
      blockId: payload.areaId ?? null,
      status: 'Pending',
      progress: 0,
      startDate: toIsoDateTime(payload.startDate),
      endDate: toIsoDateTime(payload.endDate, true),
      createdById: userId,
      workDivisionId: WORK_DIVISION_FALLBACK_ID,
    };

    const response = await fetch(TASKS_API, {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw await errorFromResponse(response, 'Failed to create task');
    }

    const result = await parseApiJson<ApiResponse<any>>(response);
    if (!result?.data) {
      return { success: false, error: result?.error || result?.message || 'Task creation failed' };
    }

    let assignment: Assignment = { workerId: null, workerName: null };
    if (payload.assignedToId) {
      try {
        await fetch(TASK_WORKERS_API, {
          method: 'POST',
          headers: await getAuthHeaders(),
          body: JSON.stringify({ taskId: result.data.id, workerId: payload.assignedToId }),
        });
        assignment = { workerId: payload.assignedToId, workerName: payload.assignedToName ?? null };
        setAssignmentCache(Number(result.data.id), assignment);
      } catch (assignError) {
        console.error('Assign worker to task error:', assignError);
      }
    }

    const [blockNames, areaNames] = await Promise.all([getBlockNameMap(), getAreaNameMap()]);
    return { success: true, data: fromCanopyTask(result.data, assignment, { blockNames, areaNames }) };
  } catch (error) {
    console.error('Create task error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// ============ UPDATE TASK ============
export const updateTask = async (
  id: number,
  payload: Partial<CreateTaskPayload>,
): Promise<ApiResponse<Task>> => {
  try {
    const body: Record<string, unknown> = {};
    if (payload.title !== undefined) body.title = payload.title;
    if (payload.taskType !== undefined) body.type = payload.taskType;
    if (payload.taskSubtype !== undefined) body.workNature = payload.taskSubtype;
    if (payload.areaId !== undefined) body.blockId = payload.areaId;
    if (payload.startDate !== undefined) body.startDate = toIsoDateTime(payload.startDate);
    if (payload.endDate !== undefined) body.endDate = toIsoDateTime(payload.endDate, true);

    const response = await fetch(`${TASKS_API}/${id}`, {
      method: 'PUT',
      headers: await getAuthHeaders(),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw await errorFromResponse(response, 'Failed to update task');
    }

    const result = await parseApiJson<ApiResponse<any>>(response);
    if (!result?.data) return { success: false, error: 'Task update failed' };
    const [assignment, blockNames, areaNames] = await Promise.all([
      fetchAssignment(id),
      getBlockNameMap(),
      getAreaNameMap(),
    ]);
    return { success: true, data: fromCanopyTask(result.data, assignment, { blockNames, areaNames }) };
  } catch (error) {
    console.error('Update task error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// ============ DELETE TASK ============
export const deleteTask = async (id: number): Promise<ApiResponse<void>> => {
  try {
    const response = await fetch(`${TASKS_API}/${id}`, {
      method: 'DELETE',
      headers: await getAuthHeaders(),
    });

    if (!response.ok) {
      throw await errorFromResponse(response, 'Failed to delete task');
    }

    invalidateAssignmentCache(id);
    return await parseApiJson(response);
  } catch (error) {
    console.error('Delete task error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// ============ UPDATE TASK STATUS ============
export const updateTaskStatus = async (
  id: number,
  status: 'Pending' | 'In Progress' | 'Completed' | 'Verified' | 'Cancelled',
  progress?: number,
): Promise<ApiResponse<Task>> => {
  try {
    const response = await fetch(`${TASKS_API}/${id}/status`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify({ status, progress }),
    });

    if (!response.ok) {
      throw await errorFromResponse(response, 'Failed to update task status');
    }

    const result = await parseApiJson<ApiResponse<any>>(response);
    if (!result?.data) return { success: false, error: 'Status update failed' };
    const [assignment, blockNames, areaNames] = await Promise.all([
      fetchAssignment(id),
      getBlockNameMap(),
      getAreaNameMap(),
    ]);
    return { success: true, data: fromCanopyTask(result.data, assignment, { blockNames, areaNames }) };
  } catch (error) {
    console.error('Update status error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// ============ FETCH TASK PHOTOS ============
// Task photos aren't part of the approved CanopyNet API surface — this app
// no longer has server-side photo storage for tasks.
export const fetchTaskPhotos = async (_taskId: number): Promise<ApiResponse<TaskPhoto[]>> => {
  return { success: true, data: [] };
};

// ============ GET RECOMMENDED WORKERS ============
// CanopyNet has no worker-recommendation endpoint — callers fall back to
// the plain worker list (see useCreateTaskForm.ts).
export const fetchRecommendedWorkers = async (
  _taskType?: string,
  _taskSubtype?: string,
): Promise<ApiResponse<Worker[]>> => {
  return { success: true, data: [] };
};

// ============ GET ALL WORKERS ============
export const fetchWorkers = async (): Promise<ApiResponse<Worker[]>> => {
  const response = await fetchCanopyWorkers();
  if (!response.success || !response.data) {
    return { success: false, error: response.error || 'Failed to fetch workers' };
  }
  const workers: Worker[] = response.data.map((w) => ({
    id: w.id,
    name: w.name,
    expertise: w.skills?.length ? w.skills : w.position ? [w.position] : [],
    availability: w.availability || w.status || 'Available',
    experience: undefined,
    suitability_score: 0,
    current_tasks: [],
    tasksCompleted: w.tasksCompleted ?? 0,
  }));
  return { success: true, data: workers };
};

// ============ GET ALL AREAS ============
// The task-creation form now selects Phase → Block (CanopyNet) directly;
// this remains only so older callers don't crash if invoked.
export const fetchAreas = async (): Promise<ApiResponse<Area[]>> => {
  return { success: true, data: [] };
};

// ============ GET ALL ASSETS ============
// Asset/equipment management has been removed from the app.
export const fetchAssets = async (): Promise<ApiResponse<Asset[]>> => {
  return { success: true, data: [] };
};
