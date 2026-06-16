import { useCreateTaskForm } from '@/hooks/useCreateTaskForm';
import { useDeleteTask } from '@/hooks/useDeleteTask';
import { useSocketAuthToken } from '@/hooks/useSocketAuthToken';
import { useSupervisorTaskRealtime } from '@/hooks/useSupervisorTaskRealtime';
import { useTasksScreenData } from '@/hooks/useTasksScreenData';
import type { Task, Worker } from '@/services/taskService';
import { selectTasks, useTaskStore } from '@/stores/taskStore';
import { filterTasks } from '@/utils/taskFilters';
import { useCallback, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

/**
 * Orchestrates supervisor tasks tab: store, REST data, realtime, filters, create/delete flows.
 */
export function useSupervisorTasksScreen() {
  const socketToken = useSocketAuthToken();
  useSupervisorTaskRealtime(socketToken);

  const tasks = useTaskStore(useShallow(selectTasks));
  const screenData = useTasksScreenData();
  const { workers, assets } = screenData;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [showCreateModal, setShowCreateModal] = useState(false);

  const createForm = useCreateTaskForm({
    workers,
    assets,
    showCreateModal,
  });

  const deleteFlow = useDeleteTask();

  const filteredTasks = useMemo(
    () => filterTasks(tasks, searchQuery, selectedFilter),
    [tasks, searchQuery, selectedFilter],
  );

  const handleCreateTask = useCallback(async () => {
    const success = await createForm.handleCreateTask();
    if (success) setShowCreateModal(false);
  }, [createForm]);

  const openCreateModalWithWorker = useCallback(
    (worker: Worker, pageWorkers: Worker[]) => {
      createForm.setTaskType('General Work');
      createForm.setTaskSubType('');
      createForm.setRecommendedWorkers(pageWorkers);
      createForm.setSelectedWorker(worker);
      setShowCreateModal(true);
    },
    [createForm],
  );

  const openCreateModal = useCallback(
    (pageRecommendedWorkers: Worker[]) => {
      if (pageRecommendedWorkers.length > 0) {
        createForm.setRecommendedWorkers(pageRecommendedWorkers);
      }
      setShowCreateModal(true);
    },
    [createForm],
  );

  const closeCreateModal = useCallback(() => {
    createForm.resetForm();
    setShowCreateModal(false);
  }, [createForm]);

  return {
    tasks,
    filteredTasks,
    searchQuery,
    setSearchQuery,
    selectedFilter,
    setSelectedFilter,
    showCreateModal,
    setShowCreateModal,
    createForm,
    handleCreateTask,
    openCreateModal,
    openCreateModalWithWorker,
    closeCreateModal,
    ...screenData,
    ...deleteFlow,
  };
}

export type SupervisorTasksScreenState = ReturnType<typeof useSupervisorTasksScreen>;
