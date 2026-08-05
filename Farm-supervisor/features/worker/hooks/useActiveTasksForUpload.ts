import { tasks as mockTasks } from '@/features/worker/data/mockData';
import { useAuth } from '@/features/worker/contexts/AuthContext';
import {
  selectActiveTasks,
  useTaskStore,
  type TaskStoreState,
} from '@/features/worker/stores/taskStore';
import { Task } from '@/features/worker/types';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';

export interface ActiveTaskOption {
  id: string;
  title: string;
  status: string;
}

/**
 * Active (pending / in-progress) tasks for the upload screen.
 * Uses taskStore instead of duplicating jobsAPI fetch logic.
 */
export function useActiveTasksForUpload() {
  const { user, token } = useAuth();
  const workerId = user?.id ?? null;
  const hasRealToken = !!token && token !== 'demo_token';

  const fetchTasksSafe = useTaskStore((state: TaskStoreState) => state.fetchTasksSafe);
  const loadingTasks = useTaskStore((state: TaskStoreState) => state.loading);
  const storeActiveTasks = useTaskStore(useShallow(selectActiveTasks));

  const loadActiveTasks = useCallback(() => {
    if (!workerId) return;
    if (!hasRealToken) return;
    void fetchTasksSafe({ workerId, hasRealToken, force: false });
  }, [workerId, hasRealToken, fetchTasksSafe]);

  useFocusEffect(
    useCallback(() => {
      loadActiveTasks();
    }, [loadActiveTasks]),
  );

  const activeTasks: ActiveTaskOption[] = useMemo(() => {
    if (hasRealToken) {
      return storeActiveTasks.map((t: Task) => ({
        id: t.id,
        title: t.title,
        status: t.status,
      }));
    }
    return mockTasks
      .filter((t) => t.status === 'pending' || t.status === 'in_progress')
      .map((t) => ({
        id: String(t.id),
        title: t.title,
        status: t.status,
      }));
  }, [hasRealToken, storeActiveTasks]);

  return { activeTasks, loadingTasks, workerId, hasRealToken };
}
