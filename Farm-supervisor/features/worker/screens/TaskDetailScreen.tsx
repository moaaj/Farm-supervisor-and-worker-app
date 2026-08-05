/**
 * Task detail screen: layout + modals. Orchestration in useTaskDetail.
 */
import { IconSymbol } from "@/features/worker/components/ui/icon-symbol";
import { ProgressBar } from "@/features/worker/components/ui/ProgressBar";
import {
  BorderRadius,
  Colors,
  FontSizes,
  FontWeights,
  Spacing,
} from "@/features/worker/constants/theme";
import { useColorScheme } from "@/features/worker/hooks/use-color-scheme";
import { useTaskDetail } from "@/features/worker/hooks/useTaskDetail";
import {
  formatNoteTime,
  formatTaskDate,
  getPriorityColor,
  getStatusColor,
  QUICK_PROGRESS,
} from "@/features/worker/utils/taskDetailHelpers";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import React from "react";
import {
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

const StatusBadge = ({ label, color }: { label: string; color: string }) => (
  <View style={[styles.badge, { backgroundColor: color + "20" }]}>
    <Text style={[styles.badgeText, { color: color }]}>{label}</Text>
  </View>
);

export default function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme];

  const {
    user,
    task,
    taskStatus,
    currentProgress,
    setCurrentProgress,
    taskNotes,
    workPhotos,
    isUpdating,
    showProgressModal,
    setShowProgressModal,
    showNotesModal,
    setShowNotesModal,
    notes,
    setNotes,
    handleGoBack,
    openProgressModal,
    handleUpdateProgress,
    handleAddNote,
    handleDeleteNote,
    handleCompleteTask,
    handleStartTask,
  } = useTaskDetail(id);

  if (!task) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={handleGoBack}
            style={[
              styles.iconButton,
              { backgroundColor: colors.backgroundSecondary },
            ]}
          >
            <IconSymbol name="chevron.left" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            Task Details
          </Text>
          <View style={styles.iconButton} />
        </View>
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            alignItems: "center",
            padding: Spacing.xl,
          }}
        >
          <Text style={[styles.taskTitle, { color: colors.textMuted }]}>
            Task not found
          </Text>
          <Text
            style={[
              styles.taskDescription,
              { color: colors.textMuted, marginTop: Spacing.sm },
            ]}
          >
            This task may not be assigned to you or it was removed.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={handleGoBack}
            style={[
              styles.iconButton,
              { backgroundColor: colors.backgroundSecondary },
            ]}
          >
            <IconSymbol name="chevron.left" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            Task Details
          </Text>
          <View style={styles.iconButton} />
        </View>

        {/* Worker Info Card */}
        <View
          style={[
            styles.cardBase,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              marginBottom: Spacing.lg,
            },
          ]}
        >
          <View style={styles.workerRow}>
            {user?.avatar_url ? (
              <Image source={{ uri: user.avatar_url }} style={styles.avatar} />
            ) : (
              <View
                style={[
                  styles.avatarPlaceholder,
                  { backgroundColor: colors.primary },
                ]}
              >
                <Text style={styles.avatarInitial}>
                  {user?.name?.charAt(0) || "W"}
                </Text>
              </View>
            )}
            <View style={styles.workerInfo}>
              <Text style={[styles.workerName, { color: colors.text }]}>
                {user?.name || task.assignedTo.name}
              </Text>
              <Text style={[styles.workerRole, { color: colors.primary }]}>
                {user?.role === "field_worker"
                  ? "👷 Field Worker"
                  : user?.role || task.assignedTo.role}
              </Text>
            </View>
            <View
              style={[
                styles.statusIndicator,
                { backgroundColor: getStatusColor(taskStatus, colors) + "20" },
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: getStatusColor(taskStatus, colors) },
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: getStatusColor(taskStatus, colors) },
                ]}
              >
                {taskStatus === "completed"
                  ? "Done"
                  : taskStatus === "in_progress"
                    ? "Active"
                    : "Pending"}
              </Text>
            </View>
          </View>
        </View>

        {/* Task Info */}
        <View style={{ marginBottom: Spacing.lg }}>
          <View style={styles.badgeRow}>
            <StatusBadge
              label={task.priority.toUpperCase()}
              color={getPriorityColor(task.priority, colors)}
            />
            <StatusBadge
              label={taskStatus.replace("_", " ").toUpperCase()}
              color={getStatusColor(taskStatus, colors)}
            />
          </View>

          <Text style={[styles.taskTitle, { color: colors.text }]}>
            {task.title}
          </Text>
          <Text
            style={[styles.taskDescription, { color: colors.textSecondary }]}
          >
            {task.description}
          </Text>
        </View>

        {/* Progress Section - Enhanced */}
        <View
          style={[
            styles.progressSection,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.progressHeader}>
            <Text style={[styles.progressTitle, { color: colors.text }]}>
              📊 Progress
            </Text>
            <Text style={[styles.progressPercent, { color: colors.primary }]}>
              {currentProgress}%
            </Text>
          </View>

          <ProgressBar
            progress={currentProgress}
            height={16}
            variant="primary"
          />

          {/* Quick Progress Buttons */}
          <View style={styles.quickProgressRow}>
            {QUICK_PROGRESS.map((value) => (
              <TouchableOpacity
                key={value}
                style={[
                  styles.quickProgressBtn,
                  {
                    backgroundColor:
                      currentProgress === value
                        ? colors.primary
                        : colors.backgroundSecondary,
                    borderColor:
                      currentProgress === value
                        ? colors.primary
                        : colors.border,
                  },
                ]}
                onPress={() => setCurrentProgress(value)}
              >
                <Text
                  style={[
                    styles.quickProgressText,
                    { color: currentProgress === value ? "#FFF" : colors.text },
                  ]}
                >
                  {value}%
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Update Progress Button */}
          <TouchableOpacity
            style={[
              styles.updateProgressBtn,
              { backgroundColor: colors.primary },
            ]}
            onPress={openProgressModal}
          >
            <IconSymbol name="arrow.up" size={18} color="#FFF" />
            <Text style={styles.updateProgressText}>Update Progress</Text>
          </TouchableOpacity>
        </View>

        {/* Location Card */}
        <View
          style={[
            styles.cardBase,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              padding: Spacing.md,
              marginBottom: Spacing.md,
            },
          ]}
        >
          <View style={styles.locationHeader}>
            <View
              style={[
                styles.iconContainer,
                { backgroundColor: colors.primary + "20" },
              ]}
            >
              <IconSymbol
                name="location.fill"
                size={20}
                color={colors.primary}
              />
            </View>

            <View style={styles.locationContent}>
              <Text
                style={[styles.locationLabel, { color: colors.textSecondary }]}
              >
                Location
              </Text>
              <Text style={[styles.locationName, { color: colors.text }]}>
                {task.location.name}
              </Text>
              <Text
                style={[styles.locationAddress, { color: colors.textMuted }]}
              >
                {task.location.address}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.directionBtn, { backgroundColor: colors.primary }]}
              onPress={() => router.push("/worker/map")}
            >
              <IconSymbol name="arrow.right" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Time Grid */}
        <View style={styles.gridContainer}>
          <View
            style={[
              styles.gridItem,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <IconSymbol name="calendar" size={24} color={colors.info} />
            <Text style={[styles.gridLabel, { color: colors.textSecondary }]}>
              Due Date
            </Text>
            <Text style={[styles.gridValue, { color: colors.text }]}>
              {formatTaskDate(task.dueDate)}
            </Text>
          </View>
          <View
            style={[
              styles.gridItem,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <IconSymbol name="clock.fill" size={24} color={colors.warning} />
            <Text style={[styles.gridLabel, { color: colors.textSecondary }]}>
              Time Spent
            </Text>
            <Text style={[styles.gridValue, { color: colors.text }]}>
              {Math.round(
                task.estimatedHours * (currentProgress / 100 || 0) * 10,
              ) / 10}
              /{task.estimatedHours}h
            </Text>
          </View>
        </View>

        {/* Notes Section */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            📝 Notes ({taskNotes.length})
          </Text>
          <TouchableOpacity
            style={[styles.addPhotoBtn, { backgroundColor: colors.primary }]}
            onPress={() => setShowNotesModal(true)}
          >
            <IconSymbol name="plus" size={16} color="#FFF" />
            <Text style={styles.addPhotoText}>Add Note</Text>
          </TouchableOpacity>
        </View>

        {taskNotes.length === 0 ? (
          <TouchableOpacity
            style={[
              styles.emptyNotes,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() => setShowNotesModal(true)}
          >
            <IconSymbol name="pencil" size={32} color={colors.textMuted} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No notes yet
            </Text>
            <Text style={[styles.emptyHint, { color: colors.textMuted }]}>
              Tap to add your first note
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.notesContainer}>
            {taskNotes.map((note) => (
              <View
                key={note.id}
                style={[
                  styles.noteCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.noteHeader}>
                  <View style={styles.noteUserInfo}>
                    <View
                      style={[
                        styles.noteAvatar,
                        { backgroundColor: colors.primary },
                      ]}
                    >
                      <Text style={styles.noteAvatarText}>
                        {note.userName.charAt(0)}
                      </Text>
                    </View>
                    <View>
                      <Text
                        style={[styles.noteUserName, { color: colors.text }]}
                      >
                        {note.userName}
                      </Text>
                      <Text
                        style={[styles.noteTime, { color: colors.textMuted }]}
                      >
                        {formatNoteTime(note.timestamp)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.noteActions}>
                    <View
                      style={[
                        styles.noteProgressBadge,
                        { backgroundColor: colors.primary + "20" },
                      ]}
                    >
                      <Text
                        style={[
                          styles.noteProgressText,
                          { color: colors.primary },
                        ]}
                      >
                        {note.progress}%
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => handleDeleteNote(note.id)}>
                      <IconSymbol name="trash" size={18} color={colors.error} />
                    </TouchableOpacity>
                  </View>
                </View>
                <Text style={[styles.noteText, { color: colors.text }]}>
                  {note.text}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Photos Section */}
        <View style={[styles.sectionHeader, { marginTop: Spacing.lg }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            📸 Work Photos ({workPhotos.length})
          </Text>
          <TouchableOpacity
            style={[styles.addPhotoBtn, { backgroundColor: colors.primary }]}
            onPress={() => router.push("/worker/upload")}
          >
            <IconSymbol name="plus" size={16} color="#FFF" />
            <Text style={styles.addPhotoText}>Add</Text>
          </TouchableOpacity>
        </View>

        {workPhotos.length === 0 ? (
          <TouchableOpacity
            style={[
              styles.emptyPhotos,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() => router.push("/worker/upload")}
          >
            <IconSymbol name="camera.fill" size={40} color={colors.textMuted} />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No photos yet
            </Text>
            <Text style={[styles.emptyHint, { color: colors.textMuted }]}>
              Tap to upload work proof
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={{ marginBottom: Spacing.xl }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {workPhotos.map((photo) => (
                <View key={photo.id} style={styles.photoContainer}>
                  <Image
                    source={{ uri: photo.imageUri }}
                    style={styles.photoThumb}
                  />
                  {/* AI Verification Badge */}
                  {photo.aiResult && (
                    <View
                      style={[
                        styles.photoBadge,
                        {
                          backgroundColor: photo.aiResult.verified
                            ? "#22c55e"
                            : "#ef4444",
                        },
                      ]}
                    >
                      <Text style={styles.photoBadgeText}>
                        {photo.aiResult.verified ? "✓" : "✗"}{" "}
                        {photo.aiResult.confidence}%
                      </Text>
                    </View>
                  )}
                </View>
              ))}
              <TouchableOpacity
                style={[styles.addMorePhoto, { borderColor: colors.border }]}
                onPress={() => router.push("/worker/upload")}
              >
                <IconSymbol name="plus" size={24} color={colors.primary} />
                <Text style={[styles.addMoreText, { color: colors.primary }]}>
                  Add More
                </Text>
              </TouchableOpacity>
            </ScrollView>

            {/* Photo Details List */}
            <View style={{ marginTop: Spacing.md }}>
              {workPhotos.slice(0, 3).map((photo) => (
                <View
                  key={`detail-${photo.id}`}
                  style={[
                    styles.photoDetailCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Image
                    source={{ uri: photo.imageUri }}
                    style={styles.photoDetailThumb}
                  />
                  <View style={styles.photoDetailInfo}>
                    <Text
                      style={[
                        styles.photoDetailCaption,
                        { color: colors.text },
                      ]}
                      numberOfLines={1}
                    >
                      {photo.caption || "Work proof uploaded"}
                    </Text>
                    <Text
                      style={[
                        styles.photoDetailTime,
                        { color: colors.textMuted },
                      ]}
                    >
                      {formatNoteTime(photo.timestamp)}
                    </Text>
                    <View style={styles.photoDetailBadges}>
                      {photo.aiResult && (
                        <View
                          style={[
                            styles.miniDetailBadge,
                            {
                              backgroundColor: photo.aiResult.verified
                                ? "#22c55e20"
                                : "#ef444420",
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.miniDetailBadgeText,
                              {
                                color: photo.aiResult.verified
                                  ? "#22c55e"
                                  : "#ef4444",
                              },
                            ]}
                          >
                            AI: {photo.aiResult.confidence}%
                          </Text>
                        </View>
                      )}
                      {photo.gpsVerified !== null && (
                        <View
                          style={[
                            styles.miniDetailBadge,
                            {
                              backgroundColor: photo.gpsVerified
                                ? "#3b82f620"
                                : "#ef444420",
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.miniDetailBadgeText,
                              {
                                color: photo.gpsVerified
                                  ? "#3b82f6"
                                  : "#ef4444",
                              },
                            ]}
                          >
                            GPS: {photo.gpsVerified ? "✓" : "✗"}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                </View>
              ))}
              {workPhotos.length > 3 && (
                <TouchableOpacity
                  style={[
                    styles.viewAllPhotosBtn,
                    { borderColor: colors.border },
                  ]}
                  onPress={() => router.push("/worker/upload")}
                >
                  <Text
                    style={[
                      styles.viewAllPhotosText,
                      { color: colors.primary },
                    ]}
                  >
                    View all {workPhotos.length} photos →
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        <View style={{ height: 180 }} />
      </ScrollView>

      {/* Footer Actions */}
      <View
        style={[
          styles.footer,
          { backgroundColor: colors.background, borderTopColor: colors.border },
        ]}
      >
        {taskStatus === "pending" ? (
          <TouchableOpacity
            style={[styles.footerBtn, styles.startBtn]}
            onPress={handleStartTask}
          >
            <IconSymbol name="figure.walk" size={20} color="#FFF" />
            <Text style={styles.footerBtnText}>Start Task</Text>
          </TouchableOpacity>
        ) : taskStatus === "completed" ? (
          <View
            style={[styles.completedBanner, { backgroundColor: "#22c55e" }]}
          >
            <IconSymbol name="checkmark.circle.fill" size={24} color="#FFF" />
            <Text style={styles.completedText}>Task Completed! 🎉</Text>
          </View>
        ) : (
          <>
            <TouchableOpacity
              style={[
                styles.footerBtn,
                styles.uploadBtn,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              onPress={() => router.push("/worker/upload")}
            >
              <IconSymbol name="camera.fill" size={20} color={colors.primary} />
              <Text
                style={[
                  styles.footerBtnTextSecondary,
                  { color: colors.primary },
                ]}
              >
                Upload Photo
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.footerBtn, styles.completeBtn]}
              onPress={handleCompleteTask}
            >
              <IconSymbol name="checkmark.circle.fill" size={20} color="#FFF" />
              <Text style={styles.footerBtnText}>Complete Task</Text>
            </TouchableOpacity>
          </>
        )}
      </View>

      {/* Progress Update Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={showProgressModal}
        onRequestClose={() => setShowProgressModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Update Progress
              </Text>
              <TouchableOpacity onPress={() => setShowProgressModal(false)}>
                <IconSymbol name="xmark" size={24} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {/* Progress Display */}
            <View style={styles.modalProgressDisplay}>
              <Text
                style={[styles.modalProgressValue, { color: colors.primary }]}
              >
                {currentProgress}%
              </Text>
              <Text
                style={[styles.modalProgressLabel, { color: colors.textMuted }]}
              >
                Current Progress
              </Text>
            </View>

            {/* Progress Slider Buttons */}
            <View style={styles.modalProgressButtons}>
              {QUICK_PROGRESS.map((value) => (
                <TouchableOpacity
                  key={value}
                  style={[
                    styles.modalProgressBtn,
                    {
                      backgroundColor:
                        currentProgress === value
                          ? colors.primary
                          : colors.backgroundSecondary,
                    },
                  ]}
                  onPress={() => setCurrentProgress(value)}
                >
                  <Text
                    style={[
                      styles.modalProgressBtnText,
                      {
                        color: currentProgress === value ? "#FFF" : colors.text,
                      },
                    ]}
                  >
                    {value === 0
                      ? "Not Started"
                      : value === 100
                        ? "Complete"
                        : `${value}%`}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Increment/Decrement */}
            <View style={styles.incrementRow}>
              <TouchableOpacity
                style={[
                  styles.incrementBtn,
                  { backgroundColor: colors.backgroundSecondary },
                ]}
                onPress={() =>
                  setCurrentProgress(Math.max(0, currentProgress - 10))
                }
              >
                <Text style={[styles.incrementText, { color: colors.text }]}>
                  -10%
                </Text>
              </TouchableOpacity>
              <View
                style={[
                  styles.progressBarModal,
                  { backgroundColor: colors.backgroundSecondary },
                ]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${currentProgress}%`,
                      backgroundColor: colors.primary,
                    },
                  ]}
                />
              </View>
              <TouchableOpacity
                style={[
                  styles.incrementBtn,
                  { backgroundColor: colors.backgroundSecondary },
                ]}
                onPress={() =>
                  setCurrentProgress(Math.min(100, currentProgress + 10))
                }
              >
                <Text style={[styles.incrementText, { color: colors.text }]}>
                  +10%
                </Text>
              </TouchableOpacity>
            </View>

            {/* Notes Input */}
            <Text style={[styles.notesLabel, { color: colors.text }]}>
              Add Notes (Optional)
            </Text>
            <TextInput
              style={[
                styles.notesInput,
                {
                  backgroundColor: colors.backgroundSecondary,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
              placeholder="What did you accomplish?"
              placeholderTextColor={colors.textMuted}
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={3}
            />

            {/* Save Button */}
            <TouchableOpacity
              style={[
                styles.saveBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: isUpdating ? 0.7 : 1,
                },
              ]}
              onPress={handleUpdateProgress}
              disabled={isUpdating}
            >
              {isUpdating ? (
                <Text style={styles.saveBtnText}>Saving...</Text>
              ) : (
                <>
                  <IconSymbol name="checkmark" size={20} color="#FFF" />
                  <Text style={styles.saveBtnText}>Save Progress</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Add Note Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={showNotesModal}
        onRequestClose={() => setShowNotesModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                📝 Add Note
              </Text>
              <TouchableOpacity onPress={() => setShowNotesModal(false)}>
                <IconSymbol name="xmark" size={24} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {/* Current Progress Display */}
            <View
              style={[
                styles.noteModalProgress,
                { backgroundColor: colors.backgroundSecondary },
              ]}
            >
              <Text
                style={[
                  styles.noteModalProgressLabel,
                  { color: colors.textMuted },
                ]}
              >
                Current Progress
              </Text>
              <Text
                style={[
                  styles.noteModalProgressValue,
                  { color: colors.primary },
                ]}
              >
                {currentProgress}%
              </Text>
            </View>

            {/* Note Input */}
            <Text style={[styles.notesLabel, { color: colors.text }]}>
              Your Note
            </Text>
            <TextInput
              style={[
                styles.noteInputLarge,
                {
                  backgroundColor: colors.backgroundSecondary,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
              placeholder="Write your note about this task..."
              placeholderTextColor={colors.textMuted}
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={5}
              textAlignVertical="top"
            />

            {/* Character count */}
            <Text style={[styles.charCount, { color: colors.textMuted }]}>
              {notes.length}/500 characters
            </Text>

            {/* Save Note Button */}
            <TouchableOpacity
              style={[
                styles.saveBtn,
                {
                  backgroundColor: notes.trim()
                    ? colors.primary
                    : colors.backgroundSecondary,
                },
              ]}
              onPress={handleAddNote}
              disabled={!notes.trim()}
            >
              <IconSymbol
                name="checkmark"
                size={20}
                color={notes.trim() ? "#FFF" : colors.textMuted}
              />
              <Text
                style={[
                  styles.saveBtnText,
                  { color: notes.trim() ? "#FFF" : colors.textMuted },
                ]}
              >
                Save Note
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: Spacing.lg },

  // Header
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.lg,
  },
  headerTitle: { fontSize: FontSizes.xl, fontWeight: FontWeights.bold },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },

  // Cards
  cardBase: {
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    padding: Spacing.md,
  },

  // Worker Info
  workerRow: { flexDirection: "row", alignItems: "center" },
  avatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: "#eee" },
  avatarPlaceholder: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: { color: "#FFF", fontSize: 20, fontWeight: "700" },
  workerInfo: { flex: 1, marginLeft: Spacing.md },
  workerName: { fontSize: FontSizes.lg, fontWeight: FontWeights.bold },
  workerRole: { fontSize: FontSizes.sm, marginTop: 2 },
  statusIndicator: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  statusText: { fontSize: 12, fontWeight: "600" },

  // Task Details
  badgeRow: { flexDirection: "row", gap: Spacing.sm, marginBottom: Spacing.md },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 12, fontWeight: "bold" },
  taskTitle: { fontSize: 24, fontWeight: "800", marginBottom: Spacing.xs },
  taskDescription: { fontSize: FontSizes.md, lineHeight: 24 },

  // Progress Section
  progressSection: {
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.md,
  },
  progressTitle: { fontSize: FontSizes.lg, fontWeight: "700" },
  progressPercent: { fontSize: 28, fontWeight: "800" },
  quickProgressRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: Spacing.md,
    gap: 8,
  },
  quickProgressBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 1,
  },
  quickProgressText: { fontSize: 13, fontWeight: "600" },
  updateProgressBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: Spacing.md,
    gap: 8,
  },
  updateProgressText: { color: "#FFF", fontSize: 16, fontWeight: "700" },

  // Location Card
  locationHeader: { flexDirection: "row", alignItems: "center" },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginRight: Spacing.md,
  },
  locationContent: { flex: 1 },
  locationLabel: { fontSize: FontSizes.sm },
  locationName: { fontSize: FontSizes.md, fontWeight: FontWeights.bold },
  locationAddress: { fontSize: FontSizes.sm, marginTop: 2 },
  directionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  // Grid
  gridContainer: {
    flexDirection: "row",
    gap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  gridItem: {
    flex: 1,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    alignItems: "center",
  },
  gridLabel: { fontSize: 12, marginTop: 8 },
  gridValue: {
    fontSize: 13,
    fontWeight: "bold",
    textAlign: "center",
    marginTop: 4,
  },

  // Photos
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.md,
  },
  sectionTitle: { fontSize: FontSizes.lg, fontWeight: FontWeights.bold },
  addPhotoBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 4,
  },
  addPhotoText: { color: "#FFF", fontSize: 13, fontWeight: "600" },
  emptyPhotos: {
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    padding: Spacing.xl,
    alignItems: "center",
  },
  emptyText: { fontSize: FontSizes.md, marginTop: Spacing.md },
  emptyHint: { fontSize: FontSizes.sm, marginTop: 4 },
  photoContainer: { position: "relative", marginRight: 10 },
  photoThumb: { width: 140, height: 100, borderRadius: 12 },
  photoBadge: {
    position: "absolute",
    bottom: 6,
    right: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  photoBadgeText: { color: "#FFF", fontSize: 10, fontWeight: "700" },
  addMorePhoto: {
    width: 100,
    height: 100,
    borderRadius: 12,
    borderWidth: 2,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  addMoreText: { fontSize: 12, fontWeight: "600", marginTop: 4 },
  photoDetailCard: {
    flexDirection: "row",
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
    marginBottom: 8,
  },
  photoDetailThumb: { width: 60, height: 60 },
  photoDetailInfo: { flex: 1, padding: 10, justifyContent: "center" },
  photoDetailCaption: { fontSize: 13, fontWeight: "600" },
  photoDetailTime: { fontSize: 11, marginTop: 2 },
  photoDetailBadges: { flexDirection: "row", gap: 6, marginTop: 4 },
  miniDetailBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  miniDetailBadgeText: { fontSize: 10, fontWeight: "600" },
  viewAllPhotosBtn: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    marginTop: 4,
  },
  viewAllPhotosText: { fontSize: 13, fontWeight: "600" },

  // Footer
  footer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    padding: Spacing.lg,
    paddingBottom: Platform.OS === "ios" ? 34 : 20,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 12,
  },
  footerBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 14,
    gap: 8,
  },
  startBtn: { backgroundColor: "#10a37f" },
  uploadBtn: { borderWidth: 1 },
  completeBtn: { backgroundColor: "#22c55e" },
  footerBtnText: { color: "#FFF", fontSize: 16, fontWeight: "700" },
  footerBtnTextSecondary: { fontSize: 15, fontWeight: "600" },
  completedBanner: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 14,
    gap: 8,
  },
  completedText: { color: "#FFF", fontSize: 18, fontWeight: "700" },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: Spacing.lg,
    paddingBottom: Platform.OS === "ios" ? 40 : 30,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.lg,
  },
  modalTitle: { fontSize: 20, fontWeight: "700" },
  modalProgressDisplay: { alignItems: "center", marginBottom: Spacing.lg },
  modalProgressValue: { fontSize: 48, fontWeight: "800" },
  modalProgressLabel: { fontSize: 14, marginTop: 4 },
  modalProgressButtons: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: Spacing.lg,
  },
  modalProgressBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  modalProgressBtnText: { fontSize: 14, fontWeight: "600" },
  incrementRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: Spacing.lg,
  },
  incrementBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  incrementText: { fontSize: 14, fontWeight: "600" },
  progressBarModal: {
    flex: 1,
    height: 12,
    borderRadius: 6,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 6 },
  notesLabel: { fontSize: 14, fontWeight: "600", marginBottom: 8 },
  notesInput: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    fontSize: 15,
    minHeight: 80,
    textAlignVertical: "top",
    marginBottom: Spacing.lg,
  },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 14,
    gap: 8,
  },
  saveBtnText: { fontSize: 16, fontWeight: "700" },

  // Notes Section
  notesContainer: { marginBottom: Spacing.lg },
  emptyNotes: {
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    padding: Spacing.xl,
    alignItems: "center",
    marginBottom: Spacing.lg,
  },
  noteCard: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  noteHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: Spacing.sm,
  },
  noteUserInfo: { flexDirection: "row", alignItems: "center" },
  noteAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  noteAvatarText: { color: "#FFF", fontSize: 14, fontWeight: "700" },
  noteUserName: { fontSize: 14, fontWeight: "600" },
  noteTime: { fontSize: 12, marginTop: 2 },
  noteActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  noteProgressBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  noteProgressText: { fontSize: 12, fontWeight: "600" },
  noteText: { fontSize: 15, lineHeight: 22 },

  // Note Modal
  noteModalProgress: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: Spacing.md,
    borderRadius: 12,
    marginBottom: Spacing.lg,
  },
  noteModalProgressLabel: { fontSize: 14 },
  noteModalProgressValue: { fontSize: 24, fontWeight: "800" },
  noteInputLarge: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    fontSize: 16,
    minHeight: 150,
    textAlignVertical: "top",
    marginBottom: 8,
  },
  charCount: { fontSize: 12, textAlign: "right", marginBottom: Spacing.lg },
});
