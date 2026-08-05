import { useAuth } from '@/features/worker/contexts/AuthContext';
import { tasks as mockTasks } from '@/features/worker/data/mockData';
import { jobsAPI } from '@/features/worker/services/api';
import { taskEvents } from '@/features/worker/services/events';
import {
  jobRowToTask,
  useTaskStore,
} from '@/features/worker/stores/taskStore';
import type { TaskNote, WorkPhotoSubmission } from '@/features/worker/types/photoSubmission';
import { Task } from '@/features/worker/types';
import {
  loadTaskNotes,
  loadTaskProgress,
  loadWorkPhotosForTask,
  saveTaskNotes,
  saveTaskProgress,
  syncPhotosToBackend,
} from '@/features/worker/utils/photoStorage';
import { useFocusEffect, useNavigation } from 'expo-router';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform } from 'react-native';

type BackendStatus = 'Pending' | 'In Progress' | 'Completed';

const STATUS_ORDER: BackendStatus[] = ['Pending', 'In Progress', 'Completed'];

/**
 * Backend enforces Pending -> In Progress -> Completed (no skipping).
 * Build the forward sequence of statuses needed to go from `from` to `to`.
 */
function buildTransitionChain(from: BackendStatus, to: BackendStatus): BackendStatus[] {
  const fromIdx = STATUS_ORDER.indexOf(from);
  const toIdx = STATUS_ORDER.indexOf(to);
  if (fromIdx === -1 || toIdx === -1 || toIdx <= fromIdx) return [to];
  return STATUS_ORDER.slice(fromIdx + 1, toIdx + 1);
}

