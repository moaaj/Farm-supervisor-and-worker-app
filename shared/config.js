/**
 * Shared config for Supervisor and Worker React Native apps.
 * Import BASE_URL for REST API calls and SOCKET_URL for Socket.IO client.
 *
 * For mobile testing, use your machine's IP instead of localhost
 * (e.g. http://192.168.1.100:3000/api).
 */

// Base URL for REST API (default to Supervisor backend on localhost:3001)
export const BASE_URL = "http://localhost:3001/api";

// Socket.IO server URL (same host as API, no /api path)
export const SOCKET_URL = (() => {
  try {
    const url = new URL(BASE_URL);
    const port = url.port || (url.protocol === "https:" ? "443" : "80");
    return `${url.protocol}//${url.hostname}:${port}`;
  } catch {
    return "http://localhost:3000";
  }
})();
