import { PHOTOS_STORAGE_KEY } from '@/features/worker/hooks/usePhotoSubmissionCounts';
import { photosAPI } from '@/features/worker/services/api';
import type { TaskNote, WorkPhotoSubmission } from '@/features/worker/types/photoSubmission';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  notesStorageKey,
  photosSyncKey,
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

export async function loadWorkPhotosForTask(
  taskId: string,
): Promise<WorkPhotoSubmission[]> {
  try {
    const saved = await readItem(PHOTOS_STORAGE_KEY);
    if (!saved) return [];
    const allPhotos = JSON.parse(saved) as WorkPhotoSubmission[];
    return allPhotos
      .filter((p) => p.taskId === taskId)
      .map((p) => ({ ...p, timestamp: new Date(p.timestamp) }));
  } catch {
    return [];
  }
}

export async function syncPhotosToBackend(
  taskId: string,
  photos: WorkPhotoSubmission[],
  workerId: string | undefined,
  workerName: string,
): Promise<void> {
  if (!taskId || !photos.length) return;

  const alreadySynced = await readItem(photosSyncKey(taskId));
  if (alreadySynced === '1') return;

  await Promise.all(
    photos.map((p) =>
      photosAPI
        .upload(p.imageUri, taskId, p.caption, undefined, undefined, {
          workerId: workerId ?? undefined,
          workerName,
          aiResult: p.aiResult
            ? { verified: p.aiResult.verified, confidence: p.aiResult.confidence }
            : undefined,
          gpsVerified: p.gpsVerified ?? undefined,
          gpsDistance: p.gpsDistance ?? undefined,
        })
        .catch(() => undefined),
    ),
  );

  await writeItem(photosSyncKey(taskId), '1');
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
    console.log('Error saving notes:', error);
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
    console.log('Error saving progress:', error);
  }
}

export async function loadPhotoSubmissions(): Promise<WorkPhotoSubmission[]> {
  try {
    const saved = await readItem(PHOTOS_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved) as WorkPhotoSubmission[];
    return parsed.map((s) => ({ ...s, timestamp: new Date(s.timestamp) }));
  } catch {
    return [];
  }
}

export async function savePhotoSubmissions(
  submissions: WorkPhotoSubmission[],
): Promise<void> {
  try {
    await writeItem(PHOTOS_STORAGE_KEY, JSON.stringify(submissions));
  } catch (error) {
    console.log('Error saving submissions:', error);
  }
}
