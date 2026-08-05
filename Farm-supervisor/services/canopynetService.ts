/**
 * CanopyNet API client — calls Farm Supervisor proxy at /api/canopynet/*
 * Backend injects CanopyNet JWT when CANOPYNET_EMAIL/PASSWORD are configured.
 */

import { getApiUrl } from '@/config/api';
import {
  extractCanopyToken,
  getCanopyTokenSync,
  hydrateCanopyAuth,
  setCanopyAuth,
  type CanopyUser,
} from '@/services/canopynetAuth';

const CANOPYNET_PREFIX = '/canopynet';

export interface CanopyNetResponse<T = unknown> {
  success?: boolean;
  error?: string;
  data?: T;
  [key: string]: unknown;
}

type CanopyNetRequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  /** When true, backend attaches CanopyNet JWT (server-side). */
  auth?: boolean;
};

async function parseJson<T>(response: Response): Promise<T> {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return response.json() as Promise<T>;
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

export async function canopyNetRequest<T = unknown>(
  path: string,
  options: CanopyNetRequestOptions = {},
): Promise<T> {
  await hydrateCanopyAuth();
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const url = getApiUrl(`${CANOPYNET_PREFIX}${normalized}`);
  const { body, auth = true, ...rest } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    ...(options.headers as Record<string, string> | undefined),
  };
  const clientToken = getCanopyTokenSync();
  if (clientToken) {
    // User is signed into CanopyNet — always use their token.
    headers['X-CanopyNet-Token'] = clientToken;
  } else if (auth) {
    // Fall back to the backend's server credentials.
    headers['X-CanopyNet-Auth'] = '1';
  }

  const response = await fetch(url, {
    ...rest,
    headers,
    body:
      body !== undefined
        ? typeof body === 'string'
          ? body
          : JSON.stringify(body)
        : undefined,
  });

  const payload = await parseJson<T & { error?: string }>(response);
  if (!response.ok) {
    const message =
      (payload as { error?: string })?.error ||
      `CanopyNet request failed (${response.status})`;
    throw new Error(message);
  }
  return payload;
}

