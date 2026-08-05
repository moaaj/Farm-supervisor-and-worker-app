import { Task } from '@/features/worker/types';

export type FilterStatus = 'all' | 'pending' | 'in_progress' | 'completed';

export const TASK_STATUS_FILTERS: { label: string; value: FilterStatus }[] = [
  { label: 'Pending', value: 'pending' },
  { label: 'In Progress', value: 'in_progress' },
  { label: 'Completed', value: 'completed' },
];

export function filterWorkerTasks(
  tasks: Task[],
  searchQuery: string,
  activeFilter: FilterStatus,
): Task[] {
  const query = searchQuery.toLowerCase();
  return tasks.filter((task) => {
    const matchesSearch =
      task.title.toLowerCase().includes(query) ||
      task.location.name.toLowerCase().includes(query);
    const matchesFilter =
      activeFilter === 'all' || task.status === activeFilter;
    return matchesSearch && matchesFilter;
  });
}

export function computeTaskStats(tasks: Task[]) {
  return {
    total: tasks.length,
    completed: tasks.filter((t) => t.status === 'completed').length,
    inProgress: tasks.filter((t) => t.status === 'in_progress').length,
    pending: tasks.filter((t) => t.status === 'pending').length,
  };
}

export const getStatusBadgeVariant = (
  status: Task['status'],
): 'default' | 'success' | 'primary' | 'info' => {
  switch (status) {
    case 'completed':
      return 'success';
    case 'in_progress':
      return 'primary';
    case 'verified':
      return 'info';
    default:
      return 'default';
  }
};

export const getPriorityBadgeVariant = (
  priority: Task['priority'],
): 'default' | 'error' | 'warning' | 'info' => {
  switch (priority) {
    case 'urgent':
      return 'error';
    case 'high':
      return 'warning';
    case 'medium':
      return 'info';
    default:
      return 'default';
  }
};

export function formatDueDate(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffHours = Math.round(
    (date.getTime() - now.getTime()) / (1000 * 60 * 60),
  );
  if (diffHours < 0) return 'Overdue';
  if (diffHours < 24) return `${diffHours}h left`;
  const diffDays = Math.round(diffHours / 24);
  return `${diffDays}d left`;
}

export function formatAssignedTime(dateString: string): string {
  const d = new Date(dateString);
  return d.toLocaleString(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}
