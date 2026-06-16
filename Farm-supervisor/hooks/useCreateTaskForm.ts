import {
  createTask,
  fetchRecommendedWorkers,
  type Area,
  type Asset,
  type Task,
  type Worker,
} from '@/services/taskService';
import { useTaskStore } from '@/stores/taskStore';
import { showAlert } from '@/utils/platformAlert';
import {
  ensureUniqueDisplayScores,
  normalizeWorkerDisplay,
} from '@/utils/workerRecommendations';
import { useCallback, useEffect, useRef, useState } from 'react';

interface UseCreateTaskFormOptions {
  workers: Worker[];
  assets: Asset[];
  showCreateModal: boolean;
}

export function useCreateTaskForm({
  workers,
  assets,
  showCreateModal,
}: UseCreateTaskFormOptions) {
  const addOptimisticTask = useTaskStore((state) => state.addOptimisticTask);
  const reconcileOptimisticTask = useTaskStore(
    (state) => state.reconcileOptimisticTask,
  );
  const removeTask = useTaskStore((state) => state.removeTask);

  const [taskType, setTaskType] = useState('');
  const [taskSubType, setTaskSubType] = useState('');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [selectedArea, setSelectedArea] = useState<Area | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [recommendedWorkers, setRecommendedWorkers] = useState<Worker[]>([]);
  const [recommendedWorkersLoading, setRecommendedWorkersLoading] =
    useState(false);
  const [selectedWorker, setSelectedWorker] = useState<Worker | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showStartDatePicker, setShowStartDatePicker] = useState(false);
  const [showEndDatePicker, setShowEndDatePicker] = useState(false);
  const createLockRef = useRef(false);

  const resetForm = useCallback(() => {
    setTaskType('');
    setTaskSubType('');
    setPriority('Medium');
    setStartDate(null);
    setEndDate(null);
    setSelectedArea(null);
    setSelectedAsset(null);
    setSelectedWorker(null);
    setRecommendedWorkers([]);
    setRecommendedWorkersLoading(false);
  }, []);

  const handleTaskTypeSelect = useCallback((type: string) => {
    setTaskType(type);
    setTaskSubType('');
    setSelectedWorker(null);
  }, []);

  const handleTaskSubtypeSelect = useCallback((sub: string) => {
    setTaskSubType(sub);
  }, []);

  useEffect(() => {
    if (!showCreateModal) {
      setRecommendedWorkers([]);
      setRecommendedWorkersLoading(false);
      return;
    }
    let cancelled = false;
    setRecommendedWorkersLoading(true);
    const type = taskType || 'General Work';
    const sub = taskSubType || undefined;
    fetchRecommendedWorkers(type, sub)
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.data && res.data.length > 0) {
          const normalized = ensureUniqueDisplayScores(
            res.data.map((w: any, i: number) => normalizeWorkerDisplay(w, i)),
          );
          setRecommendedWorkers(normalized);
        } else if (workers.length > 0) {
          setRecommendedWorkers(
            ensureUniqueDisplayScores(
              workers.map((w, i) =>
                normalizeWorkerDisplay(
                  { ...w, suitability_score: 100 - i * 5 },
                  i,
                ),
              ),
            ),
          );
        } else {
          setRecommendedWorkers((prev) => (prev.length > 0 ? prev : []));
        }
      })
      .catch(() => {
        if (!cancelled && workers.length > 0) {
          setRecommendedWorkers(
            ensureUniqueDisplayScores(
              workers.map((w, i) =>
                normalizeWorkerDisplay(
                  { ...w, suitability_score: 100 - i * 5 },
                  i,
                ),
              ),
            ),
          );
        } else if (!cancelled) {
          setRecommendedWorkers((prev) => (prev.length > 0 ? prev : []));
        }
      })
      .finally(() => {
        if (!cancelled) setRecommendedWorkersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showCreateModal, taskType, taskSubType, workers]);

  const handleCreateTask = useCallback(async () => {
    if (createLockRef.current || submitting) return;

    if (!taskType) {
      showAlert('Missing Info', 'Please select a task type.');
      return;
    }
    if (!taskSubType) {
      showAlert('Missing Info', 'Please select a task detail.');
      return;
    }
    if (!selectedWorker) {
      showAlert('Missing Info', 'Please select a worker.');
      return;
    }
    if (!startDate) {
      showAlert('Missing Info', 'Please select a start date.');
      return;
    }
    if (!endDate) {
      showAlert('Missing Info', 'Please select an end date.');
      return;
    }
    if (!selectedArea) {
      showAlert('Missing Info', 'Please select an area/block.');
      return;
    }
    if (!selectedAsset) {
      showAlert('Missing Info', 'Please select an asset/equipment.');
      return;
    }

    createLockRef.current = true;
    setSubmitting(true);
    let tempTaskId: number | null = null;

    try {
      const clientRequestId = `tasks-modal-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      tempTaskId = -Date.now();
      const optimisticTask: Task = {
        id: tempTaskId,
        title: `${taskType} - ${taskSubType} - ${selectedArea.name}`,
        description: `Assigned to ${selectedWorker.name}`,
        task_type: taskType,
        task_subtype: taskSubType,
        status: 'Pending',
        priority,
        assigned_to_id: selectedWorker.id,
        assigned_to_name: selectedWorker.name,
        start_date: startDate.toISOString().split('T')[0],
        end_date: endDate.toISOString().split('T')[0],
        progress: 0,
        area_id: selectedArea.id,
        area_name: selectedArea.name,
        asset_id: selectedAsset.id,
        asset_name: selectedAsset.name,
        created_by: 'Supervisor',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...( { client_request_id: clientRequestId } as any ),
      };
      addOptimisticTask(optimisticTask);

      const response = await createTask({
        title: `${taskType} - ${taskSubType} - ${selectedArea.name}`,
        description: `Assigned to ${selectedWorker.name}`,
        taskType,
        taskSubtype: taskSubType,
        priority,
        assignedToId: selectedWorker.id,
        assignedToName: selectedWorker.name,
        startDate: startDate.toISOString().split('T')[0],
        endDate: endDate.toISOString().split('T')[0],
        areaId: selectedArea.id,
        areaName: selectedArea.name,
        assetId: selectedAsset.id,
        assetName: selectedAsset.name,
        createdBy: 'Supervisor',
        clientRequestId,
      });

      if (response.success && response.data) {
        reconcileOptimisticTask(tempTaskId, response.data);
        resetForm();
        showAlert('Success', `Task assigned to ${selectedWorker.name}!`);
        return true;
      }

      removeTask(tempTaskId);
      showAlert('Error', response.error || 'Failed to create task');
      return false;
    } catch (error) {
      if (tempTaskId != null) removeTask(tempTaskId);
      console.error('Task creation error:', error);
      showAlert('Error', 'Failed to create task. Please try again.');
      return false;
    } finally {
      setSubmitting(false);
      createLockRef.current = false;
    }
  }, [
    addOptimisticTask,
    endDate,
    priority,
    reconcileOptimisticTask,
    removeTask,
    resetForm,
    selectedArea,
    selectedAsset,
    selectedWorker,
    startDate,
    submitting,
    taskSubType,
    taskType,
  ]);

  return {
    taskType,
    taskSubType,
    priority,
    startDate,
    endDate,
    selectedArea,
    selectedAsset,
    recommendedWorkers,
    recommendedWorkersLoading,
    selectedWorker,
    submitting,
    showStartDatePicker,
    showEndDatePicker,
    assets,
    setPriority,
    setStartDate,
    setEndDate,
    setSelectedArea,
    setSelectedAsset,
    setSelectedWorker,
    setRecommendedWorkers,
    setShowStartDatePicker,
    setShowEndDatePicker,
    setTaskType,
    setTaskSubType,
    handleTaskTypeSelect,
    handleTaskSubtypeSelect,
    handleCreateTask,
    resetForm,
  };
}
