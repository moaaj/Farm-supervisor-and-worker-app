import { useCreateTaskForm } from '@/hooks/useCreateTaskForm';
import { useDeleteTask } from '@/hooks/useDeleteTask';
import { useEndorseTask } from '@/hooks/useEndorseTask';
import { useTasksScreenData } from '@/hooks/useTasksScreenData';
import type { Task, Worker } from '@/services/taskService';
import { selectTasks, useTaskStore } from '@/stores/taskStore';
import { filterTasks } from '@/utils/taskFilters';
import { useCallback, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

/**
 * Orchestrates supervisor tasks tab: store, REST data, filters, create/delete flows.
 * Data freshness comes from useTasksScreenData's focus-effect refetch — there is no
 * realtime channel (CanopyNet has no push/websocket API).
 */
export function useSupervisorTasksScreen() {
  const tasks = useTaskStore(useShallow(selectTasks));
  const screenData = useTasksScreenData();
  const { workers } = screenData;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [showCreateModal, setShowCreateModal] = useState(false);

  const createForm = useCreateTaskForm({
    workers,
    showCreateModal,
  });

  const deleteFlow = useDeleteTask();
  const endorseFlow = useEndorseTask();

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
      createForm.toggleWorker(worker);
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
    ...endorseFlow,
  };
}

export type SupervisorTasksScreenState = ReturnType<typeof useSupervisorTasksScreen>;
