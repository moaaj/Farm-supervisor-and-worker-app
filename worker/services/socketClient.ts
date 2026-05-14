import { io, Socket } from "socket.io-client";
import { SOCKET_URL as CONFIG_SOCKET_URL } from "@/constants/config";

export const SOCKET_URL = CONFIG_SOCKET_URL;

export const SOCKET_OPTIONS = {
  transports: ["websocket"] as string[],
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 400,
  reconnectionDelayMax: 3000,
  randomizationFactor: 0.5,
  timeout: 6000,
} as const;

let sharedSocket: Socket | null = null;
let sharedToken: string | null = null;
let retainCount = 0;

function buildSocket(authToken?: string | null): Socket {
  const socket = io(SOCKET_URL, {
    ...SOCKET_OPTIONS,
    path: "/socket.io",
    auth: authToken ? { token: authToken } : undefined,
  });

  socket.on("connect_error", (err) => {
    const details =
      typeof err?.message === "string" ? err.message : "Unknown connection error";
    console.warn("[worker socket] connect_error", {
      message: details,
      url: SOCKET_URL,
      transport: socket.io.engine?.transport?.name || "n/a",
    });
  });

  return socket;
}

export function createSocketClient(authToken?: string | null): Socket {
  return buildSocket(authToken);
}

export function acquireSocketClient(authToken?: string | null): Socket {
  const normalizedToken = authToken ? String(authToken) : null;
  if (sharedSocket && sharedToken === normalizedToken) {
    retainCount += 1;
    return sharedSocket;
  }

  if (sharedSocket) {
    sharedSocket.removeAllListeners();
    sharedSocket.disconnect();
  }

  sharedToken = normalizedToken;
  sharedSocket = buildSocket(normalizedToken);
  retainCount = 1;
  return sharedSocket;
}

export function releaseSocketClient(socket: Socket | null): void {
  if (!socket || !sharedSocket || socket !== sharedSocket) return;
  retainCount = Math.max(0, retainCount - 1);
  if (retainCount === 0) {
    sharedSocket.removeAllListeners();
    sharedSocket.disconnect();
    sharedSocket = null;
    sharedToken = null;
  }
}

