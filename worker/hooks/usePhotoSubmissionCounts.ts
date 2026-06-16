import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

export const PHOTOS_STORAGE_KEY = 'work_photos_submissions';

export function usePhotoSubmissionCounts() {
  const [photoCounts, setPhotoCounts] = useState<Record<string, number>>({});

  const loadPhotoCounts = useCallback(async () => {
    try {
      const saved =
        Platform.OS === 'web'
          ? localStorage.getItem(PHOTOS_STORAGE_KEY)
          : await AsyncStorage.getItem(PHOTOS_STORAGE_KEY);
      if (!saved) {
        setPhotoCounts({});
        return;
      }
      const submissions = JSON.parse(saved) as Array<{ taskId: string }>;
      const counts: Record<string, number> = {};
      for (const sub of submissions) {
        if (!sub?.taskId) continue;
        const key = String(sub.taskId);
        counts[key] = (counts[key] ?? 0) + 1;
      }
      setPhotoCounts(counts);
    } catch (error) {
      console.log('Error loading photo counts:', error);
      setPhotoCounts({});
    }
  }, []);

  return { photoCounts, loadPhotoCounts };
}
