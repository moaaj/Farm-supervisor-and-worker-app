import { DEFAULT_HEADERS } from '@/config/api';
import { AuthStorage } from '@/utils/storage';

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
};

/** Headers for supervisor mutations that require JWT (task delete, user CRUD). */
export async function getAuthHeaders(
  extra: Record<string, string> = {},
): Promise<Record<string, string>> {
  const token = await AuthStorage.getToken();
  const headers: Record<string, string> = {
    ...DEFAULT_HEADERS,
    ...NO_CACHE_HEADERS,
    ...extra,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

/**
 * Parse JSON safely. Devices (Android OkHttp) can return an empty body on a
 * 304 or a briefly-aborted request, which makes response.json() throw
 * "JSON Parse error: Unexpected end of input". This returns a safe empty
 * result instead of throwing in that case.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function parseApiJson<T = any>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    if (response.ok || response.status === 304) {
      return { success: true, data: [] } as T;
    }
    throw new Error(`Request failed (${response.status})`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Invalid JSON response (${response.status})`);
  }
}
