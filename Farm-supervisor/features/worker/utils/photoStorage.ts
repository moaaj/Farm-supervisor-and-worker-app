import type { TaskNote } from '@/features/worker/types';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  notesStorageKey,
  progressStorageKey,
} from './taskDetailHelpers';

async function readItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return localStorage.getItem(key);
  return AsyncStorage.getItem(key);
}

async function writeItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    localStorage.setItem(key, value);
    return;
  }
  await AsyncStorage.setItem(key, value);
}

export async function loadTaskNotes(taskId: string): Promise<TaskNote[]> {
  try {
    const saved = await readItem(notesStorageKey(taskId));
    if (!saved) return [];
    const parsed = JSON.parse(saved) as TaskNote[];
    return parsed.map((n) => ({ ...n, timestamp: new Date(n.timestamp) }));
  } catch {
    return [];
  }
}

export async function saveTaskNotes(
  taskId: string,
  notes: TaskNote[],
): Promise<void> {
  try {
    await writeItem(notesStorageKey(taskId), JSON.stringify(notes));
  } catch (error) {
    console.error('Error saving notes:', error);
  }
}

export async function loadTaskProgress(taskId: string): Promise<{
  progress: number;
  status: string;
} | null> {
  try {
    const saved = await readItem(progressStorageKey(taskId));
    if (!saved) return null;
    return JSON.parse(saved) as { progress: number; status: string };
  } catch {
    return null;
  }
}

export async function saveTaskProgress(
  taskId: string,
  progress: number,
  status: string,
): Promise<void> {
  try {
    await writeItem(
      progressStorageKey(taskId),
      JSON.stringify({
        progress,
        status,
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch (error) {
    console.error('Error saving progress:', error);
  }
}
