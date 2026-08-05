/**
 * useRealtimeTasks – real-time task list via Socket.IO
 *
 * Connects to the backend Socket.IO server, joins a room using WORKER_ID,
 * listens for "newWork" events, and appends new tasks to React state.
 * Handles reconnection and errors for both web and mobile.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Platform } from "react-native";
import { Socket } from "socket.io-client";
import {
  SOCKET_URL,
  acquireSocketClient,
  releaseSocketClient,
} from "@/features/worker/services/socketClient";
import {
  realtimePayloadToTask,
  useTaskStore,
} from "@/features/worker/stores/taskStore";
import { RealtimeTaskItem } from "@/features/worker/types";

export type ConnectionStatus =
  | "connecting"
  | "connected"
  | "disconnected"
  | "error";

/** Payload sent by backend on "newWork" event (adapt to your backend shape). */
export interface NewWorkPayload {
  id: string | number;
  title: string;
  description?: string;
  created_at?: string;
  updated_at?: string;
  assigned_at?: string;
  due_date?: string;
  [key: string]: unknown;
}

function normalizePayload(payload: NewWorkPayload): RealtimeTaskItem {
  const assignedTime =
    payload.assigned_at ||
    payload.updated_at ||
    payload.created_at ||
    payload.due_date ||
    new Date().toISOString();
  return {
    id: String(payload.id),
    title: payload.title || "Untitled task",
    description:
      typeof payload.description === "string" ? payload.description : "",
    assignedTime,
  };
}

export interface UseRealtimeTasksOptions {
  /** Show a temporary alert on connection error (default: true on native, false on web). */
  showAlertOnError?: boolean;
  /** Optional auth token to send when connecting (e.g. for namespaced auth). */
  authToken?: string | null;
}

export interface UseRealtimeTasksResult {
  /** List of tasks received in real-time (append-only). */
  tasks: RealtimeTaskItem[];
  /** Current socket connection status. */
  connectionStatus: ConnectionStatus;
  /** Last error message, if any. Clear with clearError(). */
  error: string | null;
  /** Clear the current error message. */
  clearError: () => void;
  /** Most recent real-time event (useful for notifications). */
  lastEvent: { type: "newWork" | "taskUpdated"; task: RealtimeTaskItem } | null;
}

function isJwtToken(token: string | null | undefined): boolean {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  return parts.length === 3 && parts.every((part) => part.length > 0);
}

/**
 * Hook to connect to backend via Socket.IO, join worker room, and receive new tasks.
 * Call with the current worker ID (e.g. from useAuth().user?.id). When workerId is
 * null/undefined, the socket does not connect.
 */
