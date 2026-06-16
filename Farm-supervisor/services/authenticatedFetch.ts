import { DEFAULT_HEADERS } from '@/config/api';
import { AuthStorage } from '@/utils/storage';

/** Headers for supervisor mutations that require JWT (task delete, user CRUD). */
export async function getAuthHeaders(
  extra: Record<string, string> = {},
): Promise<Record<string, string>> {
  const token = await AuthStorage.getToken();
  const headers: Record<string, string> = {
    ...DEFAULT_HEADERS,
    ...extra,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}
