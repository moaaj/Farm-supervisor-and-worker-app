/**
 * useSupervisorSocket – WebSocket connection for the Supervisor app.
 *
 * Connects to the same backend as the Worker app, joins the "supervisor" room,
 * and listens for "jobAssigned" so the Supervisor UI can refresh when a job is created.
 * Use this in the Supervisor app (same backend URL in constants/config.ts).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';

import { SOCKET_URL } from '@/features/worker/constants/config';

export type SupervisorConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface UseSupervisorSocketOptions {
  /** Auth token (optional). Skip connection when null if you only want to connect when logged in. */
  authToken?: string | null;
  /** Callback when a job was assigned (so Supervisor can refresh task list). */
  onJobAssigned?: (payload: Record<string, unknown>) => void;
}

export interface UseSupervisorSocketResult {
  connectionStatus: SupervisorConnectionStatus;
  error: string | null;
  clearError: () => void;
}

/**
 * Hook for the Supervisor app: connect to backend Socket.IO, join supervisor room, listen for jobAssigned.
 * Both Worker and Supervisor apps must use the same SOCKET_URL (from constants/config.ts).
 */
export function useSupervisorSocket(
  options: UseSupervisorSocketOptions = {}
): UseSupervisorSocketResult {
  const { authToken, onJobAssigned } = options;
  const [connectionStatus, setConnectionStatus] = useState<SupervisorConnectionStatus>('disconnected');
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const onJobAssignedRef = useRef(onJobAssigned);
  onJobAssignedRef.current = onJobAssigned;

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    setConnectionStatus('connecting');

    const socket = io(SOCKET_URL, {
      auth: authToken ? { token: authToken } : undefined,
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      timeout: 20000,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionStatus('connected');
      setError(null);
      socket.emit('joinSupervisor');
    });

    socket.on('jobAssigned', (payload: Record<string, unknown>) => {
      onJobAssignedRef.current?.(payload);
    });

    socket.on('disconnect', () => {
      setConnectionStatus('disconnected');
    });

    socket.on('connect_error', (err) => {
      setConnectionStatus('error');
      setError(err.message || 'Connection failed. Will retry.');
    });

    socket.on('reconnect', () => {
      setConnectionStatus('connected');
      setError(null);
      socket.emit('joinSupervisor');
    });

    socket.on('reconnect_error', (err) => {
      setConnectionStatus('error');
      setError(err.message || 'Reconnection failed.');
    });

    return () => {
      socket.off('connect');
      socket.off('jobAssigned');
      socket.off('disconnect');
      socket.off('connect_error');
      socket.off('reconnect');
      socket.off('reconnect_error');
      socket.disconnect();
      socketRef.current = null;
      setConnectionStatus('disconnected');
    };
  }, [authToken]);

  return {
    connectionStatus,
    error,
    clearError,
  };
}