export function useRealtimeTasks(
  workerId: string | null | undefined,
  options: UseRealtimeTasksOptions = {},
): UseRealtimeTasksResult {
  const { showAlertOnError = Platform.OS !== "web", authToken } = options;

  const [tasks, setTasks] = useState<RealtimeTaskItem[]>([]);
  const [lastEvent, setLastEvent] = useState<{
    type: "newWork" | "taskUpdated";
    task: RealtimeTaskItem;
  } | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const workerIdRef = useRef<string | null | undefined>(workerId);

  workerIdRef.current = workerId;

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    if (!workerId || typeof workerId !== "string") {
      if (socketRef.current) {
        releaseSocketClient(socketRef.current);
        socketRef.current = null;
      }
      setConnectionStatus("disconnected");
      setError(null);
      return;
    }

    if (!isJwtToken(authToken)) {
      if (socketRef.current) {
        releaseSocketClient(socketRef.current);
        socketRef.current = null;
      }
      setConnectionStatus("disconnected");
      setError(null);
      return;
    }

    const socket = acquireSocketClient(authToken);

    socketRef.current = socket;

    // The socket is shared/reused. If it's ALREADY connected when this screen
    // mounts, the "connect" event won't fire again — so sync status immediately
    // and (re)join the room, otherwise the banner is stuck on "Connecting…".
    if (socket.connected) {
      setConnectionStatus("connected");
      setError(null);
      socket.emit("join-worker", workerId);
    } else {
      setConnectionStatus("connecting");
      // Ensure a connection attempt is in flight.
      if (socket.disconnected) socket.connect();
    }

    socket.on("connect", () => {
      setConnectionStatus("connected");
      setError(null);
      // Join Farm-supervisor backend room: worker-{WORKER_ID}
      socket.emit("join-worker", workerId);
      console.log(`[useRealtimeTasks] connected and joined worker-${workerId}`);
    });

    socket.on("newWork", (payload: NewWorkPayload) => {
      try {
        const item = normalizePayload(payload);
        console.log(`[useRealtimeTasks] received newWork task ${item.id}`);
        setLastEvent({ type: "newWork", task: item });
        useTaskStore.getState().upsertTask(realtimePayloadToTask(payload));
        setTasks((prev) => {
          if (prev.some((t) => t.id === item.id)) return prev;
          return [...prev, item];
        });
      } catch (e) {
        console.error("useRealtimeTasks: invalid newWork payload", e);
      }
    });

    // Listen for updates to existing tasks (assignment changes, status/progress updates)
    socket.on("taskUpdated", (payload: NewWorkPayload) => {
      try {
        const item = normalizePayload(payload);
        console.log(`[useRealtimeTasks] received taskUpdated task ${item.id}`);
        setLastEvent({ type: "taskUpdated", task: item });
        useTaskStore.getState().upsertTask(realtimePayloadToTask(payload));
        setTasks((prev) => {
          const found = prev.some((t) => t.id === item.id);
          if (found) {
            return prev.map((t) => (t.id === item.id ? { ...t, ...item } : t));
          }
          // If task isn't present yet, append it (assignment may have just happened)
          return [...prev, item];
        });
      } catch (e) {
        console.error("useRealtimeTasks: invalid taskUpdated payload", e);
      }
    });

    socket.on("disconnect", (reason) => {
      setConnectionStatus("disconnected");
      if (reason === "io server disconnect") {
        // Keep fallback polling silent while reconnecting.
        setError(null);
      }
    });

    socket.on("connect_error", (err) => {
      setConnectionStatus("error");
      const raw = err.message || "";
      const message = /websocket|transport/i.test(raw)
        ? "Live updates unavailable. Tasks will still refresh from the server."
        : raw || "Connection failed. Will retry.";
      const isNetworkTransportIssue = /websocket|transport|xhr poll error/i.test(raw);
      if (isNetworkTransportIssue) {
        // Silent fallback mode: polling-based data refresh in screens keeps UI updated.
        setConnectionStatus("disconnected");
        setError(null);
      } else {
        setError(message);
      }
      console.warn("Socket connect_error:", {
        message: err.message,
        url: SOCKET_URL,
        platform: Platform.OS,
        tip: "Verify EXPO_PUBLIC_SOCKET_URL points to a public HTTPS backend.",
      });
      if (showAlertOnError && !/websocket|transport/i.test(raw)) {
        Alert.alert("Connection issue", message, [{ text: "OK" }]);
      }
    });

    socket.on("reconnect", () => {
      setConnectionStatus("connected");
      setError(null);
      socket.emit("join-worker", workerIdRef.current);
    });

    socket.on("reconnect_error", (err) => {
      setConnectionStatus("error");
      const raw = err.message || "";
      setError(
        /websocket|transport/i.test(raw)
          ? "Live updates unavailable. Tasks will still refresh from the server."
          : raw || "Reconnection failed.",
      );
      console.warn("Socket reconnect_error:", err.message);
    });

    return () => {
      socket.off("connect");
      socket.off("join");
      socket.off("newWork");
      socket.off("taskUpdated");
      socket.off("disconnect");
      socket.off("connect_error");
      socket.off("reconnect");
      socket.off("reconnect_error");
      releaseSocketClient(socket);
      socketRef.current = null;
      setConnectionStatus("disconnected");
    };
  }, [workerId, authToken, showAlertOnError]);

  return {
    tasks,
    connectionStatus,
    error,
    clearError,
    lastEvent,
  };
}
