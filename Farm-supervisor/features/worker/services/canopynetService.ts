/**
 * CanopyNet API — worker app client via shared backend proxy /api/canopynet/*
 */

import { apiRequest } from '@/features/worker/services/http/apiClient';
import {
  extractCanopyToken,
  getCanopyTokenSync,
  hydrateCanopyAuth,
  setCanopyAuth,
  type CanopyUser,
} from '@/features/worker/services/canopynetAuth';

const PREFIX = '/canopynet';

export async function canopyNetRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    auth?: boolean;
  } = {},
): Promise<T> {
  await hydrateCanopyAuth();
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const useAuth = options.auth ?? true;
  const clientToken = getCanopyTokenSync();
  let headers: Record<string, string> | undefined;
  if (clientToken) {
    headers = { 'X-CanopyNet-Token': clientToken };
  } else if (useAuth) {
    headers = { 'X-CanopyNet-Auth': '1' };
  }
  return apiRequest<T>(`${PREFIX}${normalized}`, {
    method: options.method || 'GET',
    body: options.body,
    auth: false,
    headers,
  });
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
   * Sign into CanopyNet with the user's own credentials and persist the JWT
   * for all subsequent CanopyNet requests.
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
