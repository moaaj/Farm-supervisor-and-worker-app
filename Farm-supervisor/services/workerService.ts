import { API_BASE_URL } from '@/config/api';
import { getAuthHeaders, parseApiJson } from '@/services/authenticatedFetch';

const WORKERS_API = `${API_BASE_URL}/workers`;

export interface Worker {
  id: number;
  name: string;
  email: string;
  phone: string;
  position: string;
  skills: string[];
  location: string;
  remarks: string;
  status: string;
  availability: string;
  hoursWorked: number;
  tasksCompleted: number;
  currentTasks: number;
  joinDate: string;
  rating: number;
  department?: string;
  lastActive?: string;
}

export interface UpdateWorkerPayload {
  name?: string;
  email?: string;
  phone?: string;
  position?: string;
  skills?: string | string[];
  location?: string;
  remarks?: string;
  status?: string;
  availability?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  total?: number;
}

export interface WorkerRecommendation {
  workerId: number;
  workerName: string;
  score: number;
  explanation: string;
  factors: {
    skillMatch: number;
    similarTaskPerformance: number;
    completionRate: number;
    reliability: number;
    workloadBalance: number;
  };
}

export interface RecommendationResponse {
  taskType: string | null;
  area: string | null;
  recommendations: WorkerRecommendation[];
  totalWorkersEvaluated: number;
  cached: boolean;
  latencyMs: number;
}

export interface RecommendationSelectionPayload {
  recommendationId: string;
  selectedWorkerId: number;
  taskId?: number;
}

export interface RecommendationFeedbackPayload {
  recommendationId: string;
  useful: boolean;
  note?: string;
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

/** Map a real CanopyNet worker object into the app's existing Worker shape. */
function fromCanopyWorker(w: any): Worker {
  return {
    id: Number(w?.id),
    name: String(w?.name || ''),
    email: String(w?.email || ''),
    phone: String(w?.phone || ''),
    position: String(w?.position || w?.workDivision || ''),
    skills: w?.workDivision ? [String(w.workDivision)] : [],
    location: w?.blockNo != null ? `Block ${w.blockNo}` : '',
    remarks: '',
    status: String(w?.status || 'Active'),
    availability: String(w?.status || 'Active') === 'Active' ? 'Available' : String(w?.status || ''),
    hoursWorked: 0,
    tasksCompleted: 0,
    currentTasks: Number.isFinite(Number(w?.taskNo)) ? Number(w.taskNo) : 0,
    joinDate: '',
    rating: 0,
    lastActive: w?.lastUpdate || undefined,
  };
}

// GET all workers
export const fetchWorkers = async (params?: {
  status?: string;
  availability?: string;
  location?: string;
  role?: string;
}): Promise<ApiResponse<Worker[]>> => {
  try {
    const response = await fetch(WORKERS_API, { headers: await getAuthHeaders() });

    if (!response.ok && response.status !== 304) {
      throw await errorFromResponse(response, 'Failed to fetch workers');
    }

    const result = await parseApiJson<ApiResponse<any[]>>(response);
    let raw = Array.isArray(result?.data) ? result.data : [];

    // CanopyNet's /api/workers may include non-worker roles; filter client-side
    // since the proxy passes the raw list through untouched.
    const role = params?.role ?? 'worker';
    if (role) {
      raw = raw.filter((w) => !w?.role || String(w.role).toLowerCase().includes(role));
    }

    const workers = raw.map(fromCanopyWorker);
    return { success: true, data: workers };
  } catch (error) {
    console.error('Fetch workers error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// GET worker by ID
export const fetchWorker = async (id: number): Promise<ApiResponse<Worker>> => {
  try {
    const response = await fetch(`${WORKERS_API}/${id}`, { headers: await getAuthHeaders() });

    if (!response.ok && response.status !== 304) {
      throw await errorFromResponse(response, 'Failed to fetch worker');
    }

    const result = await parseApiJson<ApiResponse<any>>(response);
    if (!result?.data) return { success: false, error: 'Worker not found' };
    return { success: true, data: fromCanopyWorker(result.data) };
  } catch (error) {
    console.error('Fetch worker error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// UPDATE worker
export const updateWorker = async (id: number, payload: UpdateWorkerPayload): Promise<ApiResponse<Worker>> => {
  try {
    const response = await fetch(`${WORKERS_API}/${id}`, {
      method: 'PUT',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });

    if (!response.ok && response.status !== 304) {
      throw await errorFromResponse(response, 'Failed to update worker');
    }

    return await parseApiJson(response);
  } catch (error) {
    console.error('Update worker error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// DELETE worker
export const deleteWorker = async (id: number): Promise<ApiResponse<void>> => {
  try {
    const response = await fetch(`${WORKERS_API}/${id}`, {
      method: 'DELETE',
      headers: await getAuthHeaders(),
    });

    if (!response.ok && response.status !== 304) {
      throw await errorFromResponse(response, 'Failed to delete worker');
    }

    return await parseApiJson(response);
  } catch (error) {
    console.error('Delete worker error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

export const fetchRecommendedWorkers = async (params: {
  taskType: string;
  area?: string;
  topK?: number;
}): Promise<ApiResponse<RecommendationResponse>> => {
  try {
    const query = new URLSearchParams();
    query.set('taskType', params.taskType);
    if (params.area) query.set('area', params.area);
    if (params.topK) query.set('topK', String(params.topK));
    const response = await fetch(`${API_BASE_URL}/recommend-workers?${query.toString()}`);
    if (!response.ok && response.status !== 304) {
      throw new Error('Failed to fetch recommendations');
    }
    return await parseApiJson(response);
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

export const logRecommendationSelection = async (
  payload: RecommendationSelectionPayload
): Promise<ApiResponse<{ message: string }>> => {
  try {
    const response = await fetch(`${API_BASE_URL}/recommend-workers/selection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error('Failed to log recommendation selection');
    return await parseApiJson(response);
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
};

export const submitRecommendationFeedback = async (
  payload: RecommendationFeedbackPayload
): Promise<ApiResponse<{ message: string }>> => {
  try {
    const response = await fetch(`${API_BASE_URL}/recommend-workers/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error('Failed to save recommendation feedback');
    return await parseApiJson(response);
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
};

