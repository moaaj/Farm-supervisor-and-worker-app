/**
 * Compact Create Task screen: layout only. Logic in useQuickCreateTask.
 */
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useQuickCreateTask } from '@/hooks/useQuickCreateTask';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import React from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function CreateTaskScreen() {
  const {
    title,
    setTitle,
    description,
    setDescription,
    workers,
    selectedWorker,
    setSelectedWorker,
    taskType,
    setTaskType,
    area,
    setArea,
    phases,
    phasesLoading,
    phaseBlocks,
    selectedPhase,
    selectedBlock,
    handleSelectPhase,
    handleSelectBlock,
    recommendations,
    recommendationLoading,
    recommendationFeedback,
    setRecommendationFeedback,
    dueDate,
    setDueDate,
    loading,
    submitting,
    error,
    showDatePicker,
    setShowDatePicker,
    handleSubmit,
    router,
  } = useQuickCreateTask();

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

        <Text style={styles.label}>Phase</Text>
        {phasesLoading ? (
          <ActivityIndicator size="small" color="#2E7D32" style={{ alignSelf: 'flex-start' }} />
        ) : phases.length === 0 ? (
          <Text style={styles.hint}>No phases available. Check CanopyNet connection.</Text>
        ) : (
          <View style={styles.chipWrap}>
            {phases.map((phase) => (
              <TouchableOpacity
                key={phase.id}
                style={[styles.workerChip, selectedPhase?.id === phase.id && styles.workerChipActive]}
                onPress={() => handleSelectPhase(phase)}
                disabled={submitting}
              >
                <Text
                  style={[
                    styles.workerChipText,
                    selectedPhase?.id === phase.id && styles.workerChipTextActive,
                  ]}
                >
                  {phase.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {selectedPhase && (
          <>
            <Text style={styles.label}>Area / Block</Text>
            {phaseBlocks.length === 0 ? (
              <Text style={styles.hint}>No blocks in {selectedPhase.name}.</Text>
            ) : (
              <View style={styles.chipWrap}>
                {phaseBlocks.map((block) => (
                  <TouchableOpacity
                    key={block.id}
                    style={[styles.workerChip, selectedBlock?.id === block.id && styles.workerChipActive]}
                    onPress={() => handleSelectBlock(block)}
                    disabled={submitting}
                  >
                    <Text
                      style={[
                        styles.workerChipText,
                        selectedBlock?.id === block.id && styles.workerChipTextActive,
                      ]}
                    >
                      {block.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </>
        )}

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
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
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
  recommendationTitle: { fontSize: 14, fontWeight: '700', color: '#33691E' },
  recommendationTop: { fontSize: 13, fontWeight: '700', color: '#2E7D32', marginBottom: 4 },
  recommendationReason: { fontSize: 12, color: '#4E5D52', marginBottom: 10 },
  recommendationChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  feedbackRow: { marginBottom: 10 },
  feedbackLabel: { fontSize: 12, color: '#4E5D52', marginBottom: 6, fontWeight: '600' },
  feedbackButtons: { flexDirection: 'row', gap: 8 },
  feedbackButton: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#C8D6C2',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  feedbackButtonActive: { backgroundColor: '#2E7D32', borderColor: '#2E7D32' },
  feedbackButtonText: { fontSize: 12, color: '#1B5E20', fontWeight: '600' },
  feedbackButtonTextActive: { color: '#fff' },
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
