import { IconSymbol } from '@/components/ui/icon-symbol';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Dimensions,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');

import {
  fetchTask,
  fetchTaskPhotos,
  updateTaskStatus,
  type Task as ApiTask,
  type TaskPhoto,
} from '@/services/taskService';
import { useTaskStore } from '@/stores/taskStore';

export default function TaskDetailsScreen() {
  const router = useRouter();
  const upsertTask = useTaskStore((state) => state.upsertTask);
  const updateTaskOptimistic = useTaskStore((state) => state.updateTaskOptimistic);
  const rollbackTaskUpdate = useTaskStore((state) => state.rollbackTaskUpdate);
  const { taskId } = useLocalSearchParams();
  const [task, setTask] = useState<ApiTask | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [photos, setPhotos] = useState<TaskPhoto[]>([]);

  useEffect(() => {
    const load = async () => {
      if (!taskId) {
        setError('No task id provided');
        setIsLoading(false);
        return;
      }
      try {
        setIsLoading(true);
        const idNum = Number(taskId);
        const [taskRes, photoRes] = await Promise.all([
          fetchTask(idNum),
          fetchTaskPhotos(idNum),
        ]);

        if (taskRes.success && taskRes.data) {
          setTask(taskRes.data);
          setError(null);
        } else {
          setError(taskRes.error || 'Failed to load task');
        }

        if (photoRes.success && Array.isArray(photoRes.data)) {
          setPhotos(photoRes.data);
        } else {
          setPhotos([]);
        }
      } catch (e) {
        setError('Failed to load task');
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, [taskId]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Verified': return '#00897B';
      case 'Completed': return '#4CAF50';
      case 'In Progress': return '#2196F3';
      case 'Pending': return '#FF9800';
      default: return '#666666';
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'High': return '#F44336';
      case 'Medium': return '#FF9800';
      case 'Low': return '#4CAF50';
      default: return '#666666';
    }
  };

  const handleEditTask = () => {
    Alert.alert('Edit Task', 'Task editing functionality will be implemented here');
  };

  const handleMarkComplete = () => {
    if (!task) return;

    const confirmComplete = async () => {
      let previousSnapshot: ApiTask | null = null;
      try {
        setIsUpdating(true);
        const rollback = updateTaskOptimistic(task.id, {
          status: 'Completed',
          progress: 100,
        });
        previousSnapshot = rollback.previous;
        setTask((prev) =>
          prev ? { ...prev, status: 'Completed', progress: 100 } : prev,
        );
        const res = await updateTaskStatus(task.id, 'Completed', 100);
        if (res.success && res.data) {
          upsertTask(res.data);
          setTask(res.data);
          Alert.alert('Success', 'Task marked as completed!');
        } else {
          rollbackTaskUpdate(task.id, previousSnapshot);
          if (previousSnapshot) setTask(previousSnapshot);
          Alert.alert('Error', res.error || 'Failed to update task status');
        }
      } catch (e) {
        rollbackTaskUpdate(task.id, previousSnapshot);
        if (previousSnapshot) setTask(previousSnapshot);
        Alert.alert('Error', 'Failed to update task status. Please try again.');
      } finally {
        setIsUpdating(false);
      }
    };

    Alert.alert(
      'Mark Complete',
      'Are you sure you want to mark this task as completed?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Complete', onPress: confirmComplete }
      ]
    );
  };

  const handleAddNote = () => {
    Alert.alert('Add Note', 'Note adding functionality will be implemented here');
  };

  const handleEndorseTask = () => {
    if (!task) return;

    const confirmEndorse = async () => {
      let previousSnapshot: ApiTask | null = null;
      try {
        setIsUpdating(true);
        const rollback = updateTaskOptimistic(task.id, { status: 'Verified' });
        previousSnapshot = rollback.previous;
        setTask((prev) => (prev ? { ...prev, status: 'Verified' } : prev));
        const res = await updateTaskStatus(task.id, 'Verified', task.progress);
        if (res.success && res.data) {
          upsertTask(res.data);
          setTask(res.data);
          Alert.alert('Verified', 'Task endorsed and marked as verified.');
        } else {
          rollbackTaskUpdate(task.id, previousSnapshot);
          if (previousSnapshot) setTask(previousSnapshot);
          Alert.alert('Error', res.error || 'Failed to endorse task');
        }
      } catch (e) {
        rollbackTaskUpdate(task.id, previousSnapshot);
        if (previousSnapshot) setTask(previousSnapshot);
        Alert.alert('Error', 'Failed to endorse task. Please try again.');
      } finally {
        setIsUpdating(false);
      }
    };

    Alert.alert(
      'Verify Task',
      'Confirm this task is complete and endorse it as verified?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Endorse', onPress: confirmEndorse },
      ],
    );
  };

  const handleAdjustProgress = async (delta: number) => {
    if (!task) return;
    const newProgress = Math.max(0, Math.min(100, (task.progress || 0) + delta));
    if (newProgress === task.progress) return;

    let previousSnapshot: ApiTask | null = null;
    try {
      setIsUpdating(true);
      const rollback = updateTaskOptimistic(task.id, { progress: newProgress });
      previousSnapshot = rollback.previous;
      setTask((prev) => (prev ? { ...prev, progress: newProgress } : prev));
      const res = await updateTaskStatus(task.id, task.status, newProgress);
      if (res.success && res.data) {
        upsertTask(res.data);
        setTask(res.data);
      } else {
        rollbackTaskUpdate(task.id, previousSnapshot);
        if (previousSnapshot) setTask(previousSnapshot);
        Alert.alert('Error', res.error || 'Failed to update progress');
      }
    } catch (e) {
      rollbackTaskUpdate(task.id, previousSnapshot);
      if (previousSnapshot) setTask(previousSnapshot);
      Alert.alert('Error', 'Failed to update progress. Please try again.');
    } finally {
      setIsUpdating(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 16 }}>Loading task…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !task) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <Text style={{ fontSize: 16, marginBottom: 8 }}>Task not found</Text>
          {error && <Text style={{ fontSize: 14, color: '#666', textAlign: 'center' }}>{error}</Text>}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <IconSymbol name="chevron.left" size={24} color="#2E7D32" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Task Details</Text>
        <TouchableOpacity
          style={styles.editButton}
          onPress={handleEditTask}
          activeOpacity={0.7}
        >
          <IconSymbol name="house.fill" size={20} color="#2E7D32" />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Task Header */}
        <View style={styles.taskHeader}>
          <View style={styles.taskTitleSection}>
            <Text style={styles.taskTitle}>{task.title}</Text>
            <View style={styles.badgeRow}>
              <View style={[styles.statusBadge, { backgroundColor: getStatusColor(task.status) }]}>
                <Text style={styles.statusText}>{task.status}</Text>
              </View>
              <View style={[styles.priorityBadge, { backgroundColor: getPriorityColor(task.priority) }]}>
                <Text style={styles.priorityText}>{task.priority}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Progress Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Progress</Text>
          <View style={styles.progressCard}>
            <View style={styles.progressInfo}>
              <Text style={styles.progressLabel}>Overall Progress</Text>
              <Text style={styles.progressValue}>{task.progress}%</Text>
            </View>
            <View style={styles.progressBar}>
              <View 
                style={[
                  styles.progressFill, 
                  { 
                    width: `${task.progress}%`,
                    backgroundColor: getStatusColor(task.status)
                  }
                ]} 
              />
            </View>
            <View style={styles.hoursInfo}>
              <Text style={styles.hoursText}>
                {task.progress}% complete
              </Text>
            </View>

            {/* Supervisor progress adjustment */}
            <View style={styles.progressAdjustRow}>
              <TouchableOpacity
                style={[styles.progressAdjustButton, isUpdating && styles.progressAdjustButtonDisabled]}
                onPress={() => handleAdjustProgress(-10)}
                disabled={isUpdating || task.progress <= 0}
                activeOpacity={0.8}
              >
                <Text style={styles.progressAdjustButtonText}>-10%</Text>
              </TouchableOpacity>
              <Text style={styles.progressAdjustLabel}>Adjust Progress</Text>
              <TouchableOpacity
                style={[styles.progressAdjustButton, isUpdating && styles.progressAdjustButtonDisabled]}
                onPress={() => handleAdjustProgress(10)}
                disabled={isUpdating || task.progress >= 100}
                activeOpacity={0.8}
              >
                <Text style={styles.progressAdjustButtonText}>+10%</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Task Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Details</Text>
          <View style={styles.detailsCard}>
            <Text style={styles.description}>{task.description}</Text>
            
            <View style={styles.detailsGrid}>
              <View style={styles.detailItem}>
                <IconSymbol name="person.fill" size={16} color="#666666" />
                <View style={styles.detailContent}>
                  <Text style={styles.detailLabel}>Assigned To</Text>
                  <Text style={styles.detailValue}>{task.assigned_to_name || '—'}</Text>
                </View>
              </View>

              <View style={styles.detailItem}>
                <IconSymbol name="house.fill" size={16} color="#666666" />
                <View style={styles.detailContent}>
                  <Text style={styles.detailLabel}>Asset</Text>
                  <Text style={styles.detailValue}>{task.asset_name || '—'}</Text>
                </View>
              </View>

              <View style={styles.detailItem}>
                <IconSymbol name="house.fill" size={16} color="#666666" />
                <View style={styles.detailContent}>
                  <Text style={styles.detailLabel}>Location</Text>
                  <Text style={styles.detailValue}>{task.area_name || '—'}</Text>
                </View>
              </View>

              <View style={styles.detailItem}>
                <IconSymbol name="house.fill" size={16} color="#666666" />
                <View style={styles.detailContent}>
                  <Text style={styles.detailLabel}>Category</Text>
                  <Text style={styles.detailValue}>{task.task_type}</Text>
                </View>
              </View>

              <View style={styles.detailItem}>
                <IconSymbol name="house.fill" size={16} color="#666666" />
                <View style={styles.detailContent}>
                  <Text style={styles.detailLabel}>Start Date</Text>
                  <Text style={styles.detailValue}>{task.start_date || '—'}</Text>
                </View>
              </View>

              <View style={styles.detailItem}>
                <IconSymbol name="house.fill" size={16} color="#666666" />
                <View style={styles.detailContent}>
                  <Text style={styles.detailLabel}>End Date</Text>
                  <Text style={styles.detailValue}>{task.end_date || '—'}</Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* Worker Photos */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Worker Photos {photos.length > 0 ? `(${photos.length})` : ''}
          </Text>
          {photos.length === 0 ? (
            <Text style={styles.description}>No photos uploaded yet for this task.</Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.photoRow}
            >
              {photos.map((p) => (
                <View key={p.id} style={styles.photoItem}>
                  <Image
                    source={{ uri: p.image_url }}
                    style={styles.photoThumb}
                    resizeMode="cover"
                  />
                  <Text style={styles.photoCaption} numberOfLines={1}>
                    {p.caption || 'Work proof'}
                  </Text>
                  <Text style={styles.photoMeta}>
                    {p.worker_name || 'Worker'} •{' '}
                    {p.ai_confidence != null ? `${p.ai_confidence}% AI` : 'AI n/a'}
                  </Text>
                </View>
              ))}
            </ScrollView>
          )}
        </View>

        {/* Checklist & Notes sections removed: will be implemented with real backend data later */}

        <View style={styles.bottomSpacing} />
      </ScrollView>

      {/* Action Buttons */}
      <View style={styles.actionBar}>
        {task.status === 'Completed' ? (
          <TouchableOpacity
            style={styles.endorseButton}
            onPress={handleEndorseTask}
            activeOpacity={0.8}
            disabled={isUpdating}
          >
            <IconSymbol name="checkmark.seal.fill" size={20} color="#FFFFFF" />
            <Text style={styles.completeButtonText}>Endorse / Verify</Text>
          </TouchableOpacity>
        ) : task.status === 'Verified' ? (
          <View style={styles.verifiedBanner}>
            <IconSymbol name="checkmark.seal.fill" size={20} color="#FFFFFF" />
            <Text style={styles.completeButtonText}>Verified by Supervisor</Text>
          </View>
        ) : (
          <TouchableOpacity
            style={styles.completeButton}
            onPress={handleMarkComplete}
            activeOpacity={0.8}
          >
            <IconSymbol name="house.fill" size={20} color="#FFFFFF" />
            <Text style={styles.completeButtonText}>Mark Complete</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}


const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFE',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E8F5E8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1A237E',
  },
  editButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E8F5E8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollView: {
    flex: 1,
  },
  taskHeader: {
    backgroundColor: '#FFFFFF',
    padding: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  taskTitleSection: {
    marginBottom: 16,
  },
  taskTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1A237E',
    marginBottom: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  priorityBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  priorityText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  section: {
    padding: 24,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1A237E',
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  progressCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  progressInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  progressLabel: {
    fontSize: 16,
    color: '#666666',
    fontWeight: '500',
  },
  progressValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1A237E',
  },
  progressBar: {
    height: 8,
    backgroundColor: '#F0F0F0',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  hoursInfo: {
    alignItems: 'center',
  },
  hoursText: {
    fontSize: 14,
    color: '#666666',
  },
  progressAdjustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  progressAdjustLabel: {
    fontSize: 12,
    color: '#666666',
    fontWeight: '600',
  },
  progressAdjustButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#E8F5E8',
  },
  progressAdjustButtonDisabled: {
    opacity: 0.5,
  },
  progressAdjustButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#2E7D32',
  },
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  description: {
    fontSize: 16,
    color: '#333333',
    lineHeight: 24,
    marginBottom: 20,
  },
  detailsGrid: {
    gap: 16,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailContent: {
    marginLeft: 12,
    flex: 1,
  },
  detailLabel: {
    fontSize: 12,
    color: '#666666',
    marginBottom: 2,
  },
  detailValue: {
    fontSize: 14,
    color: '#333333',
    fontWeight: '500',
  },
  checklistCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  checklistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#E0E0E0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  checkboxCompleted: {
    backgroundColor: '#4CAF50',
    borderColor: '#4CAF50',
  },
  checklistText: {
    fontSize: 14,
    color: '#333333',
    flex: 1,
  },
  checklistTextCompleted: {
    textDecorationLine: 'line-through',
    color: '#999999',
  },
  addNoteButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E8F5E8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  notesCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  noteItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  noteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  noteAuthor: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2E7D32',
  },
  noteTime: {
    fontSize: 12,
    color: '#999999',
  },
  noteText: {
    fontSize: 14,
    color: '#333333',
    lineHeight: 20,
  },
  actionBar: {
    padding: 24,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  completeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
    backgroundColor: '#4CAF50',
    borderRadius: 12,
    shadowColor: '#4CAF50',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  completeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginLeft: 8,
  },
  endorseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
    backgroundColor: '#00897B',
    borderRadius: 12,
    shadowColor: '#00897B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  verifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
    backgroundColor: '#00897B',
    borderRadius: 12,
  },
  bottomSpacing: {
    height: 32,
  },
  photoRow: {
    paddingVertical: 8,
  },
  photoItem: {
    width: 140,
    marginRight: 12,
  },
  photoThumb: {
    width: 140,
    height: 90,
    borderRadius: 8,
    backgroundColor: '#E0E0E0',
  },
  photoCaption: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  photoMeta: {
    fontSize: 11,
    color: '#666666',
  },
});
