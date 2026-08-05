import { createTask, fetchWorkers, type Area, type Task, type Worker } from '@/services/taskService';
import {
  fetchRecommendedWorkers,
  logRecommendationSelection,
  submitRecommendationFeedback,
  type WorkerRecommendation,
} from '@/services/workerService';
import { canopyNetAPI } from '@/services/canopynetService';
import { useTaskStore } from '@/stores/taskStore';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';

export interface TaskPhase {
  id: number;
  name: string;
}

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' ? (value as Record<string, any>) : {};
}

function showPlatformAlert(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}: ${message}`);
  else Alert.alert(title, message);
}

/**
 * Screen logic for the compact Quick Create Task flow (create-task.tsx).
 */
export function useQuickCreateTask() {
  const router = useRouter();
  const addOptimisticTask = useTaskStore((state) => state.addOptimisticTask);
  const reconcileOptimisticTask = useTaskStore((state) => state.reconcileOptimisticTask);
  const removeTask = useTaskStore((state) => state.removeTask);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [selectedWorker, setSelectedWorker] = useState<Worker | null>(null);
  const [taskType, setTaskType] = useState('General Work');
  const [area, setArea] = useState('');
  const [phases, setPhases] = useState<TaskPhase[]>([]);
  const [blocksByPhase, setBlocksByPhase] = useState<Record<number, Area[]>>({});
  const [phasesLoading, setPhasesLoading] = useState(false);
  const [selectedPhase, setSelectedPhase] = useState<TaskPhase | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<Area | null>(null);
  const [recommendations, setRecommendations] = useState<WorkerRecommendation[]>([]);
  const [recommendationId, setRecommendationId] = useState<string | null>(null);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [recommendationFeedback, setRecommendationFeedback] = useState<boolean | null>(null);
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const submitLockRef = useRef(false);
  const recommendationKeyRef = useRef('');

  const loadWorkers = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchWorkers();
    if (res.success && res.data) setWorkers(res.data);
    else setError(res.error || 'Failed to load workers');
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadWorkers();
  }, [loadWorkers]);

  // Load CanopyNet phases + blocks (grouped by phase).
  useEffect(() => {
    let cancelled = false;
    setPhasesLoading(true);
    Promise.all([
      canopyNetAPI.getPhases().catch(() => []),
      canopyNetAPI.getBlocks().catch(() => []),
    ])
      .then(([rawPhases, rawBlocks]) => {
        if (cancelled) return;
        const phaseList: TaskPhase[] = (Array.isArray(rawPhases) ? rawPhases : [])
          .map((p) => {
            const rec = asRecord(p);
            return { id: Number(rec.id), name: String(rec.name ?? `Phase ${rec.id}`) };
          })
          .filter((p) => Number.isFinite(p.id));
        const grouped: Record<number, Area[]> = {};
        (Array.isArray(rawBlocks) ? rawBlocks : []).forEach((b) => {
          const rec = asRecord(b);
          const phaseId = Number(rec.phaseId ?? rec.phaseid ?? rec.phase_id);
          const block: Area = {
            id: Number(rec.id),
            name: String(rec.name ?? rec.blockname ?? rec.block_name ?? `Block ${rec.id}`),
            description: '',
          };
          if (!Number.isFinite(block.id) || !Number.isFinite(phaseId)) return;
          (grouped[phaseId] ||= []).push(block);
        });
        setPhases(phaseList);
        setBlocksByPhase(grouped);
      })
      .finally(() => {
        if (!cancelled) setPhasesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const phaseBlocks = useMemo<Area[]>(() => {
    if (!selectedPhase) return [];
    return blocksByPhase[selectedPhase.id] ?? [];
  }, [selectedPhase, blocksByPhase]);

  const handleSelectPhase = useCallback((phase: TaskPhase) => {
    setSelectedPhase(phase);
    setSelectedBlock(null);
    setArea(phase.name);
  }, []);

  const handleSelectBlock = useCallback(
    (block: Area) => {
      setSelectedBlock(block);
      setArea(selectedPhase ? `${selectedPhase.name} · ${block.name}` : block.name);
    },
    [selectedPhase],
  );

  useEffect(() => {
    const normalizedTaskType = taskType.trim();
    const normalizedArea = area.trim();
    if (!normalizedTaskType) {
      setRecommendations([]);
      return;
    }
    const key = `${normalizedTaskType}::${normalizedArea}`;
    if (recommendationKeyRef.current === key) return;
    recommendationKeyRef.current = key;

    let cancelled = false;
    setRecommendationLoading(true);
    const timer = setTimeout(async () => {
      const rec = await fetchRecommendedWorkers({
        taskType: normalizedTaskType,
        area: normalizedArea || undefined,
        topK: 3,
      });
      if (cancelled) return;
      setRecommendationLoading(false);
      if (rec.success && rec.data?.recommendations) {
        setRecommendations(rec.data.recommendations);
        setRecommendationId((rec.data as { recommendationId?: string }).recommendationId || null);
      } else {
        setRecommendations([]);
        setRecommendationId(null);
      }
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [taskType, area]);

  const handleSubmit = useCallback(async () => {
    if (submitLockRef.current || submitting) return;
    if (!title.trim()) {
      showPlatformAlert('Validation', 'Task title is required.');
      return;
    }
    if (!selectedWorker) {
      showPlatformAlert('Validation', 'Please select a worker.');
      return;
    }

    const start = dueDate || new Date();
    const end = dueDate ? new Date(dueDate) : new Date(start);
    if (!dueDate) end.setDate(end.getDate() + 1);

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);
    let tempTaskId: number | null = null;

    try {
      const clientRequestId = `create-task-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      tempTaskId = -Date.now();
      const optimisticTask: Task = {
        id: tempTaskId,
        title: title.trim(),
        description: description.trim() || '',
        task_type: taskType,
        task_subtype: null,
        status: 'Pending',
        priority: 'Medium',
        assigned_to_id: selectedWorker.id,
        assigned_to_name: selectedWorker.name,
        start_date: start.toISOString().split('T')[0],
        end_date: end.toISOString().split('T')[0],
        progress: 0,
        area_id: selectedBlock?.id ?? null,
        area_name: area || selectedBlock?.name || null,
        asset_id: null,
        asset_name: null,
        created_by: 'Supervisor',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...( { client_request_id: clientRequestId } as Record<string, unknown> ),
      };
      addOptimisticTask(optimisticTask);

      const res = await createTask({
        title: title.trim(),
        description: description.trim() || undefined,
        taskType,
        priority: 'Medium',
        assignedToId: selectedWorker.id,
        assignedToName: selectedWorker.name,
        startDate: start.toISOString().split('T')[0],
        endDate: end.toISOString().split('T')[0],
        areaId: selectedBlock?.id ?? undefined,
        areaName: area || selectedBlock?.name || undefined,
        createdBy: 'Supervisor',
        clientRequestId,
      });

      if (res.success && res.data) {
        reconcileOptimisticTask(tempTaskId, res.data);
        if (recommendationId && selectedWorker?.id) {
          await logRecommendationSelection({
            recommendationId,
            selectedWorkerId: selectedWorker.id,
            taskId: res.data.id,
          });
          if (recommendationFeedback != null) {
            await submitRecommendationFeedback({
              recommendationId,
              useful: recommendationFeedback,
            });
          }
        }
        showPlatformAlert(
          'Success',
          `Task assigned to ${selectedWorker.name}. Worker app will receive it in real time.`,
        );
        router.back();
      } else {
        if (tempTaskId != null) removeTask(tempTaskId);
        setError(res.error || 'Failed to create task');
        showPlatformAlert('Error', res.error || 'Failed to create task');
      }
    } catch (err) {
      if (tempTaskId != null) removeTask(tempTaskId);
      const msg = err instanceof Error ? err.message : 'Network or server error';
      setError(msg);
      showPlatformAlert('Error', msg);
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  }, [
    submitting,
    title,
    selectedWorker,
    dueDate,
    description,
    taskType,
    area,
    selectedBlock,
    addOptimisticTask,
    reconcileOptimisticTask,
    recommendationId,
    recommendationFeedback,
    router,
    removeTask,
  ]);

  return {
    title,
    setTitle,
    description,
    setDescription,
    workers,
    selectedWorker,
    setSelectedWorker,
    taskType,
    setTaskType,
    area,
    setArea,
    phases,
    phasesLoading,
    phaseBlocks,
    selectedPhase,
    selectedBlock,
    handleSelectPhase,
    handleSelectBlock,
    recommendations,
    recommendationLoading,
    recommendationFeedback,
    setRecommendationFeedback,
    dueDate,
    setDueDate,
    loading,
    submitting,
    error,
    showDatePicker,
    setShowDatePicker,
    handleSubmit,
    router,
  };
}
