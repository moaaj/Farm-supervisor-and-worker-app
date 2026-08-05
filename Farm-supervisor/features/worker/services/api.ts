/**
 * API Service for Palm Oil Worker App
 * Connects to the Node.js/Express backend
 */

import { loginWithBackend } from '@/features/worker/services/auth/authService';
import { ApiError, apiRequest, setClientToken } from '@/features/worker/services/http/apiClient';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

let authToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;
let lastHealthCheckAt = 0;
let lastHealthOk = false;

const DEFAULT_TASK_PAGE_SIZE = 50;
const MAX_TASK_PAGE_SIZE = 100;

export const setAuthToken = (token: string | null) => {
  authToken = token;
  setClientToken(token);
};

export const getAuthToken = () => authToken;
export const setUnauthorizedHandler = (handler: (() => void) | null) => {
  unauthorizedHandler = handler;
};

const apiCall = async (endpoint: string, options: RequestInit = {}): Promise<any> => {
  let body: unknown = options.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = undefined;
    }
  }

  const { body: _unusedBody, ...rest } = options as RequestInit & { body?: unknown };
  try {
    return await apiRequest(endpoint, {
      ...rest,
      body,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      setAuthToken(null);
      unauthorizedHandler?.();
    }
    throw error;
  }
};

async function imageUriToBase64(photoUri: string): Promise<string> {
  if (photoUri.startsWith('data:')) return photoUri;

  if (Platform.OS === 'web') {
    const response = await fetch(photoUri);
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image for upload'));
      reader.readAsDataURL(blob);
    });
  }

  const base64 = await FileSystem.readAsStringAsync(photoUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const ext = photoUri.split('.').pop()?.toLowerCase() || 'jpeg';
  const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
  return `data:${mime};base64,${base64}`;
}

type TaskListParams = {
  status?: string;
  category?: string;
  workerId?: string;
  page?: number;
  limit?: number;
  fetchAll?: boolean;
};

type PhotoListParams = {
  page?: number;
  limit?: number;
};

// ============ AUTH API (optional helpers; AuthContext talks directly to /workers) ============
export const authAPI = {
  login: async (email: string, password: string) => {
    return loginWithBackend({ username: email, password });
  },

  register: async (userData: {
    name: string;
    email: string;
    password: string;
    phone?: string;
  }) => {
    return apiCall('/workers', {
      method: 'POST',
      body: JSON.stringify({
        name: userData.name,
        email: userData.email,
        phone: userData.phone,
        position: 'Field Worker',
        skills: '',
        location: '',
        remarks: '',
        password: userData.password,
      }),
    });
  },

  logout: async () => {
    setAuthToken(null);
  },

  getProfile: () => Promise.resolve(null),
};

