import { Task, Worker, Location, WorkPhoto, DailyStats, Notification } from '@/features/worker/types';

// Neutral defaults: real data comes from backend, not here
export const currentWorker: Worker = {
  id: '',
  name: '',
  avatar: '',
  role: '',
  phone: '',
  email: '',
  status: 'offline',
};

export const locations: Location[] = [];

// No built-in photo assets or dummy tasks
export const workPhotoAssets: Record<string, any> = {};

export const mockPhotos: WorkPhoto[] = [];

export const tasks: Task[] = [
  {
    id: 'demo-task-1',
    title: 'Weeding - Block A',
    description: 'Remove visible weeds around young palms in Block A.',
    status: 'in_progress',
    priority: 'medium',
    assignedTo: {
      id: 'demo-worker-1',
      name: 'Demo Worker',
      role: 'Field Worker',
      phone: '',
      email: 'test@example.com',
      status: 'online',
    },
    location: {
      id: 'loc-1',
      name: 'Block A',
      address: '',
      latitude: 0,
      longitude: 0,
    },
    dueDate: new Date(Date.now() + 86400000).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    progress: 45,
    photos: [],
    estimatedHours: 4,
  },
  {
    id: 'demo-task-2',
    title: 'FFB Harvest - Block B',
    description: 'Harvest ripe bunches and stack at collection point.',
    status: 'pending',
    priority: 'high',
    assignedTo: {
      id: 'demo-worker-1',
      name: 'Demo Worker',
      role: 'Field Worker',
      phone: '',
      email: 'test@example.com',
      status: 'online',
    },
    location: {
      id: 'loc-2',
      name: 'Block B',
      address: '',
      latitude: 0,
      longitude: 0,
    },
    dueDate: new Date(Date.now() + 2 * 86400000).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    progress: 0,
    photos: [],
    estimatedHours: 6,
  },
];

export const dailyStats: DailyStats[] = [];

export const notifications: Notification[] = [];

export const weeklyProgress = {
  completed: 0,
  total: 0,
  percentage: 0,
};