export function useTaskDetail(taskId: string | undefined) {
  const { user, token } = useAuth();
  const navigation = useNavigation();

  const storeTask = useTaskStore((s) => (taskId ? s.taskMap[taskId] : undefined));
  const upsertTask = useTaskStore((s) => s.upsertTask);
  const updateTaskOptimistic = useTaskStore((s) => s.updateTaskOptimistic);
  const rollbackTaskUpdate = useTaskStore((s) => s.rollbackTaskUpdate);
  const fetchTaskById = useTaskStore((s) => s.fetchTaskById);

  const [task, setTask] = useState<Task | null>(
    () =>
      mockTasks.find((t) => t.id === taskId) ||
      (taskId ? useTaskStore.getState().taskMap[taskId] : undefined) ||
      null,
  );
  const [isUpdating, setIsUpdating] = useState(false);
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [showNotesModal, setShowNotesModal] = useState(false);
  const [currentProgress, setCurrentProgress] = useState(0);
  const [notes, setNotes] = useState('');
  const [taskNotes, setTaskNotes] = useState<TaskNote[]>([]);
  const [taskStatus, setTaskStatus] = useState('in_progress');
  const [workPhotos, setWorkPhotos] = useState<WorkPhotoSubmission[]>([]);

  useEffect(() => {
    if (!taskId) return;
    const fromMock = mockTasks.find((t) => t.id === taskId);
    if (storeTask) {
      setTask(storeTask);
      return;
    }
    if (token && token !== 'demo_token') {
      void fetchTaskById(taskId).then((loaded: Task | null) => {
        setTask(loaded || fromMock || null);
      });
    } else {
      setTask(fromMock || null);
    }
  }, [taskId, token, storeTask, fetchTaskById]);

  const loadSavedData = useCallback(async () => {
    if (!taskId || !task) return;
    try {
      const savedNotes = await loadTaskNotes(taskId);
      setTaskNotes(savedNotes);

      const savedProgress = await loadTaskProgress(taskId);
      if (savedProgress) {
        setCurrentProgress(savedProgress.progress);
        setTaskStatus(savedProgress.status);
      } else {
        setCurrentProgress(task.progress);
        setTaskStatus(task.status);
      }
    } catch {
      if (task) {
        setCurrentProgress(task.progress);
        setTaskStatus(task.status);
      }
    }
  }, [taskId, task]);

  useEffect(() => {
    if (task) void loadSavedData();
  }, [taskId, task?.id, loadSavedData]);

  const loadWorkPhotos = useCallback(async () => {
    if (!taskId) return;
    try {
      const taskPhotos = await loadWorkPhotosForTask(taskId);
      setWorkPhotos(taskPhotos);
      await syncPhotosToBackend(
        taskId,
        taskPhotos,
        user?.id,
        user?.name ?? '',
      );
    } catch {
      setWorkPhotos([]);
    }
  }, [taskId, user?.id, user?.name]);

  useFocusEffect(
    useCallback(() => {
      void loadWorkPhotos();
    }, [loadWorkPhotos]),
  );

  const handleGoBack = useCallback(() => {
    if (navigation.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }, [navigation]);

  const syncStatusToBackend = useCallback(
    async (status: string, progress: number) => {
      if (!taskId || !token || token === 'demo_token') return;
      if (!user?.id) {
        console.log('Skipping status sync: no worker id on session');
        return;
      }
      let previous: Task | null = null;
      try {
        const statusMap: Record<
          string,
          'Pending' | 'In Progress' | 'Completed' | 'Cancelled'
        > = {
          pending: 'Pending',
          in_progress: 'In Progress',
          completed: 'Completed',
          cancelled: 'Cancelled',
        };
        const apiStatus = statusMap[status] || 'Pending';
        ({ previous } = updateTaskOptimistic(String(taskId), {
          status: status as Task['status'],
          progress,
        }));
        const fromStatus = (statusMap[previous?.status ?? 'pending'] ??
          'Pending') as BackendStatus;
        const steps = buildTransitionChain(
          fromStatus,
          apiStatus as BackendStatus,
        );
        let updated: unknown;
        for (let i = 0; i < steps.length; i += 1) {
          const isFinal = i === steps.length - 1;
          updated = await jobsAPI.updateStatus(
            String(taskId),
            steps[i],
            isFinal ? progress : undefined,
            user.id,
          );
        }
        const merged =
          previous != null
            ? {
                ...previous,
                status: status as Task['status'],
                progress,
                updatedAt: new Date().toISOString(),
              }
            : jobRowToTask(updated as Record<string, unknown>);
        upsertTask(merged);
        setTask(merged);
        try {
          taskEvents.emit('taskUpdated', merged);
        } catch {
          // ignore emitter failures
        }
      } catch (error) {
        rollbackTaskUpdate(String(taskId), previous);
        console.log('Error syncing status to backend:', error);
      }
    },
    [taskId, token, user?.id, updateTaskOptimistic, upsertTask, rollbackTaskUpdate],
  );

  const emitLocalTaskUpdate = useCallback(
    (status: string, progress: number) => {
      if (!task) return;
      const updatedLocal = {
        ...task,
        status: status as Task['status'],
        progress,
        updatedAt: new Date().toISOString(),
      };
      upsertTask(updatedLocal);
      setTask(updatedLocal);
      try {
        taskEvents.emit('taskUpdated', updatedLocal);
      } catch {
        // ignore
      }
    },
    [task, upsertTask],
  );

  const openProgressModal = useCallback(() => {
    setShowProgressModal(true);
  }, []);

  const handleUpdateProgress = useCallback(async () => {
    setIsUpdating(true);

    let newStatus = taskStatus;
    if (currentProgress === 100) newStatus = 'completed';
    else if (currentProgress > 0) newStatus = 'in_progress';
    else newStatus = 'pending';

    if (taskId) await saveTaskProgress(taskId, currentProgress, newStatus);
    setTaskStatus(newStatus);
    await syncStatusToBackend(newStatus, currentProgress);

    if (!token || token === 'demo_token') {
      emitLocalTaskUpdate(newStatus, currentProgress);
    }

    if (notes.trim()) {
      const newNote: TaskNote = {
        id: `note_${Date.now()}`,
        text: notes.trim(),
        progress: currentProgress,
        timestamp: new Date(),
        userName: user?.name || 'Worker',
      };
      const updatedNotes = [newNote, ...taskNotes];
      setTaskNotes(updatedNotes);
      if (taskId) await saveTaskNotes(taskId, updatedNotes);
    }

    setIsUpdating(false);
    setShowProgressModal(false);

    if (Platform.OS === 'web') {
      alert(
        `Progress updated to ${currentProgress}%!${notes ? ' Note saved.' : ''}`,
      );
    } else {
      Alert.alert(
        '✅ Progress Updated!',
        `Task progress is now ${currentProgress}%${notes ? '\n\nYour note has been saved.' : ''}`,
        [{ text: 'OK' }],
      );
    }
    setNotes('');
  }, [
    taskStatus,
    currentProgress,
    taskId,
    syncStatusToBackend,
    token,
    emitLocalTaskUpdate,
    notes,
    taskNotes,
    user?.name,
  ]);

  const handleAddNote = useCallback(async () => {
    if (!notes.trim()) {
      if (Platform.OS === 'web') alert('Please enter a note');
      else Alert.alert('Error', 'Please enter a note');
      return;
    }

    const newNote: TaskNote = {
      id: `note_${Date.now()}`,
      text: notes.trim(),
      progress: currentProgress,
      timestamp: new Date(),
      userName: user?.name || 'Worker',
    };

    const updatedNotes = [newNote, ...taskNotes];
    setTaskNotes(updatedNotes);
    if (taskId) await saveTaskNotes(taskId, updatedNotes);

    setNotes('');
    setShowNotesModal(false);

    if (Platform.OS !== 'web') {
      Alert.alert('✅ Note Saved!', 'Your note has been added to this task.');
    }
  }, [notes, currentProgress, user?.name, taskNotes, taskId]);

  const handleDeleteNote = useCallback(
    (noteId: string) => {
      const confirmDelete = async () => {
        const updatedNotes = taskNotes.filter((n) => n.id !== noteId);
        setTaskNotes(updatedNotes);
        if (taskId) await saveTaskNotes(taskId, updatedNotes);
      };

      if (Platform.OS === 'web') {
        if (confirm('Delete this note?')) void confirmDelete();
      } else {
        Alert.alert('Delete Note', 'Are you sure you want to delete this note?', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => void confirmDelete() },
        ]);
      }
    },
    [taskNotes, taskId],
  );

  const handleCompleteTask = useCallback(() => {
    const confirmComplete = () => {
      setCurrentProgress(100);
      setTaskStatus('completed');
      void syncStatusToBackend('completed', 100);
      if (!token || token === 'demo_token') {
        emitLocalTaskUpdate('completed', 100);
      }
      if (Platform.OS === 'web') {
        alert('Task marked as complete!');
      } else {
        Alert.alert(
          '🎉 Task Completed!',
          'Great job! This task has been marked as complete.',
        );
      }
    };

    if (Platform.OS === 'web') {
      if (confirm('Mark this task as complete?')) confirmComplete();
    } else {
      Alert.alert(
        'Complete Task',
        'Are you sure you want to mark this task as complete?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Complete', style: 'default', onPress: confirmComplete },
        ],
      );
    }
  }, [syncStatusToBackend, token, emitLocalTaskUpdate]);

  const handleStartTask = useCallback(() => {
    setTaskStatus('in_progress');
    setCurrentProgress(10);
    if (Platform.OS !== 'web') {
      Alert.alert('🚀 Task Started!', 'Good luck with your work!');
    }
  }, []);

  return {
    user,
    task,
    taskStatus,
    currentProgress,
    setCurrentProgress,
    taskNotes,
    workPhotos,
    isUpdating,
    showProgressModal,
    setShowProgressModal,
    showNotesModal,
    setShowNotesModal,
    notes,
    setNotes,
    handleGoBack,
    openProgressModal,
    handleUpdateProgress,
    handleAddNote,
    handleDeleteNote,
    handleCompleteTask,
    handleStartTask,
  };
}
