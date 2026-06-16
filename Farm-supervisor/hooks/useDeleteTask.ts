import { deleteTask, type Task } from '@/services/taskService';
import { useTaskStore } from '@/stores/taskStore';
import { confirmAction, showAlert } from '@/utils/platformAlert';
import { useCallback, useState } from 'react';
import { Alert, Platform } from 'react-native';

export function useDeleteTask() {
  const removeTask = useTaskStore((state) => state.removeTask);
  const [deletingTaskIds, setDeletingTaskIds] = useState<
    Record<number, boolean>
  >({});

  const handleDeleteTask = useCallback(
    async (task: Task) => {
      if (deletingTaskIds[task.id]) return;

      const confirmed = await confirmAction(
        'Delete Task',
        `Are you sure you want to delete "${task.title}"?`,
      );
      if (!confirmed) return;

      try {
        setDeletingTaskIds((prev) => ({ ...prev, [task.id]: true }));
        const response = await deleteTask(task.id);
        if (response.success) {
          removeTask(task.id);
          if (Platform.OS === 'web') {
            alert('Task deleted successfully!');
          } else {
            Alert.alert('Success', 'Task deleted successfully!');
          }
        } else if (Platform.OS === 'web') {
          alert(response.error || 'Failed to delete task');
        } else {
          Alert.alert('Error', response.error || 'Failed to delete task');
        }
      } catch {
        if (Platform.OS === 'web') {
          alert('Failed to delete task. Please try again.');
        } else {
          Alert.alert('Error', 'Failed to delete task. Please try again.');
        }
      } finally {
        setDeletingTaskIds((prev) => {
          const next = { ...prev };
          delete next[task.id];
          return next;
        });
      }
    },
    [deletingTaskIds, removeTask],
  );

  return { deletingTaskIds, handleDeleteTask };
}
