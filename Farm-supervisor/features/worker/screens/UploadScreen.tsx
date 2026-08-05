/**
 * Upload screen: layout only. Flow logic in usePhotoUploadFlow + useActiveTasksForUpload.
 */
import { Image } from 'expo-image';
import React from 'react';
import {
  Animated,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { Button } from '@/features/worker/components/ui/Button';
import { IconSymbol } from '@/features/worker/components/ui/icon-symbol';
import { DARK_BG, NEON_BLUE, NEON_GREEN, NEON_RED } from '@/features/worker/constants/uploadTheme';
import { Colors, FontSizes, FontWeights, Spacing } from '@/features/worker/constants/theme';
import { useAuth } from '@/features/worker/contexts/AuthContext';
import { useActiveTasksForUpload } from '@/features/worker/hooks/useActiveTasksForUpload';
import { useColorScheme } from '@/features/worker/hooks/use-color-scheme';
import { usePhotoUploadFlow } from '@/features/worker/hooks/usePhotoUploadFlow';
import { formatSubmissionTimestamp } from '@/features/worker/utils/uploadHelpers';

export default function UploadScreen() {
  const colorScheme = useColorScheme() ?? 'dark';
  const colors = Colors[colorScheme];
  const { activeTasks, loadingTasks, workerId, hasRealToken } = useActiveTasksForUpload();
  const { user } = useAuth();
  const workerName = user?.name ?? '';

  const {
    selectedTask,
    setSelectedTask,
    caption,
    setCaption,
    selectedImage,
    isUploading,
    uploadProgress,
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
  } = usePhotoUploadFlow(activeTasks, {
    workerId: hasRealToken ? workerId : null,
    workerName,
  });

  const gpsStatusColor = getGPSStatusColor(NEON_BLUE, NEON_GREEN, NEON_RED, colors.textMuted);

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: 10 }]}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Upload Work</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Worker ID: #7712</Text>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.text }]}>Active Protocol</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.taskScroll}
          contentContainerStyle={styles.taskScrollContent}
        >
          {loadingTasks ? (
            <Text style={[styles.taskChipText, { color: colors.textMuted }]}>Loading tasks...</Text>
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
                      selectedTask === task.id ? colors.primary : colors.backgroundSecondary,
                    borderColor: selectedTask === task.id ? colors.primary : colors.border,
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

        <View style={styles.photoSection}>
          {selectedImage ? (
            <View style={[styles.scannerContainer, { borderColor: NEON_GREEN }]}>
              <Image source={{ uri: selectedImage }} style={styles.scannerImage} contentFit="cover" />
              {gpsStatus !== 'idle' && (
                <Animated.View
                  style={[
                    styles.gpsBadge,
                    {
                      backgroundColor: gpsStatusColor,
                      transform: [{ scale: pulseAnim }],
                    },
                  ]}
                >
                  <IconSymbol name="location.fill" size={14} color="#FFFFFF" />
                  <Text style={styles.gpsBadgeText}>
                    {gpsStatus === 'fetching'
                      ? 'GPS...'
                      : gpsVerified
                        ? `${gpsDistance}m ✓`
                        : `${gpsDistance}m ✗`}
                  </Text>
                </Animated.View>
              )}
            </View>
          ) : (
            <View
              style={[
                styles.uploadBox,
                {
                  backgroundColor: colors.backgroundSecondary,
                  borderColor: selectedTask ? colors.primary : colors.border,
                },
              ]}
            >
              <IconSymbol
                name="camera.viewfinder"
                size={40}
                color={selectedTask ? colors.primary : colors.textMuted}
              />
              <Text style={[styles.uploadTitle, { color: colors.text }]}>
                {selectedTask ? 'Upload Work Proof' : 'Select a Task First'}
              </Text>
              <Text style={[styles.uploadHint, { color: colors.textMuted }]}>
                {selectedTask
                  ? 'Click the button below to add your work photo'
                  : 'Pick a task from the list above'}
              </Text>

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
                    },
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
                      outputRange: ['0%', '100%'],
                    }),
                  },
                ]}
              />
            </View>
          </View>
        )}

        <View style={styles.uploadButtonContainer}>
          <TextInput
            style={[
              styles.captionInput,
              {
                backgroundColor: colors.backgroundSecondary,
                color: colors.text,
                borderColor: colors.border,
              },
            ]}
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
            <TouchableOpacity onPress={resetCaptureState} style={styles.cancelBtn}>
              <Text style={{ color: NEON_RED, fontWeight: 'bold' }}>CANCEL & RETAKE</Text>
            </TouchableOpacity>
          )}
        </View>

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
              name={showSubmissions ? 'chevron.up' : 'chevron.down'}
              size={18}
              color={colors.textMuted}
            />
          </TouchableOpacity>

          {showSubmissions && (
            <View style={styles.submissionsList}>
              {submissions.length === 0 ? (
                <View style={[styles.emptySubmissions, { backgroundColor: colors.backgroundSecondary }]}>
                  <IconSymbol name="tray" size={32} color={colors.textMuted} />
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>No submissions yet</Text>
                  <Text style={[styles.emptySubtext, { color: colors.textMuted }]}>
                    Upload work proof to see it here
                  </Text>
                </View>
              ) : (
                submissions.map((submission) => (
                  <View
                    key={submission.id}
                    style={[
                      styles.submissionCard,
                      { backgroundColor: colors.backgroundSecondary, borderColor: colors.border },
                    ]}
                  >
                    <Image
                      source={{ uri: submission.imageUri }}
                      style={styles.submissionImage}
                      contentFit="cover"
                    />
                    <View style={styles.submissionDetails}>
                      <Text style={[styles.submissionTitle, { color: colors.text }]} numberOfLines={1}>
                        {submission.taskTitle}
                      </Text>
                      {submission.caption ? (
                        <Text
                          style={[styles.submissionCaption, { color: colors.textMuted }]}
                          numberOfLines={2}
                        >
                          &quot;{submission.caption}&quot;
                        </Text>
                      ) : null}
                      <View style={styles.submissionMeta}>
                        {submission.aiResult && (
                          <View style={[styles.metaBadge, { backgroundColor: NEON_GREEN }]}>
                            <Text style={styles.metaBadgeText}>✓ Uploaded</Text>
                          </View>
                        )}
                        {submission.gpsVerified !== null && (
                          <View
                            style={[
                              styles.metaBadge,
                              {
                                backgroundColor: submission.gpsVerified ? NEON_BLUE : NEON_RED,
                              },
                            ]}
                          >
                            <Text style={styles.metaBadgeText}>
                              GPS: {submission.gpsVerified ? '✓' : '✗'}
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text style={[styles.submissionTime, { color: colors.textMuted }]}>
                        {formatSubmissionTimestamp(submission.timestamp)}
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

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: Spacing.lg },
  title: { fontSize: FontSizes.xxxl, fontWeight: FontWeights.bold },
  subtitle: { fontSize: FontSizes.sm, opacity: 0.6, letterSpacing: 1 },
  sectionTitle: {
    paddingHorizontal: Spacing.lg,
    fontWeight: '800',
    marginBottom: 10,
    fontSize: 12,
    textTransform: 'uppercase',
  },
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
  uploadTitle: {
    marginTop: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    fontSize: 14,
    textAlign: 'center',
  },
  uploadHint: { marginTop: 6, fontSize: 12, textAlign: 'center', opacity: 0.7 },
  uploadButtonsRow: { flexDirection: 'row', marginTop: 20, gap: 12 },
  uploadActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  uploadActionText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  uploadWarning: { marginTop: 12, fontSize: 12, fontWeight: '600' },
  scannerContainer: {
    height: 250,
    borderRadius: 8,
    borderWidth: 2,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  scannerImage: { width: '100%', height: '100%', opacity: 0.85 },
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
  progressSection: { paddingHorizontal: Spacing.lg, marginBottom: 20 },
  progressLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  progressText: { fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  progressBarBg: { height: 6, width: '100%', borderRadius: 3, overflow: 'hidden' },
  progressBarFill: { height: '100%' },
  uploadButtonContainer: { paddingHorizontal: Spacing.lg, gap: 15 },
  captionInput: {
    padding: 15,
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 80,
    textAlignVertical: 'top',
    fontSize: 14,
  },
  cancelBtn: { alignSelf: 'center', padding: 10 },
  submissionsSection: { paddingHorizontal: Spacing.lg, marginTop: 20 },
  submissionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 15,
    backgroundColor: DARK_BG,
    borderRadius: 8,
  },
  submissionsHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  submissionsSectionTitle: { fontWeight: '700', fontSize: 14 },
  submissionsList: { marginTop: 12, gap: 12 },
  emptySubmissions: {
    padding: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: { marginTop: 10, fontSize: 14, fontWeight: '600' },
  emptySubtext: { marginTop: 4, fontSize: 12 },
  submissionCard: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  submissionImage: { width: 100, height: 100 },
  submissionDetails: { flex: 1, padding: 12, justifyContent: 'space-between' },
  submissionTitle: { fontSize: 13, fontWeight: '700' },
  submissionCaption: { fontSize: 11, fontStyle: 'italic', marginTop: 4 },
  submissionMeta: { flexDirection: 'row', gap: 8, marginTop: 8 },
  metaBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  metaBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  submissionTime: { fontSize: 10, marginTop: 6 },
});
