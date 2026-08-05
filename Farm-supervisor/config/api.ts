import Constants from "expo-constants";
import { Platform } from "react-native";

const PROD_FALLBACK_API = "https://api.example.com/api";
const PROD_FALLBACK_SOCKET = "https://api.example.com";
const DEV_FALLBACK_API = "http://127.0.0.1:3001/api";
const DEV_FALLBACK_SOCKET = "http://127.0.0.1:3001";

const BACKEND_PORT = 3001;

/**
 * On a physical device, 127.0.0.1 is the phone itself — use the same LAN host Expo uses for Metro.
 */
function inferDevHostFromExpo(): string | null {
  if (!__DEV__) return null;
  if (Platform.OS === "web") return null;

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(":")[0]?.trim();
    if (host && !/^localhost$/i.test(host) && host !== "127.0.0.1") {
      return host;
    }
  }

  const debuggerHost = Constants.expoGoConfig?.debuggerHost;
  if (debuggerHost && typeof debuggerHost === "string") {
    const host = debuggerHost.split(":")[0]?.trim();
    if (host && !/^localhost$/i.test(host) && host !== "127.0.0.1") {
      return host;
    }
  }

  return null;
}

const inferredDevHost = inferDevHostFromExpo();
const DEV_INFERRED_API =
  inferredDevHost != null ? `http://${inferredDevHost}:${BACKEND_PORT}/api` : "";
const DEV_INFERRED_SOCKET =
  inferredDevHost != null ? `http://${inferredDevHost}:${BACKEND_PORT}` : "";

function normalizeApiUrl(raw: string): string {
  const clean = String(raw || "").trim().replace(/\/+$/, "");
  if (!clean) return "";
  return /\/api$/i.test(clean) ? clean : `${clean}/api`;
}

function normalizeSocketUrl(raw: string): string {
  const clean = String(raw || "").trim().replace(/\/+$/, "");
  if (!clean) return "";
  return clean.replace(/\/api$/i, "");
}

function isLikelyLocalHost(url: string): boolean {
  return /(localhost|127\.0\.0\.1|192\.168\.|10\.)/i.test(url);
}

/**
 * Catches the unfilled `https://api.example.com` placeholder that ships in
 * both PROD_FALLBACK_API and eas.json's preview/production env blocks. This
 * domain is a valid-looking HTTPS URL (so it wouldn't match isLikelyLocalHost)
 * but will never resolve to a real backend — without this check a release
 * build shipped without a real EXPO_PUBLIC_API_URL fails silently as a
 * generic "service unavailable" error instead of a configuration error.
 */
function isPlaceholderHost(url: string): boolean {
  return /(^|\/\/)(api\.)?example\.com/i.test(url);
}

const envApi = normalizeApiUrl(process.env.EXPO_PUBLIC_API_URL || "");
const envSocket = normalizeSocketUrl(process.env.EXPO_PUBLIC_SOCKET_URL || "");
const fallbackApi = __DEV__ ? DEV_FALLBACK_API : PROD_FALLBACK_API;
const fallbackSocket = __DEV__ ? DEV_FALLBACK_SOCKET : PROD_FALLBACK_SOCKET;

export const API_BASE_URL = envApi || (__DEV__ ? DEV_INFERRED_API : "") || fallbackApi;
export const SOCKET_URL =
  envSocket || normalizeSocketUrl(API_BASE_URL) || (__DEV__ ? DEV_INFERRED_SOCKET : "") || fallbackSocket;
export const IS_RUNTIME_ENV_CONFIGURED = Boolean(envApi && envSocket);
const isUnsafeHost = (url: string) => isLikelyLocalHost(url) || isPlaceholderHost(url);
export const IS_RUNTIME_URL_SAFE_FOR_RELEASE = !isUnsafeHost(API_BASE_URL) && !isUnsafeHost(SOCKET_URL);
export const IS_RELEASE_CONFIG_WARNING = !__DEV__ && (!IS_RUNTIME_ENV_CONFIGURED || !IS_RUNTIME_URL_SAFE_FOR_RELEASE);

