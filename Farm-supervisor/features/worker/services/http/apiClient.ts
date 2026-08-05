import { API_BASE_URL } from '@/features/worker/constants/config';
import { getToken } from '@/features/worker/services/auth/tokenStorage';

export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  auth?: boolean;
  timeoutMs?: number;
  disableTimeout?: boolean;
};

let memoryToken: string | null = null;
const DEFAULT_TIMEOUT_MS = 12000;
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);

export function setClientToken(token: string | null): void {
  memoryToken = token;
}

async function parseResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? '';
  // Read as text first so empty bodies (304 / no content) don't throw
  // "JSON Parse error: Unexpected end of input".
  const text = await response.text();
  if (!text) {
    return contentType.includes('application/json') ? {} : '';
  }
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return text;
}

function isDev(): boolean {
  return typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';
}

function withTimeout(signal: AbortSignal | null | undefined, timeoutMs: number): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) {
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => clearTimeout(timer),
  };
}

function normalizeErrorMessage(status: number, payload: unknown): string {
  const textPayload = typeof payload === 'string' ? payload : undefined;
  const obj = (payload as { message?: string; error?: string; details?: string } | null) ?? null;
  if (textPayload && textPayload.trim()) return textPayload;
  if (obj?.message) return obj.message;
  if (obj?.error) return obj.error;
  if (obj?.details) return obj.details;
  if (status === 0) return 'Network request failed. Check your API URL and internet connection.';
  if (status === 401) return 'Your session expired. Please log in again.';
  if (status === 403) return 'You do not have permission for this action.';
  if (status === 404) return 'Requested resource was not found.';
  return `Request failed with status ${status}`;
}

export async function apiRequest<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { auth = true, headers, body, timeoutMs, disableTimeout = false, ...rest } = options;
  const token = auth ? (memoryToken ?? (await getToken())) : null;

  const finalHeaders: Record<string, string> = {
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(headers as Record<string, string> | undefined),
  };

  if (token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }

  const method = (rest.method || 'GET').toUpperCase();
  const maxAttempts = method !== 'GET' ? 1 : 2;
  const shouldUseTimeout = !disableTimeout && method === 'GET';
  const effectiveTimeoutMs = timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let attempt = 0;
  let lastError: unknown;

  while (attempt < maxAttempts) {
    attempt += 1;
    const timeout = shouldUseTimeout
      ? withTimeout(rest.signal ?? null, effectiveTimeoutMs)
      : null;
    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...rest,
        signal: timeout?.signal,
        headers: finalHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
      });

      const payload = await parseResponse(response);
      if (!response.ok) {
        const message = normalizeErrorMessage(response.status, payload);
        if (attempt < maxAttempts && RETRYABLE_STATUS.has(response.status)) {
          await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
          continue;
        }
        throw new ApiError(message, response.status, payload);
      }
      return payload as T;
    } catch (error) {
      lastError = error;
      const isAbort = error instanceof Error && /aborted|timeout/i.test(error.message);
      if (attempt < maxAttempts && (isAbort || error instanceof TypeError)) {
        await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
        continue;
      }
      if (error instanceof ApiError) throw error;
      const message = isAbort
        ? 'Request timed out. Please check backend connectivity and try again.'
        : 'Network request failed. Check your API URL and internet connection.';
      throw new ApiError(message, 0, { cause: String(error) });
    } finally {
      timeout?.cleanup();
    }
  }

  throw new ApiError('Request failed unexpectedly.', 0, { cause: String(lastError) });
}

export async function apiUpload<T>(endpoint: string, formData: FormData): Promise<T> {
  const token = memoryToken ?? (await getToken());
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const timeout = withTimeout(null, DEFAULT_TIMEOUT_MS + 5000);
  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: 'POST',
      headers,
      signal: timeout.signal,
      body: formData,
    });

    const payload = await parseResponse(response);
    if (!response.ok) {
      throw new ApiError(normalizeErrorMessage(response.status, payload), response.status, payload);
    }
    if (isDev()) {
      // eslint-disable-next-line no-console
      console.debug('[apiUpload] success', endpoint);
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const isAbort = error instanceof Error && /aborted|timeout/i.test(error.message);
    throw new ApiError(
      isAbort ? 'Upload timed out. Please retry on stable network.' : 'Upload failed due to network error.',
      0,
      { cause: String(error) },
    );
  } finally {
    timeout.cleanup();
  }
}
