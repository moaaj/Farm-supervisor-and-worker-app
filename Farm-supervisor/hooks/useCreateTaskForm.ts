import {
  createTask,
  fetchRecommendedWorkers,
  type Area,
  type Asset,
  type Task,
  type Worker,
} from '@/services/taskService';
import { canopyNetAPI } from '@/services/canopynetService';
import { BLOCKS } from '@/constants/taskForm';
import { useTaskStore } from '@/stores/taskStore';
import { showAlert } from '@/utils/platformAlert';
import {
  ensureUniqueDisplayScores,
  normalizeWorkerDisplay,
} from '@/utils/workerRecommendations';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface TaskPhase {
  id: number;
  name: string;
}

// Fallback phase used when CanopyNet phases are unavailable, so the form
// still works offline with the hardcoded block list.
const FALLBACK_PHASE: TaskPhase = { id: -1, name: 'All Blocks' };

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' ? (value as Record<string, any>) : {};
}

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
  const [selectedPhase, setSelectedPhase] = useState<TaskPhase | null>(null);
  const [selectedArea, setSelectedArea] = useState<Area | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [recommendedWorkers, setRecommendedWorkers] = useState<Worker[]>([]);
  const [recommendedWorkersLoading, setRecommendedWorkersLoading] =
    useState(false);
  const [selectedWorkers, setSelectedWorkers] = useState<Worker[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [showStartDatePicker, setShowStartDatePicker] = useState(false);
  const [showEndDatePicker, setShowEndDatePicker] = useState(false);
  const createLockRef = useRef(false);

  // CanopyNet phases (e.g. "Fasa 1") and the blocks that belong to each.
  const [phases, setPhases] = useState<TaskPhase[]>([]);
  const [blocksByPhase, setBlocksByPhase] = useState<Record<number, Area[]>>({});
  const [phasesLoading, setPhasesLoading] = useState(false);
  // CanopyNet assets / equipment.
  const [canopyAssets, setCanopyAssets] = useState<Asset[]>([]);
  const [canopyAssetsLoading, setCanopyAssetsLoading] = useState(false);

  const resetForm = useCallback(() => {
    setTaskType('');
    setTaskSubType('');
    setPriority('Medium');
    setStartDate(null);
    setEndDate(null);
    setSelectedPhase(null);
    setSelectedArea(null);
    setSelectedAsset(null);
    setSelectedWorkers([]);
    setRecommendedWorkers([]);
    setRecommendedWorkersLoading(false);
  }, []);

  const handleTaskTypeSelect = useCallback((type: string) => {
    setTaskType(type);
    setTaskSubType('');
    setSelectedWorkers([]);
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

  // Load CanopyNet assets / equipment when the modal opens.
  useEffect(() => {
    if (!showCreateModal) return;
    if (canopyAssets.length > 0) return;
    let cancelled = false;
    setCanopyAssetsLoading(true);
    canopyNetAPI
      .getAssets()
      .then((raw) => {
        if (cancelled) return;
        const list: Asset[] = (Array.isArray(raw) ? raw : [])
          .map((a) => {
            const rec = asRecord(a);
            return {
              id: Number(rec.id),
              name: String(rec.name ?? rec.asset_name ?? `Asset ${rec.id}`),
              type: String(rec.type ?? rec.category ?? ''),
              status: String(rec.status ?? 'Active'),
            };
          })
          .filter((a) => Number.isFinite(a.id));
        setCanopyAssets(list);
      })
      .catch(() => {
        if (!cancelled) setCanopyAssets([]);
      })
      .finally(() => {
        if (!cancelled) setCanopyAssetsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showCreateModal, canopyAssets.length]);

  // Load CanopyNet phases + blocks when the modal opens.
  useEffect(() => {
    if (!showCreateModal) return;
    if (phases.length > 0) return;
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
          if (!Number.isFinite(block.id)) return;
          if (!Number.isFinite(phaseId)) return;
          (grouped[phaseId] ||= []).push(block);
        });

        if (phaseList.length > 0) {
          setPhases(phaseList);
          setBlocksByPhase(grouped);
        } else {
          // Fallback: single synthetic phase containing the hardcoded blocks.
          setPhases([FALLBACK_PHASE]);
          setBlocksByPhase({ [FALLBACK_PHASE.id]: BLOCKS });
        }
      })
      .finally(() => {
        if (!cancelled) setPhasesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showCreateModal, phases.length]);

  // Blocks available for the currently selected phase (fallback to hardcoded).
  const phaseBlocks = useMemo<Area[]>(() => {
    if (!selectedPhase) return [];
    const blocks = blocksByPhase[selectedPhase.id];
    if (blocks && blocks.length > 0) return blocks;
    return selectedPhase.id === FALLBACK_PHASE.id ? BLOCKS : [];
  }, [selectedPhase, blocksByPhase]);

  const handleSelectPhase = useCallback((phase: TaskPhase) => {
    setSelectedPhase(phase);
    setSelectedArea(null);
  }, []);

  const toggleWorker = useCallback((worker: Worker) => {
    setSelectedWorkers((prev) =>
      prev.some((w) => w.id === worker.id)
        ? prev.filter((w) => w.id !== worker.id)
        : [...prev, worker],
    );
  }, []);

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
    if (selectedWorkers.length === 0) {
      showAlert('Missing Info', 'Please select at least one worker.');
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
    if (!selectedPhase) {
      showAlert('Missing Info', 'Please select a phase.');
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

    const start = startDate.toISOString().split('T')[0];
    const end = endDate.toISOString().split('T')[0];
    const phaseLabel = selectedPhase.name;
    const areaLabel =
      selectedPhase.id === FALLBACK_PHASE.id
        ? selectedArea.name
        : `${selectedPhase.name} · ${selectedArea.name}`;

    // Create one task per selected worker (backend has a single assignee).
    const createdIds: number[] = [];
    const failures: string[] = [];

    try {
      for (const worker of selectedWorkers) {
        const clientRequestId = `tasks-modal-${Date.now()}-${worker.id}-${Math.random().toString(36).slice(2, 8)}`;
        const tempTaskId = -(Date.now() + worker.id);
        const title = `${taskType} - ${taskSubType} - ${areaLabel}`;
        const description = `Phase: ${phaseLabel} · Block: ${selectedArea.name} · Assigned to ${worker.name}`;

        const optimisticTask: Task = {
          id: tempTaskId,
          title,
          description,
          task_type: taskType,
          task_subtype: taskSubType,
          status: 'Pending',
          priority,
          assigned_to_id: worker.id,
          assigned_to_name: worker.name,
          start_date: start,
          end_date: end,
          progress: 0,
          area_id: selectedArea.id,
          area_name: areaLabel,
          asset_id: selectedAsset.id,
          asset_name: selectedAsset.name,
          created_by: 'Supervisor',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...({ client_request_id: clientRequestId } as any),
        };
        addOptimisticTask(optimisticTask);

        try {
          const response = await createTask({
            title,
            description,
            taskType,
            taskSubtype: taskSubType,
            priority,
            assignedToId: worker.id,
            assignedToName: worker.name,
            startDate: start,
            endDate: end,
            areaId: selectedArea.id,
            areaName: areaLabel,
            assetId: selectedAsset.id,
            assetName: selectedAsset.name,
            createdBy: 'Supervisor',
            clientRequestId,
          });

          if (response.success && response.data) {
            reconcileOptimisticTask(tempTaskId, response.data);
            createdIds.push(response.data.id);
          } else {
            removeTask(tempTaskId);
            failures.push(worker.name);
          }
        } catch {
          removeTask(tempTaskId);
          failures.push(worker.name);
        }
      }

      if (createdIds.length > 0 && failures.length === 0) {
        resetForm();
        showAlert(
          'Success',
          createdIds.length === 1
            ? `Task assigned to ${selectedWorkers[0].name}!`
            : `Task assigned to ${createdIds.length} workers in ${phaseLabel}.`,
        );
        return true;
      }

      if (createdIds.length > 0) {
        showAlert(
          'Partially done',
          `Created ${createdIds.length} task(s). Failed for: ${failures.join(', ')}.`,
        );
        return true;
      }

      showAlert('Error', 'Failed to create task. Please try again.');
      return false;
    } catch (error) {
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
    selectedPhase,
    selectedWorkers,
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
    phases,
    phasesLoading,
    phaseBlocks,
    selectedPhase,
    canopyAssets,
    canopyAssetsLoading,
    selectedArea,
    selectedAsset,
    recommendedWorkers,
    recommendedWorkersLoading,
    selectedWorkers,
    submitting,
    showStartDatePicker,
    showEndDatePicker,
    assets,
    setPriority,
    setStartDate,
    setEndDate,
    setSelectedArea,
    setSelectedAsset,
    setRecommendedWorkers,
    setShowStartDatePicker,
    setShowEndDatePicker,
    setTaskType,
    setTaskSubType,
    handleSelectPhase,
    toggleWorker,
    handleTaskTypeSelect,
    handleTaskSubtypeSelect,
    handleCreateTask,
    resetForm,
  };
}
