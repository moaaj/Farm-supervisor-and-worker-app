import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';

import { Button } from '@/components/ui/Button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors, FontSizes, FontWeights, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { tasks as mockTasks } from '@/data/mockData';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ensureBackendHealthy, jobsAPI, photosAPI } from '@/services/api';

// --- GAMING THEME CONSTANTS ---
const NEON_GREEN = '#00FF41';
const NEON_RED = '#FF3131';
const NEON_BLUE = '#00D4FF';
const DARK_BG = '#111111';

interface GPSLocation {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

interface AIAnalysisResult {
  verified: boolean;
  confidence: number;
  category: string;
  detected_items?: string[];
  work_evidence?: string[];
  quality_issues?: string[];
  summary: string;
}

interface Submission {
  id: string;
  taskId: string;
  taskTitle: string;
  imageUri: string;
  imageUrl?: string;
  caption: string;
  timestamp: Date;
  aiResult: AIAnalysisResult | null;
  gpsVerified: boolean | null;
  gpsDistance: number | null;
}

interface ActiveTask {
  id: string;
  title: string;
  status: string;
}

export default function UploadScreen() {
  const colorScheme = useColorScheme() ?? 'dark';
  const colors = Colors[colorScheme];
  const { user, token } = useAuth();
  const workerId = user?.id ?? null;
  const hasRealToken = !!token && token !== 'demo_token';

  // --- STATE ---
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
  
  // --- SUBMISSIONS LIST ---
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [showSubmissions, setShowSubmissions] = useState(false);

  // --- ACTIVE TASKS FROM BACKEND ---
  const [activeTasks, setActiveTasks] = useState<ActiveTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);

  // --- ANIMATION REFS ---
  const progressAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  
  // Storage key for work photos
  const PHOTOS_STORAGE_KEY = 'work_photos_submissions';

  // Load active tasks for this worker from backend
  const loadActiveTasks = useCallback(() => {
    try {
      if (!workerId) {
        setActiveTasks([]);
        return;
      }
      if (!hasRealToken) {
        setActiveTasks(
          mockTasks
            .filter((t) => t.status === 'pending' || t.status === 'in_progress')
            .map((t) => ({ id: String(t.id), title: t.title, status: t.status }))
        );
        return;
      }
      setLoadingTasks(true);
      ensureBackendHealthy()
        .then((healthy) => {
          if (!healthy) {
            setActiveTasks([]);
            return Promise.reject(new Error('Backend health check failed'));
          }
          return jobsAPI.getAll({ workerId });
        })
        .then((rows: any) => {
          const list: any[] = Array.isArray(rows) ? rows : [];
          const active = list.filter(
            (t) => t.status === 'Pending' || t.status === 'In Progress'
          );
          setActiveTasks(
            active.map((t) => ({
              id: String(t.id),
              title: t.title || 'Task',
              status: t.status || 'Pending',
            }))
          );
        })
        .catch((err) => {
          console.log('Error loading active tasks:', err?.message || err);
          setActiveTasks([]);
        })
        .finally(() => setLoadingTasks(false));
    } catch (error) {
      console.log('Error loading active tasks:', error);
      setActiveTasks([]);
      setLoadingTasks(false);
    }
  }, [workerId, hasRealToken]);

  // Load saved submissions & active tasks when screen is focused
  useFocusEffect(
    useCallback(() => {
      loadSavedSubmissions();
      loadActiveTasks();
    }, [loadActiveTasks])
  );

  // Load submissions from storage
  const loadSavedSubmissions = async () => {
    try {
      const saved = Platform.OS === 'web'
        ? localStorage.getItem(PHOTOS_STORAGE_KEY)
        : await AsyncStorage.getItem(PHOTOS_STORAGE_KEY);
      
      if (saved) {
        const parsed = JSON.parse(saved);
        setSubmissions(parsed.map((s: any) => ({ ...s, timestamp: new Date(s.timestamp) })));
      }
    } catch (error) {
      console.log('Error loading submissions:', error);
    }
  };

  // Save submissions to storage
  const saveSubmissions = async (newSubmissions: Submission[]) => {
    try {
      const data = JSON.stringify(newSubmissions);
      if (Platform.OS === 'web') {
        localStorage.setItem(PHOTOS_STORAGE_KEY, data);
      } else {
        await AsyncStorage.setItem(PHOTOS_STORAGE_KEY, data);
      }
    } catch (error) {
      console.log('Error saving submissions:', error);
    }
  };

