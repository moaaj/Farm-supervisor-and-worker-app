import type { ActiveTaskOption } from '@/features/worker/hooks/useActiveTasksForUpload';

export function getTaskCategoryFromTitle(title: string): string {
  const lower = title.toLowerCase();
  if (lower.includes('harvest') || lower.includes('ffb') || lower.includes('prune')) {
    return 'harvesting';
  }
  if (lower.includes('fertil') || lower.includes('manur')) return 'manuring';
  if (lower.includes('weed')) return 'weeding';
  if (lower.includes('pest') || lower.includes('disease') || lower.includes('beetle')) {
    return 'pest_control';
  }
  if (lower.includes('tractor') || lower.includes('grabber') || lower.includes('spray')) {
    return 'mechanisation';
  }
  return 'general';
}

export function getTaskCategory(
  taskId: string,
  activeTasks: ActiveTaskOption[],
): string {
  const title = activeTasks.find((t) => t.id === taskId)?.title ?? '';
  return getTaskCategoryFromTitle(title);
}

export function formatSubmissionTimestamp(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