export const canopyNetAPI = {
  getCatalog: () => canopyNetRequest('/', { auth: false }),

  register: (body: Record<string, unknown>) =>
    canopyNetRequest('/auth/register', { method: 'POST', body, auth: false }),
  login: (body: Record<string, unknown>) =>
    canopyNetRequest('/auth/login', { method: 'POST', body, auth: false }),
  workerLogin: (body: Record<string, unknown>) =>
    canopyNetRequest('/auth/worker/login', { method: 'POST', body, auth: false }),

  /**
   * Sign into CanopyNet with the user's own credentials, persist the JWT,
   * and use it for all subsequent CanopyNet requests.
   */
  signIn: async (
    username: string,
    password: string,
  ): Promise<{ success: boolean; user?: CanopyUser | null; message?: string }> => {
    const res = await canopyNetRequest<Record<string, unknown>>('/auth/login', {
      method: 'POST',
      body: { username, password },
      auth: false,
    });
    const token = extractCanopyToken(res);
    if (!token) {
      const message =
        (typeof res?.message === 'string' && res.message) || 'CanopyNet login failed';
      return { success: false, message };
    }
    const user = (res?.user as CanopyUser | undefined) ?? null;
    await setCanopyAuth(token, user);
    return { success: true, user };
  },

  getAssets: () => canopyNetRequest('/assets'),
  getUnassignedAssets: () => canopyNetRequest('/assets/unassigned'),
  createAsset: (body: Record<string, unknown>) =>
    canopyNetRequest('/assets', { method: 'POST', body }),
  updateAsset: (id: string | number, body: Record<string, unknown>) =>
    canopyNetRequest(`/assets/${id}`, { method: 'PUT', body }),
  deleteAsset: (id: string | number) =>
    canopyNetRequest(`/assets/${id}`, { method: 'DELETE' }),
  assignAssetGps: (id: string | number, body: Record<string, unknown>) =>
    canopyNetRequest(`/assets/${id}/assign_gps`, { method: 'POST', body }),
  getAssetHistory: (id: string | number) =>
    canopyNetRequest(`/assets/${id}/history`),
  getGps: () => canopyNetRequest('/gps', { auth: false }),
  getUnassignedGps: () => canopyNetRequest('/gps/unassigned'),

  getWorkers: () => canopyNetRequest('/workers'),
  getWorker: (id: string | number) => canopyNetRequest(`/workers/${id}`),
  clockIn: (body: Record<string, unknown>) =>
    canopyNetRequest('/attendance/clock-in', { method: 'POST', body }),
  clockOut: (body: Record<string, unknown>) =>
    canopyNetRequest('/attendance/clock-out', { method: 'POST', body }),
  getDailyAttendance: (params?: { date?: string; workerId?: string | number }) => {
    const q = new URLSearchParams();
    const date = params?.date ?? new Date().toISOString().slice(0, 10);
    q.set('date', date);
    if (params?.workerId != null) q.set('worker_id', String(params.workerId));
    return canopyNetRequest(`/attendance/daily?${q.toString()}`);
  },
  getWorkerAttendance: (workerId: string | number) =>
    canopyNetRequest(`/attendance/${workerId}`),

  getTasks: () => canopyNetRequest('/tasks'),
  getWorkDivisions: () => canopyNetRequest('/work-divisions'),
  getBlockWorkers: () => canopyNetRequest('/block-workers'),
  getTaskAssignedWorkers: () => canopyNetRequest('/task-assigned-workers'),
  getTaskAssignedAssets: () => canopyNetRequest('/task-assigned-assets'),

  getPhases: () => canopyNetRequest('/phases'),
  createPhase: (body: Record<string, unknown>) =>
    canopyNetRequest('/phases', { method: 'POST', body }),
  updatePhase: (id: string | number, body: Record<string, unknown>) =>
    canopyNetRequest(`/phases/${id}`, { method: 'PUT', body }),
  deletePhase: (id: string | number) =>
    canopyNetRequest(`/phases/${id}`, { method: 'DELETE' }),
  getBlocks: () => canopyNetRequest('/blocks', { auth: false }),
  getTrees: () => canopyNetRequest('/trees', { auth: false }),
  getLogs: () => canopyNetRequest('/logs', { auth: false }),

  getUgvOperations: () => canopyNetRequest('/ugv-operations', { auth: false }),
  getUgv: () => canopyNetRequest('/ugv', { auth: false }),
  getUgvPaths: () => canopyNetRequest('/ugvpaths', { auth: false }),
  getUgvPathDates: (ugvId: string | number) =>
    canopyNetRequest(`/ugvpaths/${ugvId}/dates`, { auth: false }),
  getUgvPathByDate: (ugvId: string | number, date: string) =>
    canopyNetRequest(`/ugvpaths/${ugvId}/${date}`, { auth: false }),

  getAnalyticsDashboard: () =>
    canopyNetRequest('/analytics/dashboard', { auth: false }),
  getMeshNodes: () => canopyNetRequest('/mesh/nodes'),
  getMeshNode: (id: string | number) => canopyNetRequest(`/mesh/nodes/${id}`),
  getVoltage: () => canopyNetRequest('/voltage', { auth: false }),
  getVoltageByPole: (poleId: string | number) =>
    canopyNetRequest(`/voltage/${poleId}`, { auth: false }),
  getVoltageStatusLogs: () => canopyNetRequest('/voltage/status-logs'),
  getLoraData: () => canopyNetRequest('/lora/data', { auth: false }),
  loraClick: (body: Record<string, unknown>) =>
    canopyNetRequest('/lora/click', { method: 'POST', body, auth: false }),
  getDevices: () => canopyNetRequest('/devices', { auth: false }),

  getWeather: () => canopyNetRequest('/weather', { auth: false }),
  getWeatherLogs: () => canopyNetRequest('/weather/logs'),
};

export default canopyNetAPI;
