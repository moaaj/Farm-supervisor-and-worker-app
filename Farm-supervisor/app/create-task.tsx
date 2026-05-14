/**
 * Compact Create Task screen: title, description, assigned worker, optional due date.
 * Saves via REST API; backend emits "newWork" to Socket.IO room worker-{WORKER_ID} for real-time Worker app delivery.
 */
import { IconSymbol } from '@/components/ui/icon-symbol';
import { createTask, fetchWorkers, type Task, type Worker } from '@/services/taskService';
import {
  fetchRecommendedWorkers,
  logRecommendationSelection,
  submitRecommendationFeedback,
  type WorkerRecommendation,
} from '@/services/workerService';
import { useTaskStore } from '@/stores/taskStore';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

export default function CreateTaskScreen() {
  const router = useRouter();
  const addOptimisticTask = useTaskStore((state) => state.addOptimisticTask);
  const reconcileOptimisticTask = useTaskStore((state) => state.reconcileOptimisticTask);
  const removeTask = useTaskStore((state) => state.removeTask);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [selectedWorker, setSelectedWorker] = useState<Worker | null>(null);
  const [taskType, setTaskType] = useState('General Work');
  const [area, setArea] = useState('');
  const [recommendations, setRecommendations] = useState<WorkerRecommendation[]>([]);
  const [recommendationId, setRecommendationId] = useState<string | null>(null);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [recommendationFeedback, setRecommendationFeedback] = useState<boolean | null>(null);
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const submitLockRef = useRef(false);
  const recommendationKeyRef = useRef('');

  const loadWorkers = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchWorkers();
    if (res.success && res.data) setWorkers(res.data);
    else setError(res.error || 'Failed to load workers');
    setLoading(false);
  }, []);

  useEffect(() => {
    loadWorkers();
  }, [loadWorkers]);

  useEffect(() => {
    const normalizedTaskType = taskType.trim();
    const normalizedArea = area.trim();
    if (!normalizedTaskType) {
      setRecommendations([]);
      return;
    }
    const key = `${normalizedTaskType}::${normalizedArea}`;
    if (recommendationKeyRef.current === key) return;
    recommendationKeyRef.current = key;

    let cancelled = false;
    setRecommendationLoading(true);
    const timer = setTimeout(async () => {
      const rec = await fetchRecommendedWorkers({
        taskType: normalizedTaskType,
        area: normalizedArea || undefined,
        topK: 3,
      });
      if (cancelled) return;
      setRecommendationLoading(false);
      if (rec.success && rec.data?.recommendations) {
        setRecommendations(rec.data.recommendations);
        setRecommendationId((rec.data as any).recommendationId || null);
      } else {
        setRecommendations([]);
        setRecommendationId(null);
      }
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [taskType, area]);

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === 'web') window.alert(`${title}: ${message}`);
    else Alert.alert(title, message);
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || submitting) {
      return;
    }
    if (!title.trim()) {
      showAlert('Validation', 'Task title is required.');
      return;
    }
    if (!selectedWorker) {
      showAlert('Validation', 'Please select a worker.');
      return;
    }
    const start = dueDate || new Date();
    const end = dueDate ? new Date(dueDate) : new Date(start);
    if (!dueDate) end.setDate(end.getDate() + 1);

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);
    let tempTaskId: number | null = null;
    try {
      const clientRequestId = `create-task-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      tempTaskId = -Date.now();
      const optimisticTask: Task = {
        id: tempTaskId,
        title: title.trim(),
        description: description.trim() || '',
        task_type: taskType,
        task_subtype: null,
        status: 'Pending',
        priority: 'Medium',
        assigned_to_id: selectedWorker.id,
        assigned_to_name: selectedWorker.name,
        start_date: start.toISOString().split('T')[0],
        end_date: end.toISOString().split('T')[0],
        progress: 0,
        area_id: null,
        area_name: area || null,
        asset_id: null,
        asset_name: null,
        created_by: 'Supervisor',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...( { client_request_id: clientRequestId } as any ),
      };
      addOptimisticTask(optimisticTask);

      const res = await createTask({
        title: title.trim(),
        description: description.trim() || undefined,
        taskType,
        priority: 'Medium',
        assignedToId: selectedWorker.id,
        assignedToName: selectedWorker.name,
        startDate: start.toISOString().split('T')[0],
        endDate: end.toISOString().split('T')[0],
        areaName: area || undefined,
        createdBy: 'Supervisor',
        clientRequestId,
      });
      if (res.success && res.data) {
        reconcileOptimisticTask(tempTaskId, res.data);
        if (recommendationId && selectedWorker?.id) {
          await logRecommendationSelection({
            recommendationId,
            selectedWorkerId: selectedWorker.id,
            taskId: res.data.id,
          });
          if (recommendationFeedback != null) {
            await submitRecommendationFeedback({
              recommendationId,
              useful: recommendationFeedback,
            });
          }
        }
        showAlert('Success', `Task assigned to ${selectedWorker.name}. Worker app will receive it in real time.`);
        router.back();
      } else {
        if (tempTaskId != null) removeTask(tempTaskId);
        setError(res.error || 'Failed to create task');
        showAlert('Error', res.error || 'Failed to create task');
      }
    } catch (err) {
      if (tempTaskId != null) removeTask(tempTaskId);
      const msg = err instanceof Error ? err.message : 'Network or server error';
      setError(msg);
      showAlert('Error', msg);
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color="#2E7D32" />
        <Text style={styles.loadingText}>Loading workers...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <IconSymbol name="chevron.left" size={24} color="#333" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>New Task</Text>
        </View>

        <Text style={styles.label}>Task title *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Inspect irrigation Block A"
          placeholderTextColor="#999"
          value={title}
          onChangeText={setTitle}
          editable={!submitting}
        />

        <Text style={styles.label}>Description (optional)</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          placeholder="Details for the worker"
          placeholderTextColor="#999"
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={3}
          editable={!submitting}
        />

        <Text style={styles.label}>Task type *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Irrigation, Harvesting, Inspection"
          placeholderTextColor="#999"
          value={taskType}
          onChangeText={setTaskType}
          editable={!submitting}
        />

        <Text style={styles.label}>Area / Location (optional)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Block A"
          placeholderTextColor="#999"
          value={area}
          onChangeText={setArea}
          editable={!submitting}
        />

        <View style={styles.recommendationCard}>
          <View style={styles.recommendationHeader}>
            <Text style={styles.recommendationTitle}>Worker Recommendations</Text>
            {recommendationLoading ? <ActivityIndicator size="small" color="#2E7D32" /> : null}
          </View>
          {recommendations.length > 0 ? (
            <>
              <Text style={styles.recommendationTop}>
                Top: {recommendations[0].workerName} • Confidence {recommendations[0].score}%
              </Text>
              <Text style={styles.recommendationReason}>{recommendations[0].explanation}</Text>
              <View style={styles.feedbackRow}>
                <Text style={styles.feedbackLabel}>Was this recommendation useful?</Text>
                <View style={styles.feedbackButtons}>
                  <TouchableOpacity
                    style={[
                      styles.feedbackButton,
                      recommendationFeedback === true && styles.feedbackButtonActive,
                    ]}
                    onPress={() => setRecommendationFeedback(true)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.feedbackButtonText,
                        recommendationFeedback === true && styles.feedbackButtonTextActive,
                      ]}
                    >
                      Yes
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.feedbackButton,
                      recommendationFeedback === false && styles.feedbackButtonActive,
                    ]}
                    onPress={() => setRecommendationFeedback(false)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.feedbackButtonText,
                        recommendationFeedback === false && styles.feedbackButtonTextActive,
                      ]}
                    >
                      No
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
              <View style={styles.recommendationChips}>
                {recommendations.map((r) => (
                  <TouchableOpacity
                    key={r.workerId}
                    style={[
                      styles.workerChip,
                      selectedWorker?.id === r.workerId && styles.workerChipActive,
                    ]}
                    onPress={() => {
                      const matched = workers.find((w) => Number(w.id) === Number(r.workerId));
                      if (matched) setSelectedWorker(matched);
                    }}
                    disabled={submitting}
                  >
                    <Text
                      style={[
                        styles.workerChipText,
                        selectedWorker?.id === r.workerId && styles.workerChipTextActive,
                      ]}
                    >
                      {r.workerName} ({r.score}%)
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : (
            <Text style={styles.hint}>
              {recommendationLoading
                ? 'Finding best workers...'
                : 'Select task type/area to get top 3 recommendations instantly.'}
            </Text>
          )}
        </View>

        <Text style={styles.label}>Assigned worker *</Text>
        <View style={styles.workerList}>
          {workers.map((w) => (
            <TouchableOpacity
              key={w.id}
              style={[styles.workerChip, selectedWorker?.id === w.id && styles.workerChipActive]}
              onPress={() => setSelectedWorker(w)}
              disabled={submitting}
            >
              <Text style={[styles.workerChipText, selectedWorker?.id === w.id && styles.workerChipTextActive]}>
                {w.name} (ID: {w.id})
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {workers.length === 0 && !error && <Text style={styles.hint}>No workers available.</Text>}

        <Text style={styles.label}>Due date (optional)</Text>
        {Platform.OS === 'web' ? (
          <View style={styles.dateWrap}>
            <input
              type="date"
              value={dueDate ? dueDate.toISOString().split('T')[0] : ''}
              onChange={(e) => {
                const v = e.target.value;
                setDueDate(v ? new Date(v + 'T12:00:00') : null);
              }}
              style={styles.webDateInput}
            />
          </View>
        ) : (
          <>
            <TouchableOpacity style={styles.dateBtn} onPress={() => setShowDatePicker(true)} disabled={submitting}>
              <IconSymbol name="calendar" size={20} color="#2E7D32" />
              <Text style={styles.dateBtnText}>{dueDate ? dueDate.toLocaleDateString() : 'Pick date'}</Text>
            </TouchableOpacity>
            {showDatePicker && (
              <DateTimePicker
                value={dueDate || new Date()}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={(ev: DateTimePickerEvent, d?: Date) => {
                  setShowDatePicker(Platform.OS === 'ios');
                  if (ev.type === 'set' && d) setDueDate(d);
                }}
                minimumDate={new Date()}
              />
            )}
          </>
        )}

        {error ? <Text style={styles.errText}>{error}</Text> : null}

        <TouchableOpacity
          style={[styles.submitBtn, submitting && styles.submitDisabled]}
          onPress={handleSubmit}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <IconSymbol name="paperplane.fill" size={20} color="#fff" />
              <Text style={styles.submitText}>Create & notify worker</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFE' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F8FAFE' },
  loadingText: { marginTop: 12, fontSize: 16, color: '#666' },
  scroll: { padding: 24, paddingBottom: 48 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  backBtn: { width: 40, height: 40, justifyContent: 'center', marginRight: 12 },
  headerTitle: { fontSize: 22, fontWeight: 'bold', color: '#1A237E' },
  label: { fontSize: 16, fontWeight: '600', color: '#333', marginBottom: 8, marginTop: 16 },
  input: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#333',
  },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  workerList: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  workerChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#F0F0F0',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  workerChipActive: { backgroundColor: '#2E7D32', borderColor: '#2E7D32' },
  workerChipText: { fontSize: 14, color: '#333', fontWeight: '500' },
  workerChipTextActive: { color: '#fff' },
  hint: { fontSize: 14, color: '#999', marginTop: 8 },
  recommendationCard: {
    marginTop: 14,
    backgroundColor: '#F1F8E9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#C5E1A5',
    padding: 12,
  },
  recommendationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  recommendationTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#33691E',
  },
  recommendationTop: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2E7D32',
    marginBottom: 4,
  },
  recommendationReason: {
    fontSize: 12,
    color: '#4E5D52',
    marginBottom: 10,
  },
  recommendationChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  feedbackRow: {
    marginBottom: 10,
  },
  feedbackLabel: {
    fontSize: 12,
    color: '#4E5D52',
    marginBottom: 6,
    fontWeight: '600',
  },
  feedbackButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  feedbackButton: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#C8D6C2',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  feedbackButtonActive: {
    backgroundColor: '#2E7D32',
    borderColor: '#2E7D32',
  },
  feedbackButtonText: {
    fontSize: 12,
    color: '#1B5E20',
    fontWeight: '600',
  },
  feedbackButtonTextActive: {
    color: '#fff',
  },
  dateWrap: { marginBottom: 8 },
  webDateInput: {
    width: '100%',
    padding: 14,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 12,
    backgroundColor: '#fff',
    color: '#333',
  },
  dateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#2E7D32',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  dateBtnText: { fontSize: 16, color: '#333', fontWeight: '500' },
  errText: { fontSize: 14, color: '#c62828', marginTop: 12 },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2E7D32',
    padding: 16,
    borderRadius: 12,
    marginTop: 28,
  },
  submitDisabled: { opacity: 0.7 },
  submitText: { fontSize: 17, fontWeight: 'bold', color: '#fff' },
});
