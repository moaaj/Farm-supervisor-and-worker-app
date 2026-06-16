export const QUICK_PROGRESS = [0, 25, 50, 75, 100] as const;

export function formatTaskDate(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatNoteTime(date: Date): string {
  const now = new Date();
  const diff = now.getTime() - new Date(date).getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return new Date(date).toLocaleDateString();
}

export function getPriorityColor(
  priority: string,
  colors: { error: string; warning: string; info: string; text: string },
): string {
  switch (priority) {
    case 'urgent':
      return colors.error;
    case 'high':
      return colors.warning;
    case 'medium':
      return colors.info;
    default:
      return colors.text;
  }
}

export function getStatusColor(
  status: string,
  colors: { primary: string; warning: string; textMuted: string },
): string {
  switch (status) {
    case 'completed':
      return '#22c55e';
    case 'in_progress':
      return colors.primary;
    case 'pending':
      return colors.warning;
    default:
      return colors.textMuted;
  }
}

export function notesStorageKey(taskId: string) {
  return `task_notes_${taskId}`;
}

export function progressStorageKey(taskId: string) {
  return `task_progress_${taskId}`;
}

export function photosSyncKey(taskId: string) {
  return `task_photos_synced_${taskId}`;
}
