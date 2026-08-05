import type { Task } from '@/services/taskService';

export const normalizeStatus = (status?: string) =>
  String(status || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const normalizeSearchText = (value?: string | number | null) =>
  String(value ?? '')
    .toLowerCase()
    .trim();

export function filterTasks(
  tasks: Task[],
  searchQuery: string,
  selectedFilter: string,
): Task[] {
  const query = normalizeSearchText(searchQuery);
  return tasks.filter((task) => {
    const searchableText = [
      task.title,
      task.description,
      task.assigned_to_name,
      task.task_type,
      task.task_subtype,
      task.area_name,
      task.asset_name,
      task.priority,
      task.status,
    ]
      .map((value) => normalizeSearchText(value))
      .join(' ');

    const matchesSearch = query.length === 0 || searchableText.includes(query);
    const matchesFilter =
      selectedFilter === 'All' ||
      normalizeStatus(task.status) === normalizeStatus(selectedFilter);
    return matchesSearch && matchesFilter;
  });
}

export const getStatusColor = (status: string) => {
  switch (status) {
    case 'Verified':
      return '#00897B';
    case 'Completed':
      return '#4CAF50';
    case 'In Progress':
      return '#2196F3';
    case 'Pending':
      return '#FF9800';
    case 'Cancelled':
      return '#9E9E9E';
    default:
      return '#666666';
  }
};

export const getPriorityColor = (priority: string) => {
  switch (priority) {
    case 'High':
      return '#F44336';
    case 'Medium':
      return '#FF9800';
    case 'Low':
      return '#4CAF50';
    default:
      return '#666666';
  }
};

export const getTaskProgressPercent = (task: Task): number =>
  Math.max(
    0,
    Math.min(
      100,
      task.status === 'Completed' || task.status === 'Verified'
        ? 100
        : task.status === 'Pending'
          ? 0
          : Number(task.progress || 0),
    ),
  );
