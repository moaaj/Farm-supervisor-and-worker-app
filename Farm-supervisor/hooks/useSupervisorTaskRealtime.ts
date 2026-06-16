import { SOCKET_URL } from '@/config/api';
import type { Task } from '@/services/taskService';
import { useTaskStore } from '@/stores/taskStore';
import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';

/**
 * Subscribes to supervisor Socket.IO task events and syncs into taskStore.
 */
export function useSupervisorTaskRealtime(socketToken: string | null) {
  const fetchTasksSafe = useTaskStore((state) => state.fetchTasksSafe);
  const upsertTask = useTaskStore((state) => state.upsertTask);
  const socketRef = useRef<ReturnType<typeof io> | null>(null);
  const socketPollingFallbackRef = useRef<ReturnType<typeof setInterval> | null>(
    null,
  );

  useEffect(() => {
    if (!socketToken) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return;
    }

    const socket = io(SOCKET_URL, {
      path: '/socket.io',
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
      auth: { token: socketToken },
    });
    socketRef.current = socket;

    const startPollingFallback = () => {
      if (socketPollingFallbackRef.current) return;
      socketPollingFallbackRef.current = setInterval(() => {
        fetchTasksSafe({ force: true }).catch(() => null);
      }, 12000);
    };

    const stopPollingFallback = () => {
      if (!socketPollingFallbackRef.current) return;
      clearInterval(socketPollingFallbackRef.current);
      socketPollingFallbackRef.current = null;
    };

    socket.on('connect', () => {
      stopPollingFallback();
      socket.emit('joinSupervisor');
    });
    socket.on('disconnect', () => startPollingFallback());
    socket.on('connect_error', () => startPollingFallback());

    const handleUpsert = (payload: Task) => {
      if (!payload || payload.id == null) return;
      upsertTask(payload);
    };

    socket.on('taskCreated', handleUpsert);
    socket.on('taskUpdated', handleUpsert);
    socket.on('jobAssigned', handleUpsert);
    socket.on('jobUpdated', handleUpsert);

    return () => {
      socket.off('taskCreated', handleUpsert);
      socket.off('taskUpdated', handleUpsert);
      socket.off('jobAssigned', handleUpsert);
      socket.off('jobUpdated', handleUpsert);
      socket.off('disconnect');
      socket.off('connect_error');
      stopPollingFallback();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [fetchTasksSafe, socketToken, upsertTask]);
}
