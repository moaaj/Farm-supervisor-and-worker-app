import {
  fetchRecommendedWorkers,
  fetchWorkers,
  type Worker,
} from '@/services/taskService';
import { useTaskStore } from '@/stores/taskStore';
import { buildPageRecommendedWorkers } from '@/utils/workerRecommendations';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

export function useTasksScreenData() {
  const fetchTasksSafe = useTaskStore((state) => state.fetchTasksSafe);
  const tasksLoading = useTaskStore((state) => state.loading);

  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [workersError, setWorkersError] = useState<string | null>(null);
  const [pageRecommendedWorkers, setPageRecommendedWorkers] = useState<
    Worker[]
  >([]);

  const loadData = useCallback(async () => {
    try {
      setScreenError(null);
      const [, workersRes] = await Promise.all([fetchTasksSafe(), fetchWorkers()]);

      const allWorkers =
        workersRes.success && workersRes.data ? workersRes.data : [];
      if (workersRes.success && workersRes.data) {
        setWorkers(workersRes.data);
        setWorkersError(null);
      } else {
        setWorkersError(workersRes.error || 'Failed to load workers.');
      }

      const recRes = await fetchRecommendedWorkers('General Work');
      setPageRecommendedWorkers(
        buildPageRecommendedWorkers(recRes.data, allWorkers),
      );
    } catch (error) {
      console.error('Error loading data:', error);
      setScreenError('Failed to load tasks data. Pull to refresh.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchTasksSafe]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setScreenError(null);
    Promise.all([fetchTasksSafe({ force: true }), loadData()]).finally(() => {
      setRefreshing(false);
    });
  }, [fetchTasksSafe, loadData]);

  return {
    workers,
    loading,
    refreshing,
    screenError,
    workersError,
    pageRecommendedWorkers,
    tasksLoading,
    loadData,
    onRefresh,
    setPageRecommendedWorkers,
  };
}
