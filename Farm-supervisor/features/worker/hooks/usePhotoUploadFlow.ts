import type { ActiveTaskOption } from '@/features/worker/hooks/useActiveTasksForUpload';
import { ensureBackendHealthy, photosAPI } from '@/features/worker/services/api';
import type { AIAnalysisResult, GPSLocation, WorkPhotoSubmission } from '@/features/worker/types/photoSubmission';
import { getTaskCategory } from '@/features/worker/utils/uploadHelpers';
import {
  loadPhotoSubmissions,
  savePhotoSubmissions,
} from '@/features/worker/utils/photoStorage';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Animated, Platform } from 'react-native';

export function usePhotoUploadFlow(
  activeTasks: ActiveTaskOption[],
  options?: { workerId?: string | null; workerName?: string },
) {
  const [selectedTask, setSelectedTask] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<'idle' | 'scanning' | 'success' | 'failed'>('idle');
  const [aiResult, setAiResult] = useState<AIAnalysisResult | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [gpsLocation, setGpsLocation] = useState<GPSLocation | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'fetching' | 'success' | 'failed'>('idle');
  const [gpsVerified, setGpsVerified] = useState<boolean | null>(null);
  const [gpsDistance, setGpsDistance] = useState<number | null>(null);
  const [submissions, setSubmissions] = useState<WorkPhotoSubmission[]>([]);
  const [showSubmissions, setShowSubmissions] = useState(false);

  const progressAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const loadSavedSubmissions = useCallback(async () => {
    const saved = await loadPhotoSubmissions();
    setSubmissions(saved);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadSavedSubmissions();
    }, [loadSavedSubmissions]),
  );

  useEffect(() => {
    if (gpsStatus === 'fetching') {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.2, duration: 500, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
        ]),
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [gpsStatus, pulseAnim]);

  const getGPSLocation = useCallback(async (): Promise<GPSLocation | null> => {
    setGpsStatus('fetching');
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'GPS permission is required to verify your work location.');
        setGpsStatus('failed');
        return null;
      }
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const gps: GPSLocation = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        accuracy: location.coords.accuracy,
      };
      setGpsLocation(gps);
      setGpsStatus('success');
      return gps;
    } catch (error) {
      console.error('GPS Error:', error);
      setGpsStatus('failed');
      Alert.alert('GPS Error', 'Failed to get your location. Please try again.');
      return null;
    }
  }, []);

  const verifyGPS = useCallback(async (_taskId: string, gps: GPSLocation) => {
    try {
      if (!gps) {
        setGpsVerified(true);
        setGpsDistance(0);
        return;
      }
      setGpsVerified(true);
      setGpsDistance(0);
    } catch (error) {
      console.error('GPS verification error:', error);
    }
  }, []);

  const requestPermissions = useCallback(async () => {
    if (Platform.OS !== 'web') {
      const { status: cameraStatus } = await ImagePicker.requestCameraPermissionsAsync();
      const { status: mediaStatus } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (cameraStatus !== 'granted' || mediaStatus !== 'granted') {
        Alert.alert(
          'Permissions Required',
          'Camera and media library permissions are needed to upload work photos.',
          [{ text: 'OK' }],
        );
        return false;
      }
    }
    return true;
  }, []);

  const resetCaptureState = useCallback(() => {
    setSelectedImage(null);
    setAiStatus('idle');
    setAiResult(null);
    setGpsLocation(null);
    setGpsStatus('idle');
    setGpsVerified(null);
    setGpsDistance(null);
  }, []);

  const handlePickImage = useCallback(
    async (useCamera: boolean) => {
      const hasPermission = await requestPermissions();
      if (!hasPermission && Platform.OS !== 'web') return;

      let gps: GPSLocation | null = null;
      if (Platform.OS !== 'web') {
        gps = await getGPSLocation();
      } else {
        try {
          setGpsStatus('fetching');
          if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
              (position) => {
                const webGps: GPSLocation = {
                  latitude: position.coords.latitude,
                  longitude: position.coords.longitude,
                  accuracy: position.coords.accuracy,
                };
                setGpsLocation(webGps);
                setGpsStatus('success');
                if (selectedTask) void verifyGPS(selectedTask, webGps);
              },
              () => setGpsStatus('failed'),
            );
          }
        } catch {
          setGpsStatus('failed');
        }
      }

      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
        base64: Platform.OS === 'web',
      };

      try {
        let result;
        if (useCamera) {
          if (Platform.OS === 'web') {
            Alert.alert('Camera', 'Camera capture is not supported in web browser. Please use Gallery instead.');
            return;
          }
          result = await ImagePicker.launchCameraAsync(options);
        } else {
          result = await ImagePicker.launchImageLibraryAsync(options);
        }

        if (!result.canceled && result.assets?.length) {
          const uri = result.assets[0].uri;
          setSelectedImage(uri);
          setAiResult({
            verified: true,
            confidence: 100,
            category: selectedTask ? getTaskCategory(selectedTask, activeTasks) : 'general',
            summary: 'Photo ready for upload.',
            detected_items: [],
            work_evidence: [],
            quality_issues: [],
          });
          setAiStatus('success');
          if (selectedTask && gps) void verifyGPS(selectedTask, gps);
        }
      } catch (error) {
        console.error('Image picker error:', error);
        Alert.alert('Error', 'Failed to pick image. Please try again.');
      }
    },
    [requestPermissions, getGPSLocation, selectedTask, verifyGPS, activeTasks],
  );

  const requireTaskSelected = useCallback((message: string) => {
    if (selectedTask) return true;
    if (Platform.OS === 'web') alert(message);
    else Alert.alert('Select Task', message);
    return false;
  }, [selectedTask]);

  const openGallery = useCallback(async () => {
    if (!requireTaskSelected('Please select a task first before uploading work proof.')) return;
    await handlePickImage(false);
  }, [requireTaskSelected, handlePickImage]);

  const openCamera = useCallback(async () => {
    if (!requireTaskSelected('Please select a task first before capturing work proof.')) return;
    if (Platform.OS === 'web') {
      alert('Camera is not available on web. Please select from gallery.');
      return;
    }
    await handlePickImage(true);
  }, [requireTaskSelected, handlePickImage]);

  const handleFinalSubmit = useCallback(async () => {
    if (!selectedImage || !selectedTask) {
      Alert.alert('Missing Data', 'Please select a task and capture an image.');
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    progressAnim.setValue(0);

    Animated.timing(progressAnim, {
      toValue: 1,
      duration: 2500,
      useNativeDriver: false,
    }).start();

    const interval = setInterval(() => {
      setUploadProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          return 100;
        }
        return prev + 5;
      });
    }, 120);

    try {
      const healthy = await ensureBackendHealthy();
      if (!healthy) {
        throw new Error('Backend is unreachable. Please check server and API URL.');
      }

      setUploadProgress(25);
      const uploadResponse: { data?: Record<string, unknown> } & Record<string, unknown> =
        await photosAPI.upload(
          selectedImage,
          selectedTask,
          caption || undefined,
          gpsLocation?.latitude,
          gpsLocation?.longitude,
          {
            workerId: options?.workerId ?? undefined,
            workerName: options?.workerName ?? undefined,
            aiResult: aiResult
              ? { verified: aiResult.verified, confidence: aiResult.confidence }
              : undefined,
            gpsVerified: gpsVerified ?? undefined,
            gpsDistance: gpsDistance ?? undefined,
          },
        );
      setUploadProgress(85);

      const data = uploadResponse?.data ?? uploadResponse;
      const imageUrl =
        (data?.image_url as string) ||
        (data?.imageUrl as string) ||
        (data?.url as string) ||
        (data?.photo_url as string) ||
        (data?.secure_url as string) ||
        selectedImage;

      clearInterval(interval);
      setUploadProgress(100);
      setIsUploading(false);

      const taskTitle =
        activeTasks.find((t) => t.id === selectedTask)?.title || 'Unknown Task';

      const newSubmission: WorkPhotoSubmission = {
        id: String(data?.id ?? `sub_${Date.now()}`),
        taskId: selectedTask,
        taskTitle,
        imageUri: imageUrl,
        imageUrl,
        caption,
        timestamp: new Date(),
        aiResult,
        gpsVerified,
        gpsDistance,
      };

      const updatedSubmissions = [newSubmission, ...submissions];
      setSubmissions(updatedSubmissions);
      void savePhotoSubmissions(updatedSubmissions);

      if (Platform.OS === 'web') {
        alert(`Upload successful for "${taskTitle}".`);
      } else {
        Alert.alert('Upload Successful', `Work proof for "${taskTitle}" has been submitted.`);
      }

      resetCaptureState();
      setSelectedTask(null);
      setCaption('');
      setUploadProgress(0);
    } catch (error) {
      clearInterval(interval);
      setIsUploading(false);
      const message =
        error instanceof Error
          ? error.message
          : 'Could not upload work proof. Please try again.';
      Alert.alert('Upload Failed', message);
      if (__DEV__) console.error('Upload error:', error);
    }
  }, [
    selectedImage,
    selectedTask,
    progressAnim,
    caption,
    gpsLocation,
    activeTasks,
    aiResult,
    gpsVerified,
    gpsDistance,
    submissions,
    resetCaptureState,
    options?.workerId,
    options?.workerName,
  ]);

  const getGPSStatusColor = useCallback(
    (neonBlue: string, neonGreen: string, neonRed: string, textMuted: string) => {
      if (gpsStatus === 'fetching') return neonBlue;
      if (gpsStatus === 'success') return gpsVerified ? neonGreen : neonRed;
      if (gpsStatus === 'failed') return neonRed;
      return textMuted;
    },
    [gpsStatus, gpsVerified],
  );

  return {
    selectedTask,
    setSelectedTask,
    caption,
    setCaption,
    selectedImage,
    aiStatus,
    aiResult,
    isUploading,
    uploadProgress,
    gpsLocation,
    gpsStatus,
    gpsVerified,
    gpsDistance,
    submissions,
    showSubmissions,
    setShowSubmissions,
    progressAnim,
    pulseAnim,
    openGallery,
    openCamera,
    handleFinalSubmit,
    resetCaptureState,
    getGPSStatusColor,
  };
}
