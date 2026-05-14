const PROD_FALLBACK_API = "https://api.example.com/api";
const PROD_FALLBACK_SOCKET = "https://api.example.com";
const DEV_FALLBACK_API = "http://127.0.0.1:3001/api";
const DEV_FALLBACK_SOCKET = "http://127.0.0.1:3001";

function normalizeApiUrl(raw: string): string {
  const normalized = String(raw || "").trim().replace(/\/+$/, "");
  if (!normalized) return "";
  return /\/api$/i.test(normalized) ? normalized : `${normalized}/api`;
}

function normalizeSocket(raw: string): string {
  return String(raw || "").trim().replace(/\/+$/, "").replace(/\/api$/i, "");
}

function hasLocalHost(value: string): boolean {
  return /(localhost|127\.0\.0\.1|192\.168\.|10\.)/i.test(value);
}

const envApi = normalizeApiUrl(process.env.EXPO_PUBLIC_API_URL || "");
const envSocket = normalizeSocket(process.env.EXPO_PUBLIC_SOCKET_URL || "");
const fallbackApi = __DEV__ ? DEV_FALLBACK_API : PROD_FALLBACK_API;
const fallbackSocket = __DEV__ ? DEV_FALLBACK_SOCKET : PROD_FALLBACK_SOCKET;

export const API_BASE_URL = envApi || fallbackApi;
export const SOCKET_URL = envSocket || normalizeSocket(API_BASE_URL) || fallbackSocket;
export const IS_RUNTIME_ENV_CONFIGURED = Boolean(envApi && envSocket);
export const IS_RELEASE_CONFIG_WARNING = !__DEV__ && (!IS_RUNTIME_ENV_CONFIGURED || hasLocalHost(API_BASE_URL) || hasLocalHost(SOCKET_URL));
export const API_UNAVAILABLE_MESSAGE = "Service temporarily unavailable. Check your connection and try again.";