// ============ TASKS API ============
export const tasksAPI = {
  getAll: (params?: { status?: string; category?: string; page?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.append('status', params.status);
    if (params?.category) sp.append('category', params.category);
    if (params?.page) sp.append('page', String(params.page));
    sp.append('limit', String(params?.limit ?? DEFAULT_TASK_PAGE_SIZE));
    const query = sp.toString() ? `?${sp.toString()}` : '';
    return apiCall(`/tasks${query}`);
  },

  getById: (id: string) => apiCall(`/tasks/${id}`),

  create: (taskData: {
    title: string;
    description?: string;
    category: string;
    priority?: string;
    assigned_to?: string;
    location_id?: string;
    due_date?: string;
    estimated_hours?: number;
  }) => apiCall('/tasks', {
    method: 'POST',
    body: JSON.stringify(taskData),
  }),

  update: (id: string, updates: {
    status?: string;
    progress?: number;
    actual_hours?: number;
  }) => apiCall(`/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  }),

  delete: (id: string) => apiCall(`/tasks/${id}`, { method: 'DELETE' }),
};

// ============ PHOTOS API ============
export const photosAPI = {
  /** POST /api/tasks/:id/photos — JSON body with base64 imageUri (Farm-supervisor backend). */
  upload: async (
    photoUri: string,
    taskId: string,
    caption?: string,
    latitude?: number,
    longitude?: number,
    options?: {
      workerId?: string;
      workerName?: string;
      aiResult?: { verified?: boolean; confidence?: number };
      gpsVerified?: boolean;
      gpsDistance?: number | null;
    },
  ) => {
    const imageUri = await imageUriToBase64(photoUri);
    const hasGps = latitude !== undefined && longitude !== undefined;

    return apiCall(`/tasks/${taskId}/photos`, {
      method: 'POST',
      body: JSON.stringify({
        imageUri,
        caption: caption || '',
        workerId: options?.workerId ?? null,
        workerName: options?.workerName ?? null,
        aiResult: options?.aiResult,
        gpsVerified: options?.gpsVerified ?? (hasGps ? true : undefined),
        gpsDistance: options?.gpsDistance ?? undefined,
      }),
    });
  },

  getByTask: (taskId: string, params?: PhotoListParams) => {
    const sp = new URLSearchParams();
    if (params?.page) sp.append('page', String(params.page));
    sp.append('limit', String(params?.limit ?? 20));
    const query = sp.toString() ? `?${sp.toString()}` : '';
    return apiCall(`/tasks/${taskId}/photos${query}`);
  },

  getByWorker: (workerId: string, params?: PhotoListParams) => {
    const sp = new URLSearchParams();
    if (params?.page) sp.append('page', String(params.page));
    sp.append('limit', String(params?.limit ?? 20));
    const query = sp.toString() ? `?${sp.toString()}` : '';
    return apiCall(`/workers/${workerId}/photos${query}`);
  },

  getById: (id: string) => apiCall(`/photos/${id}`),
};

// ============ LOCATIONS API ============
export const locationsAPI = {
  getAll: () => apiCall('/locations'),
  getById: (id: string) => apiCall(`/locations/${id}`),
};

// ============ AI API ============
export const aiAPI = {
  verifyWork: async (imageBase64: string, photoId?: string) => {
    return apiCall('/ai/verify-work', {
      method: 'POST',
      body: JSON.stringify({
        image_base64: imageBase64,
        photo_id: photoId,
      }),
    });
  },

  detectDisease: async (imageBase64: string, locationId?: string) => {
    return apiCall('/ai/detect-disease', {
      method: 'POST',
      body: JSON.stringify({
        image_base64: imageBase64,
        location_id: locationId,
      }),
    });
  },

  verifyGPS: async (taskId: string, latitude: number, longitude: number) => {
    return apiCall('/ai/verify-gps', {
      method: 'POST',
      body: JSON.stringify({
        task_id: taskId,
        actual_latitude: latitude,
        actual_longitude: longitude,
      }),
    });
  },

  getDiseaseHistory: (params?: { location_id?: string; days?: number }) => {
    const query = params ? `?${new URLSearchParams(params as any)}` : '';
    return apiCall(`/ai/disease-history${query}`);
  },
};

// ============ CHATBOT API ============
export const chatbotAPI = {
  sendMessage: async (message: string, context?: any) => {
    return apiCall('/chatbot/message', {
      method: 'POST',
      body: JSON.stringify({ message, context }),
    });
  },

  getHistory: (limit?: number) => {
    const query = limit ? `?limit=${limit}` : '';
    return apiCall(`/chatbot/history${query}`);
  },

  clearHistory: () => apiCall('/chatbot/history', { method: 'DELETE' }),

  getQuickActions: () => apiCall('/chatbot/quick-actions'),
};

// ============ WORKERS API ============
export const workersAPI = {
  getAll: () => apiCall('/workers'),
  getById: (id: string) => apiCall(`/workers/${id}`),
  getStats: (id: string, days?: number) => {
    const query = days ? `?days=${days}` : '';
    return apiCall(`/workers/${id}/stats${query}`);
  },
  getTasks: (id: string, status?: string) => {
    const query = status ? `?status=${status}` : '';
    return apiCall(`/workers/${id}/tasks${query}`);
  },
  updateStatus: (id: string, status: 'online' | 'offline' | 'busy') => {
    return apiCall(`/workers/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
};

// ============ JOBS API (backed by Farm-supervisor /api/tasks – worker sees tasks assigned_to_id=workerId) ============
export const jobsAPI = {
  /** Get tasks for the current worker. Pass workerId so backend filters by assigned_to_id. */
  getAll: async (params?: TaskListParams) => {
    const pageSize = Math.min(
      params?.limit ?? DEFAULT_TASK_PAGE_SIZE,
      MAX_TASK_PAGE_SIZE,
    );

    const fetchPage = async (page: number) => {
      const sp = new URLSearchParams();
      if (params?.status) sp.append('status', params.status);
      if (params?.category) sp.append('category', params.category);
      if (params?.workerId) sp.append('workerId', params.workerId);
      sp.append('page', String(page));
      sp.append('limit', String(pageSize));
      const query = sp.toString() ? `?${sp.toString()}` : '';
      return apiCall(`/tasks${query}`);
    };

    const first = await fetchPage(params?.page ?? 1);
    const firstData = Array.isArray(first?.data) ? first.data : [];

    if (!params?.fetchAll) {
      return firstData;
    }

    const totalPages = Number(first?.totalPages) || 1;
    if (totalPages <= 1) {
      return firstData;
    }

    const rest = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, i) => fetchPage(i + 2)),
    );
    const combined = [...firstData];
    for (const pageRes of rest) {
      const rows = Array.isArray(pageRes?.data) ? pageRes.data : [];
      combined.push(...rows);
    }
    return combined;
  },
  getById: async (id: string) => {
    const res = await apiCall(`/tasks/${id}`);
    return res?.data ?? res;
  },

  /** Update task status/progress for a given task id. Status must use backend's casing. workerId is required by the backend. */
  updateStatus: async (
    id: string,
    status: 'Pending' | 'In Progress' | 'Completed' | 'Cancelled',
    progress?: number,
    workerId?: string | number | null,
  ) => {
    const res = await apiCall(`/tasks/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, progress, workerId }),
    });
    return res?.data ?? res;
  },
};

// Health check
export const healthCheck = () => apiRequest('/health', { auth: false });

export const ensureBackendHealthy = async (maxAgeMs = 10000): Promise<boolean> => {
  const now = Date.now();
  if (now - lastHealthCheckAt < maxAgeMs) return lastHealthOk;
  try {
    await healthCheck();
    lastHealthOk = true;
    lastHealthCheckAt = now;
    return true;
  } catch {
    lastHealthOk = false;
    lastHealthCheckAt = now;
    return false;
  }
};

export default {
  auth: authAPI,
  tasks: tasksAPI,
  jobs: jobsAPI,
  photos: photosAPI,
  locations: locationsAPI,
  ai: aiAPI,
  chatbot: chatbotAPI,
  workers: workersAPI,
  healthCheck,
};
