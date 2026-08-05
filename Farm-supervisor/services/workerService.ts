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

export interface CreateWorkerPayload {
  name: string;
  email: string;
  phone?: string;
  position?: string;
  skills?: string;
  location?: string;
  remarks?: string;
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

// GET all workers
export const fetchWorkers = async (params?: {
  status?: string;
  availability?: string;
  location?: string;
}): Promise<ApiResponse<Worker[]>> => {
  try {
    const queryParams = new URLSearchParams();
    // Explicit role filter to prevent supervisor accounts from leaking into worker list.
    queryParams.append('role', 'worker');
    if (params?.status) queryParams.append('status', params.status);
    if (params?.availability) queryParams.append('availability', params.availability);
    if (params?.location) queryParams.append('location', params.location);

    const url = queryParams.toString() ? `${WORKERS_API}?${queryParams}` : WORKERS_API;
    const response = await fetch(url);

    if (!response.ok && response.status !== 304) {
      throw new Error('Failed to fetch workers');
    }

    return await parseApiJson(response);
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
    const response = await fetch(`${WORKERS_API}/${id}`);

    if (!response.ok && response.status !== 304) {
      throw new Error('Failed to fetch worker');
    }

    return await parseApiJson(response);
  } catch (error) {
    console.error('Fetch worker error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

// CREATE worker
export const createWorker = async (payload: CreateWorkerPayload): Promise<ApiResponse<Worker>> => {
  try {
    const response = await fetch(WORKERS_API, {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });

    if (!response.ok && response.status !== 304) {
      throw new Error('Failed to create worker');
    }

    return await parseApiJson(response);
  } catch (error) {
    console.error('Create worker error:', error);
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
      throw new Error('Failed to update worker');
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
      throw new Error('Failed to delete worker');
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