const environmentName = __DEV__ ? "development" : "production";
const genericHint = "Check your EXPO_PUBLIC_API_URL / EXPO_PUBLIC_SOCKET_URL and backend deployment.";
const localHint = isPlaceholderHost(API_BASE_URL) || isPlaceholderHost(SOCKET_URL)
  ? "This build was not configured with a real backend URL."
  : Platform.OS === "web"
  ? "Local backend URL detected in release configuration."
  : "Local network URL detected. Build with public HTTPS backend URLs.";

export const API_CONNECTION_HINT = `${environmentName} connectivity issue. ${genericHint}`;
export const API_UNAVAILABLE_MESSAGE = "Service is temporarily unavailable. Please try again shortly.";
export const API_UNAVAILABLE_DETAIL = IS_RELEASE_CONFIG_WARNING ? `${localHint} ${genericHint}` : genericHint;

// API Endpoints
export const API_ENDPOINTS = {
  // Authentication
  SIGNUP: '/auth/signup',
  LOGIN: '/auth/login',
  LOGOUT: '/auth/logout',
  REFRESH_TOKEN: '/supervisor/refresh',
  
  // Supervisor
  SUPERVISOR_PROFILE: '/auth/profile',
  
  // Tasks
  TASKS: '/tasks',
  TASK_BY_ID: (id: string) => `/tasks/${id}`,
  CREATE_TASK: '/tasks',
  UPDATE_TASK: (id: string) => `/tasks/${id}`,
  DELETE_TASK: (id: string) => `/tasks/${id}`,
  
  // Workers
  WORKERS: '/users?role=worker',
  WORKER_BY_ID: (id: string) => `/users/${id}`,
  WORKER_TASKS: (id: string) => `/users/${id}/tasks`,
  
  // Assets
  ASSETS: '/assets',
  ASSET_BY_ID: (id: string) => `/assets/${id}`,
  ASSET_MAINTENANCE: (id: string) => `/assets/${id}/maintenance`,
  
  // Areas
  AREAS: '/areas',
  AREA_BY_ID: (id: string) => `/areas/${id}`,
  AREA_BLOCKS: (id: string) => `/areas/${id}/blocks`,
  
  // Blocks
  BLOCKS: '/blocks',
  BLOCK_BY_ID: (id: string) => `/blocks/${id}`,
  BLOCK_TREES: (id: string) => `/blocks/${id}/trees`,
  
  // Trees
  TREES: '/trees',
  TREE_BY_ID: (id: string) => `/trees/${id}`,
  
  // CanopyNet proxy (external IoT / farm ops API)
  CANOPYNET: '/canopynet',
  CANOPYNET_CATALOG: '/canopynet',
  
  // Dashboard
  DASHBOARD: '/dashboard',
  DASHBOARD_WEATHER: '/dashboard/weather',
  DASHBOARD_OVERVIEW: '/dashboard/overview',
  DASHBOARD_ANNOUNCEMENTS: '/dashboard/announcements',
  DASHBOARD_ACTIVITY: '/dashboard/activity',
} as const;

// Request timeout in milliseconds
export const REQUEST_TIMEOUT = 10000;

// Auth calls proxy through to CanopyNet's own login endpoint, which can
// occasionally take several seconds — give it more headroom than a plain
// data fetch so a slow-but-successful login doesn't get aborted client-side.
export const AUTH_REQUEST_TIMEOUT = 20000;

// Default headers for API requests
export const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
  'Accept': 'application/json',
} as const;

/**
 * Get full API URL for an endpoint
 */
export const getApiUrl = (endpoint: string): string => {
  return `${API_BASE_URL}${endpoint}`;
};

/**
 * API Response types
 */
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}

export interface PaginatedResponse<T = any> extends ApiResponse<T[]> {
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