  // Start pulse animation for GPS
  useEffect(() => {
    if (gpsStatus === 'fetching') {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.2, duration: 500, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [gpsStatus]);

  // --- GET GPS LOCATION ---
  const getGPSLocation = async (): Promise<GPSLocation | null> => {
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
  };

  // Helper to get task category
  const getTaskCategory = (taskId: string): string => {
    const title =
      activeTasks.find((t) => t.id === taskId)?.title?.toLowerCase() || '';
    if (title.includes('harvest') || title.includes('ffb') || title.includes('prune')) return 'harvesting';
    if (title.includes('fertil') || title.includes('manur')) return 'manuring';
    if (title.includes('weed')) return 'weeding';
    if (title.includes('pest') || title.includes('disease') || title.includes('beetle')) return 'pest_control';
    if (title.includes('tractor') || title.includes('grabber') || title.includes('spray')) return 'mechanisation';
    return 'general';
  };

  // --- GPS VERIFICATION ---
  const verifyGPS = async (taskId: string, gps: GPSLocation) => {
    try {
      // For demo: treat GPS as valid once we have a reading.
      if (!gps) {
        setGpsVerified(true);
        setGpsDistance(0);
        return;
      }
      setGpsVerified(true);
      setGpsDistance(0);

      /* 
      // PRODUCTION: Uncomment to use real GPS verification API
      const response = await fetch(`${API_BASE_URL}/ai/verify-gps`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task_id: taskId,
          actual_latitude: gps.latitude,
          actual_longitude: gps.longitude,
        }),
      });
      const data = await response.json();
      setGpsVerified(data.verification.is_valid);
      setGpsDistance(data.verification.distance_meters);
      */
    } catch (error) {
      console.error('GPS verification error:', error);
    }
  };

  // Haversine formula
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371e3;
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  };

  // --- REQUEST PERMISSIONS ---
  const requestPermissions = async () => {
    if (Platform.OS !== 'web') {
      const { status: cameraStatus } = await ImagePicker.requestCameraPermissionsAsync();
      const { status: mediaStatus } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      
      if (cameraStatus !== 'granted' || mediaStatus !== 'granted') {
        Alert.alert(
          'Permissions Required',
          'Camera and media library permissions are needed to upload work photos.',
          [{ text: 'OK' }]
        );
        return false;
      }
    }
    return true;
  };

  // --- IMAGE PICKER HANDLERS ---
  const handlePickImage = async (useCamera: boolean) => {
    // Request permissions first
    const hasPermission = await requestPermissions();
    if (!hasPermission && Platform.OS !== 'web') return;

    // Get GPS location (non-blocking on web)
    let gps: GPSLocation | null = null;
    if (Platform.OS !== 'web') {
      gps = await getGPSLocation();
    } else {
      // On web, try to get location but don't block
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
              if (selectedTask) {
                verifyGPS(selectedTask, webGps);
              }
            },
            () => {
              setGpsStatus('failed');
            }
          );
        }
      } catch (e) {
        setGpsStatus('failed');
      }
    }
    
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
      base64: Platform.OS === 'web', // Get base64 on web for easier handling
    };

    try {
      let result;
      
      if (useCamera) {
        // Camera - only works on native
        if (Platform.OS === 'web') {
          Alert.alert('Camera', 'Camera capture is not supported in web browser. Please use Gallery instead.');
          return;
        }
        result = await ImagePicker.launchCameraAsync(options);
      } else {
        // Gallery - works on all platforms
        result = await ImagePicker.launchImageLibraryAsync(options);
      }

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const uri = asset.uri;

        console.log('Image selected:', uri);
        setSelectedImage(uri);

        // AI verification removed - photos are ready to upload immediately
        setAiResult({
          verified: true,
          confidence: 100,
          category: selectedTask ? getTaskCategory(selectedTask) : 'general',
          summary: 'Photo ready for upload.',
          detected_items: [],
          work_evidence: [],
          quality_issues: [],
        });
        setAiStatus('success');

        // Verify GPS if task selected and GPS available
        if (selectedTask && gps) {
          verifyGPS(selectedTask, gps);
        }
      }
    } catch (error) {
      console.error('Image picker error:', error);
      Alert.alert('Error', 'Failed to pick image. Please try again.');
    }
  };

  // Direct gallery picker for easier access
  const openGallery = async () => {
    if (!selectedTask) {
      if (Platform.OS === 'web') {
        alert('Please select a task first before uploading work proof.');
      } else {
        Alert.alert('Select Task', 'Please select a task first before uploading work proof.');
      }
      return;
    }
    await handlePickImage(false);
  };

  // Direct camera for native apps
  const openCamera = async () => {
    if (!selectedTask) {
      if (Platform.OS === 'web') {
        alert('Please select a task first before capturing work proof.');
      } else {
        Alert.alert('Select Task', 'Please select a task first before capturing work proof.');
      }
      return;
    }
    if (Platform.OS === 'web') {
      alert('Camera is not available on web. Please select from gallery.');
      return;
    }
    await handlePickImage(true);
  };

  // --- FINAL UPLOAD ---
  const handleFinalSubmit = async () => {
    if (!selectedImage || !selectedTask) {
      Alert.alert('Missing Data', 'Please select a task and capture an image.');
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    progressAnim.setValue(0);

    // Visual Progress Animation (UI hint only; network progress is not exposed by fetch RN)
    Animated.timing(progressAnim, {
      toValue: 1,
      duration: 2500,
      useNativeDriver: false,
    }).start();

    // Percentage Counter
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
      const uploadResponse: any = await photosAPI.upload(
        selectedImage,
        selectedTask,
        caption || undefined,
        gpsLocation?.latitude,
        gpsLocation?.longitude,
      );
      setUploadProgress(85);

      const data = uploadResponse?.data ?? uploadResponse;
      const imageUrl =
        data?.image_url ||
        data?.imageUrl ||
        data?.url ||
        data?.photo_url ||
        data?.secure_url ||
        selectedImage;

      clearInterval(interval);
      setUploadProgress(100);
      setIsUploading(false);

      const newSubmission: Submission = {
        id: String(data?.id ?? `sub_${Date.now()}`),
        taskId: selectedTask,
        taskTitle:
          activeTasks.find((t) => t.id === selectedTask)?.title ||
          'Unknown Task',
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
      saveSubmissions(updatedSubmissions);

      const taskTitle =
        activeTasks.find((t) => t.id === selectedTask)?.title ||
        'Selected task';
      if (Platform.OS === 'web') {
        alert(`Upload successful for "${taskTitle}".`);
      } else {
        Alert.alert('Upload Successful', `Work proof for "${taskTitle}" has been submitted.`);
      }

      setSelectedImage(null);
      setAiStatus('idle');
      setAiResult(null);
      setSelectedTask(null);
      setCaption('');
      setUploadProgress(0);
      setGpsLocation(null);
      setGpsStatus('idle');
      setGpsVerified(null);
      setGpsDistance(null);

    } catch (error) {
      clearInterval(interval);
      setIsUploading(false);
      const message = error instanceof Error ? error.message : 'Could not upload work proof. Please try again.';
      Alert.alert('Upload Failed', message);
      if (__DEV__) console.error('Upload error:', error);
    }
  };

  const getGPSStatusColor = () => {
    if (gpsStatus === 'fetching') return NEON_BLUE;
    if (gpsStatus === 'success') return gpsVerified ? NEON_GREEN : NEON_RED;
    if (gpsStatus === 'failed') return NEON_RED;
    return colors.textMuted;
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: 10 }]}>
      <ScrollView showsVerticalScrollIndicator={false}>
        
        {/* Header */}
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Upload Work</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Worker ID: #7712</Text>
        </View>

        {/* 1. Task Selection */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Active Protocol</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.taskScroll}
          contentContainerStyle={styles.taskScrollContent}
        >
          {loadingTasks ? (
            <Text style={[styles.taskChipText, { color: colors.textMuted }]}>
              Loading tasks...
            </Text>
          ) : activeTasks.length === 0 ? (
            <Text style={[styles.taskChipText, { color: colors.textMuted }]}>
              No active tasks yet. Accept a job from your tasks list first.
            </Text>
          ) : (
            activeTasks.map((task) => (
              <TouchableOpacity
                key={task.id}
                style={[
                  styles.taskChip,
                  {
                    backgroundColor:
                      selectedTask === task.id
                        ? colors.primary
                        : colors.backgroundSecondary,
                    borderColor:
                      selectedTask === task.id ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => setSelectedTask(task.id)}
              >
                <Text
                  style={[
                    styles.taskChipText,
                    { color: selectedTask === task.id ? '#FFFFFF' : colors.text },
                  ]}
                >
                  {task.title}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>

        {/* 2. Photo Viewport */}
        <View style={styles.photoSection}>
          {selectedImage ? (
            <View style={[styles.scannerContainer, { borderColor: NEON_GREEN }]}>
              <Image source={{ uri: selectedImage }} style={styles.scannerImage} contentFit="cover" />
              {/* GPS Badge */}
              {gpsStatus !== 'idle' && (
                <Animated.View 
                  style={[
                    styles.gpsBadge, 
                    { 
                      backgroundColor: getGPSStatusColor(),
                      transform: [{ scale: pulseAnim }]
                    }
                  ]}
                >
                  <IconSymbol name="location.fill" size={14} color="#FFFFFF" />
                  <Text style={styles.gpsBadgeText}>
                    {gpsStatus === 'fetching' ? 'GPS...' : 
                     gpsVerified ? `${gpsDistance}m ✓` : `${gpsDistance}m ✗`}
                  </Text>
                </Animated.View>
              )}
            </View>
          ) : (
            <View style={[styles.uploadBox, { backgroundColor: colors.backgroundSecondary, borderColor: selectedTask ? colors.primary : colors.border }]}>
              <IconSymbol name="camera.viewfinder" size={40} color={selectedTask ? colors.primary : colors.textMuted} />
              <Text style={[styles.uploadTitle, { color: colors.text }]}>
                {selectedTask ? 'Upload Work Proof' : 'Select a Task First'}
              </Text>
              <Text style={[styles.uploadHint, { color: colors.textMuted }]}>
                {selectedTask ? 'Click the button below to add your work photo' : 'Pick a task from the list above'}
              </Text>
              
              {/* Action Buttons - Always show gallery button */}
              <View style={styles.uploadButtonsRow}>
                {Platform.OS !== 'web' && selectedTask && (
                  <TouchableOpacity 
                    style={[styles.uploadActionBtn, { backgroundColor: colors.primary }]}
                    onPress={openCamera}
                  >
                    <IconSymbol name="camera.fill" size={20} color="#FFFFFF" />
                    <Text style={styles.uploadActionText}>Camera</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity 
                  style={[
                    styles.uploadActionBtn, 
                    { 
                      backgroundColor: selectedTask ? NEON_BLUE : '#666',
                      opacity: selectedTask ? 1 : 0.6,
                    }
                  ]}
                  onPress={openGallery}
                >
                  <IconSymbol name="photo.fill" size={20} color="#FFFFFF" />
                  <Text style={styles.uploadActionText}>
                    {Platform.OS === 'web' ? '📁 Choose File' : 'Gallery'}
                  </Text>
                </TouchableOpacity>
              </View>
              
              {!selectedTask && (
                <Text style={[styles.uploadWarning, { color: NEON_RED }]}>
                  ⚠️ Please select a task first
                </Text>
              )}
            </View>
          )}
        </View>

        {/* 4. Progress Bar (Shown during upload) */}
        {isUploading && (
          <View style={styles.progressSection}>
            <View style={styles.progressLabelRow}>
              <Text style={[styles.progressText, { color: colors.text }]}>SYNCING TO CLOUD...</Text>
              <Text style={[styles.progressText, { color: NEON_GREEN }]}>{uploadProgress}%</Text>
            </View>
            <View style={[styles.progressBarBg, { backgroundColor: colors.backgroundSecondary }]}>
              <Animated.View 
                style={[
                  styles.progressBarFill, 
                  { 
                    backgroundColor: NEON_GREEN,
                    width: progressAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0%', '100%']
                    })
                  }
                ]} 
              />
            </View>
          </View>
        )}

        {/* 5. Caption & Final Action */}
        <View style={styles.uploadButtonContainer}>
          <TextInput
            style={[styles.captionInput, { backgroundColor: colors.backgroundSecondary, color: colors.text, borderColor: colors.border }]}
            placeholder="Log additional notes..."
            placeholderTextColor={colors.textMuted}
            value={caption}
            onChangeText={setCaption}
            multiline
          />
          <Button
            title={isUploading ? 'UPLOADING...' : 'SUBMIT WORK PROOF'}
            onPress={handleFinalSubmit}
            disabled={!selectedImage || !selectedTask || isUploading}
            fullWidth
            variant="primary"
          />
          {selectedImage && !isUploading && (
            <TouchableOpacity 
              onPress={() => { 
                setSelectedImage(null); 
                setAiStatus('idle'); 
                setAiResult(null);
                setGpsLocation(null);
                setGpsStatus('idle');
                setGpsVerified(null);
                setGpsDistance(null);
              }} 
              style={styles.cancelBtn}
            >
              <Text style={{ color: NEON_RED, fontWeight: 'bold' }}>CANCEL & RETAKE</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 6. Submissions History */}
        <View style={styles.submissionsSection}>
          <TouchableOpacity 
            style={styles.submissionsHeader}
            onPress={() => setShowSubmissions(!showSubmissions)}
          >
            <View style={styles.submissionsHeaderLeft}>
              <IconSymbol name="clock.fill" size={18} color={colors.primary} />
              <Text style={[styles.submissionsSectionTitle, { color: colors.text }]}>
                Recent Submissions ({submissions.length})
              </Text>
            </View>
            <IconSymbol 
              name={showSubmissions ? "chevron.up" : "chevron.down"} 
              size={18} 
              color={colors.textMuted} 
            />
          </TouchableOpacity>
          
          {showSubmissions && (
            <View style={styles.submissionsList}>
              {submissions.length === 0 ? (
                <View style={[styles.emptySubmissions, { backgroundColor: colors.backgroundSecondary }]}>
                  <IconSymbol name="tray" size={32} color={colors.textMuted} />
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    No submissions yet
                  </Text>
                  <Text style={[styles.emptySubtext, { color: colors.textMuted }]}>
                    Upload work proof to see it here
                  </Text>
                </View>
              ) : (
                submissions.map((submission) => (
                  <View 
                    key={submission.id} 
                    style={[styles.submissionCard, { backgroundColor: colors.backgroundSecondary, borderColor: colors.border }]}
                  >
                    {/* Image Preview */}
                    <Image 
                      source={{ uri: submission.imageUri }} 
                      style={styles.submissionImage}
                      contentFit="cover"
                    />
                    
                    {/* Details */}
                    <View style={styles.submissionDetails}>
                      <Text style={[styles.submissionTitle, { color: colors.text }]} numberOfLines={1}>
                        {submission.taskTitle}
                      </Text>
                      
                      {submission.caption ? (
                        <Text style={[styles.submissionCaption, { color: colors.textMuted }]} numberOfLines={2}>
                          &quot;{submission.caption}&quot;
                        </Text>
                      ) : null}
                      
                      <View style={styles.submissionMeta}>
                        {/* Status Badge */}
                        {submission.aiResult && (
                          <View style={[
                            styles.metaBadge, 
                            { backgroundColor: NEON_GREEN }
                          ]}>
                            <Text style={styles.metaBadgeText}>✓ Uploaded</Text>
                          </View>
                        )}
                        
                        {/* GPS Badge */}
                        {submission.gpsVerified !== null && (
                          <View style={[
                            styles.metaBadge, 
                            { backgroundColor: submission.gpsVerified ? NEON_BLUE : NEON_RED }
                          ]}>
                            <Text style={styles.metaBadgeText}>
                              GPS: {submission.gpsVerified ? '✓' : '✗'}
                            </Text>
                          </View>
                        )}
                      </View>
                      
                      <Text style={[styles.submissionTime, { color: colors.textMuted }]}>
                        {formatTimestamp(submission.timestamp)}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          )}
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>
    </View>
  );
}

// Helper function to format timestamp
const formatTimestamp = (date: Date): string => {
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
    minute: '2-digit'
  });
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: Spacing.lg },
  title: { fontSize: FontSizes.xxxl, fontWeight: FontWeights.bold },
  subtitle: { fontSize: FontSizes.sm, opacity: 0.6, letterSpacing: 1 },
  sectionTitle: { paddingHorizontal: Spacing.lg, fontWeight: '800', marginBottom: 10, fontSize: 12, textTransform: 'uppercase' },
  taskScroll: { maxHeight: 50 },
  taskScrollContent: { paddingHorizontal: Spacing.lg, gap: 10 },
  taskChip: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 4, borderWidth: 1 },
  taskChipText: { fontSize: 11, fontWeight: '700' },
  photoSection: { padding: Spacing.lg },
  uploadBox: { 
    minHeight: 220, 
    borderStyle: 'dashed', 
    borderWidth: 2, 
    borderRadius: 12, 
    justifyContent: 'center', 
    alignItems: 'center',
    paddingVertical: 20,
    paddingHorizontal: 15,
  },
  uploadTitle: { marginTop: 12, fontWeight: '800', textTransform: 'uppercase', fontSize: 14, textAlign: 'center' },
  uploadHint: { marginTop: 6, fontSize: 12, textAlign: 'center', opacity: 0.7 },
  uploadButtonsRow: {
    flexDirection: 'row',
    marginTop: 20,
    gap: 12,
  },
  uploadActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  uploadActionText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  uploadWarning: {
    marginTop: 12,
    fontSize: 12,
    fontWeight: '600',
  },
  scannerContainer: { height: 250, borderRadius: 8, borderWidth: 2, overflow: 'hidden', backgroundColor: '#000' },
  scannerImage: { width: '100%', height: '100%', opacity: 0.85 },
  scanLine: { position: 'absolute', width: '100%', height: 4, zIndex: 10, shadowOpacity: 0.5, shadowRadius: 5, elevation: 5 },
  gpsBadge: { 
    position: 'absolute', 
    top: 10, 
    right: 10, 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingHorizontal: 8, 
    paddingVertical: 4, 
    borderRadius: 12,
    gap: 4,
  },
  gpsBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: 'bold' },
  aiResultSection: { paddingHorizontal: Spacing.lg, marginBottom: 20 },
  aiCard: { backgroundColor: DARK_BG, padding: 15, borderRadius: 4, borderLeftWidth: 4 },
  aiCardTitle: { fontWeight: '900', fontSize: 11, marginBottom: 12, letterSpacing: 2 },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  statLabel: { color: '#666', fontSize: 10, fontWeight: 'bold', letterSpacing: 1 },
  statValue: { fontWeight: 'bold', fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  detectedSection: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#333' },
  detectedTitle: { color: '#888', fontSize: 9, fontWeight: 'bold', marginBottom: 5, letterSpacing: 1 },
  detectedItem: { color: '#AAA', fontSize: 10, marginLeft: 5, marginBottom: 2 },
  errorText: { color: NEON_RED, fontSize: 10, marginTop: 10, fontWeight: 'bold' },
  progressSection: { paddingHorizontal: Spacing.lg, marginBottom: 20 },
  progressLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  progressText: { fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  progressBarBg: { height: 6, width: '100%', borderRadius: 3, overflow: 'hidden' },
  progressBarFill: { height: '100%' },
  uploadButtonContainer: { paddingHorizontal: Spacing.lg, gap: 15 },
  captionInput: { padding: 15, borderRadius: 8, borderWidth: 1, minHeight: 80, textAlignVertical: 'top', fontSize: 14 },
  cancelBtn: { alignSelf: 'center', padding: 10 },
  
  // Submissions Section
  submissionsSection: {
    paddingHorizontal: Spacing.lg,
    marginTop: 20,
  },
  submissionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 15,
    backgroundColor: DARK_BG,
    borderRadius: 8,
  },
  submissionsHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  submissionsSectionTitle: {
    fontWeight: '700',
    fontSize: 14,
  },
  submissionsList: {
    marginTop: 12,
    gap: 12,
  },
  emptySubmissions: {
    padding: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  emptySubtext: {
    marginTop: 4,
    fontSize: 12,
  },
  submissionCard: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  submissionImage: {
    width: 100,
    height: 100,
  },
  submissionDetails: {
    flex: 1,
    padding: 12,
    justifyContent: 'space-between',
  },
  submissionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  submissionCaption: {
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 4,
  },
  submissionMeta: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  metaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  metaBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  submissionTime: {
    fontSize: 10,
    marginTop: 6,
  },
});
