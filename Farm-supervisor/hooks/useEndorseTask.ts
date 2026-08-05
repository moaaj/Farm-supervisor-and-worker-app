import { updateTaskStatus, type Task } from '@/services/taskService';
import { useTaskStore } from '@/stores/taskStore';
import { showAlert } from '@/utils/platformAlert';
import { useCallback, useState } from 'react';
import { Alert, Platform } from 'react-native';

/**
 * Supervisor-only action: move a worker-completed task ('Completed') to a
 * supervisor-confirmed state ('Verified'). Workers never call this.
 */
export function useEndorseTask() {
  const upsertTask = useTaskStore((state) => state.upsertTask);
  const updateTaskOptimistic = useTaskStore((state) => state.updateTaskOptimistic);
  const rollbackTaskUpdate = useTaskStore((state) => state.rollbackTaskUpdate);
  const [endorsingTaskIds, setEndorsingTaskIds] = useState<Record<number, boolean>>({});

  const handleEndorseTask = useCallback(
    async (task: Task) => {
      if (task.status !== 'Completed' || endorsingTaskIds[task.id]) return;

      const confirmed = await new Promise<boolean>((resolve) => {
        if (Platform.OS === 'web') {
          resolve(window.confirm(`Endorse "${task.title}" as verified?`));
        } else {
          Alert.alert(
            'Verify Task',
            `Confirm "${task.title}" is complete and endorse it as verified?`,
            [
              { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Endorse', style: 'default', onPress: () => resolve(true) },
            ],
          );
        }
      });
      if (!confirmed) return;

      let previous: Task | null = null;
      try {
        setEndorsingTaskIds((prev) => ({ ...prev, [task.id]: true }));
        ({ previous } = updateTaskOptimistic(task.id, { status: 'Verified' }));
        const response = await updateTaskStatus(task.id, 'Verified', task.progress);
        if (response.success && response.data) {
          upsertTask(response.data);
          showAlert('Verified', 'Task endorsed and marked as verified.');
        } else {
          rollbackTaskUpdate(task.id, previous);
          showAlert('Error', response.error || 'Failed to endorse task');
        }
      } catch {
        rollbackTaskUpdate(task.id, previous);
        showAlert('Error', 'Failed to endorse task. Please try again.');
      } finally {
        setEndorsingTaskIds((prev) => {
          const next = { ...prev };
          delete next[task.id];
          return next;
        });
      }
    },
    [endorsingTaskIds, updateTaskOptimistic, upsertTask, rollbackTaskUpdate],
  );

  return { endorsingTaskIds, handleEndorseTask };
}
