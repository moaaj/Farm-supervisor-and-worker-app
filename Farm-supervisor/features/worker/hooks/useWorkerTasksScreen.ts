import { tasks as mockTasks } from '@/features/worker/data/mockData';
import { useAuth } from '@/features/worker/contexts/AuthContext';
import { taskEvents } from '@/features/worker/services/events';
import { selectTasks, useTaskStore } from '@/features/worker/stores/taskStore';
import { Task } from '@/features/worker/types';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

/**
 * Orchestrates worker task list: Zustand store + REST fetch (polled every 30s
 * while focused) + local cross-screen events. Task delivery is REST-only —
 * CanopyNet has no realtime/websocket API, so there is no live socket here.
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
    return mockTasks;
  }, [storeTasks, hasRealToken]);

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
  };
}
