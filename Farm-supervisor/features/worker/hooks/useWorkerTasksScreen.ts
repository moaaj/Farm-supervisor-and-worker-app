import { tasks as mockTasks } from '@/features/worker/data/mockData';
import { useAuth } from '@/features/worker/contexts/AuthContext';
import { useRealtimeTasks } from '@/features/worker/hooks/useRealtimeTasks';
import { taskEvents } from '@/features/worker/services/events';
import {
  realtimePayloadToTask,
  selectTasks,
  useTaskStore,
} from '@/features/worker/stores/taskStore';
import { RealtimeTaskItem, Task } from '@/features/worker/types';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

function realtimeToTask(r: RealtimeTaskItem): Task {
  return realtimePayloadToTask({
    id: r.id,
    title: r.title,
    description: r.description,
    created_at: r.assignedTime,
    updated_at: r.assignedTime,
  });
}

/**
 * Orchestrates worker task list: Zustand store + REST fetch + realtime + local events.
 */
export function useWorkerTasksScreen() {
  const { user, token } = useAuth();
  const workerId = user?.id ?? null;
  const hasRealToken = !!token && token !== 'demo_token';

  const storeTasks = useTaskStore(useShallow(selectTasks));
  const fetchTasksSafe = useTaskStore((state) => state.fetchTasksSafe);
  const upsertTask = useTaskStore((state) => state.upsertTask);
  const isInitialLoading = useTaskStore((state) => state.loading);
  const jobsError = useTaskStore((state) => state.error);

  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<
    'all' | 'pending' | 'in_progress' | 'completed'
  >('all');

  const {
    tasks: realtimeTasks,
    connectionStatus,
    error: connectionError,
    clearError,
  } = useRealtimeTasks(workerId, {
    showAlertOnError: false,
    authToken: token,
  });

  const fetchJobs = useCallback(
    async (showSpinner = false) => {
      if (!user || !hasRealToken || !workerId) {
        useTaskStore.getState().clearTasks();
        return;
      }
      await fetchTasksSafe({
        force: !showSpinner,
        workerId,
        hasRealToken,
      });
    },
    [user, hasRealToken, workerId, fetchTasksSafe],
  );

  useEffect(() => {
    void fetchJobs(true);
  }, [fetchJobs]);

  useEffect(() => {
    for (const rt of realtimeTasks) {
      upsertTask(realtimeToTask(rt));
    }
  }, [realtimeTasks, upsertTask]);

  useEffect(() => {
    const handler = (updated: Task) => {
      upsertTask(updated);
    };
    taskEvents.on('taskUpdated', handler);
    return () => taskEvents.off('taskUpdated', handler);
  }, [upsertTask]);

  useFocusEffect(
    useCallback(() => {
      if (hasRealToken) void fetchJobs();
      const interval = hasRealToken
        ? setInterval(() => {
            void fetchJobs();
          }, 30000)
        : null;
      return () => {
        if (interval) clearInterval(interval);
      };
    }, [hasRealToken, fetchJobs]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchJobs(true).finally(() => setRefreshing(false));
  }, [fetchJobs]);

  const allTasks = useMemo(() => {
    if (storeTasks.length > 0) return storeTasks;
    if (hasRealToken) return [];
    const fromRealtime = realtimeTasks
      .map(realtimeToTask)
      .filter((t) => !mockTasks.some((i) => i.id === t.id));
    return [...mockTasks, ...fromRealtime];
  }, [storeTasks, hasRealToken, realtimeTasks]);

  return {
    workerId,
    hasRealToken,
    allTasks,
    searchQuery,
    setSearchQuery,
    activeFilter,
    setActiveFilter,
    isInitialLoading,
    refreshing,
    jobsError,
    onRefresh,
    connectionStatus,
    connectionError,
    clearError,
  };
}
