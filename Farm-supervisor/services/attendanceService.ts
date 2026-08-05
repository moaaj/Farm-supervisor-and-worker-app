import { API_BASE_URL } from '@/config/api';
import { getAuthHeaders, parseApiJson } from '@/services/authenticatedFetch';

const ATTENDANCE_API = `${API_BASE_URL}/attendance`;

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}

export interface AttendanceRecord {
  id?: number;
  workerId?: number;
  clockIn?: string;
  clockOut?: string;
  date?: string;
  [key: string]: unknown;
}

export const clockIn = async (workerId: string | number): Promise<ApiResponse<AttendanceRecord>> => {
  try {
    const response = await fetch(`${ATTENDANCE_API}/clock-in`, {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify({ workerId }),
    });
    if (!response.ok && response.status !== 304) {
      const failed = await parseApiJson<ApiResponse<never>>(response).catch(() => null);
      throw new Error(failed?.error || failed?.message || 'Failed to clock in');
    }
    return await parseApiJson(response);
  } catch (error) {
    console.error('Clock in error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
};

export const clockOut = async (workerId: string | number): Promise<ApiResponse<AttendanceRecord>> => {
  try {
    const response = await fetch(`${ATTENDANCE_API}/clock-out`, {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify({ workerId }),
    });
    if (!response.ok && response.status !== 304) {
      const failed = await parseApiJson<ApiResponse<never>>(response).catch(() => null);
      throw new Error(failed?.error || failed?.message || 'Failed to clock out');
    }
    return await parseApiJson(response);
  } catch (error) {
    console.error('Clock out error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
};

export const fetchWorkerAttendance = async (
  workerId: string | number,
): Promise<ApiResponse<AttendanceRecord[]>> => {
  try {
    const response = await fetch(`${ATTENDANCE_API}/${workerId}`, { headers: await getAuthHeaders() });
    if (!response.ok && response.status !== 304) {
      throw new Error('Failed to fetch attendance history');
    }
    return await parseApiJson(response);
  } catch (error) {
    console.error('Fetch attendance error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
};
