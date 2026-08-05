import type { Area } from '@/services/taskService';

export const TASK_TYPES = [
  'General Work',
  'Harvesting',
  'Manuring',
  'Weeding',
  'Pest & Disease',
  'Mechanisation Fleet',
] as const;

export const TASK_SUBTYPES: Record<string, string[]> = {
  'General Work': [
    'Security Personnel',
    'Gardeners / Line Sweeper',
    'Mechanical Work',
    'Electrical Work',
    'Apprentice',
  ],
  Harvesting: ['Harvester', 'Loose Fruit Collection', 'Pruning'],
  Manuring: ['Fertilizer Application', 'Transporting Fertilizers'],
  Weeding: ['Circle / Path', 'Selective', 'Blanket'],
  'Pest & Disease': ['Pest & Disease Census', 'Pest & Disease Control'],
  'Mechanisation Fleet': ['Badang A', 'Badang B', 'Badang C', 'Tractor A'],
};

export const TASK_STATUS_FILTERS = ['All', 'Pending', 'In Progress', 'Completed', 'Verified'] as const;

export const BLOCKS: Area[] = Array.from({ length: 26 }, (_, i) => ({
  id: i + 1,
  name: `Block ${String.fromCharCode(65 + i)}`,
  description: '',
}));
