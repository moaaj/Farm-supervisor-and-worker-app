import { IconSymbol } from "@/components/ui/icon-symbol";
import { ProgressBar } from "@/components/ui/ProgressBar";
import {
  BorderRadius,
  Colors,
  FontSizes,
  FontWeights,
  Spacing,
} from "@/constants/theme";
import { useAuth } from "@/contexts/AuthContext";
import { tasks as mockTasks } from "@/data/mockData";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { jobsAPI } from "@/services/api";
import { taskEvents } from "@/services/events";
import { API_BASE_URL } from "@/constants/config";
import { Task } from "@/types";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
} from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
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

// Note type for task notes
interface TaskNote {
  id: string;
  text: string;
  progress: number;
  timestamp: Date;
  userName: string;
}

// Work photo submission type (matching upload.tsx)
interface WorkPhoto {
  id: string;
  taskId: string;
  taskTitle: string;
  imageUri: string;
  caption: string;
  timestamp: Date;
  aiResult: {
    verified: boolean;
    confidence: number;
    category: string;
    detected_items?: string[];
    work_evidence?: string[];
    quality_issues?: string[];
    summary: string;
  } | null;
  gpsVerified: boolean | null;
  gpsDistance: number | null;
}

// Simple Badge Component for this screen
const StatusBadge = ({ label, color }: { label: string; color: string }) => (
  <View style={[styles.badge, { backgroundColor: color + "20" }]}>
    <Text style={[styles.badgeText, { color: color }]}>{label}</Text>
  </View>
);

// Quick progress buttons
const QUICK_PROGRESS = [0, 25, 50, 75, 100];

/** Map API job response to Task so detail screen can show jobs assigned from supervisor. */
function jobToTask(j: Record<string, unknown>): Task {
  const status = ((j.current_status === "cancelled"
    ? "pending"
    : j.current_status) || "pending") as Task["status"];
  return {
    id: (j.id as string) || "",
    title: (j.title as string) || "",
    description: (j.description as string) || "",
    status,
    priority: (j.priority as Task["priority"]) || "medium",
    dueDate:
      (j.end_date as string) ||
      (j.due_date as string) ||
      (j.start_date as string) ||
      new Date().toISOString(),
    createdAt: (j.created_at as string) || new Date().toISOString(),
    updatedAt: (j.updated_at as string) || new Date().toISOString(),
    progress: (typeof j.progress === "number"
      ? (j.progress as number)
      : typeof j.current_progress === "number"
        ? (j.current_progress as number)
        : 0) as number,
    estimatedHours: (j.estimated_hours as number) ?? 2,
    photos: [],
    assignedTo: {
      id: (j.assigned_to as string) || "",
      name: (j.assigned_to_name as string) || "—",
      role: "",
      phone: "",
      email: "",
      status: "online",
    },
    location: {
      id: (j.location_id as string) || "",
      name: (j.location_name as string) || "—",
      address: "",
      latitude: 0,
      longitude: 0,
    },
  };
}

export default function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme];
  const { user, token } = useAuth();
  const navigation = useNavigation();

  const [task, setTask] = useState<Task | null>(
    () => mockTasks.find((t) => t.id === id) || null,
  );
  const [isUpdating, setIsUpdating] = useState(false);
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [showNotesModal, setShowNotesModal] = useState(false);
  const [currentProgress, setCurrentProgress] = useState(0);
  const [notes, setNotes] = useState("");
  const [taskNotes, setTaskNotes] = useState<TaskNote[]>([]);
  const [taskStatus, setTaskStatus] = useState("in_progress");
  const [editingNote, setEditingNote] = useState<TaskNote | null>(null);
  const [workPhotos, setWorkPhotos] = useState<WorkPhoto[]>([]);

  // Load task from API when opened by id (so jobs assigned to this worker from supervisor are shown)
  useEffect(() => {
    if (!id) return;
    const fromMock = mockTasks.find((t) => t.id === id);
    if (token && token !== "demo_token") {
      jobsAPI
        .getById(id)
        .then((res) => setTask(jobToTask(res)))
        .catch(() => setTask(fromMock || null));
    } else {
      setTask(fromMock || null);
    }
  }, [id, token]);

  // Handle back navigation safely
  const handleGoBack = () => {
    if (navigation.canGoBack()) {
      router.back();
    } else {
      // If no screen to go back to, navigate to home
      router.replace("/(tabs)");
    }
  };

  // Storage key for task notes
  const getNotesStorageKey = () => `task_notes_${id}`;
  const getProgressStorageKey = () => `task_progress_${id}`;
  const PHOTOS_STORAGE_KEY = "work_photos_submissions";
  const PHOTOS_SYNC_KEY = `task_photos_synced_${id}`;

  // Load saved notes and progress when task is available (after mock or API load)
  useEffect(() => {
    if (task) loadSavedData();
  }, [id, task?.id]);

  // Sync any locally stored photos for this task to the backend so Supervisor can see them.
  const syncPhotosToBackend = async (photosToSync: WorkPhoto[]) => {
    try {
      if (!id || !photosToSync.length) return;

      const alreadySynced =
        Platform.OS === "web"
          ? localStorage.getItem(PHOTOS_SYNC_KEY)
          : await AsyncStorage.getItem(PHOTOS_SYNC_KEY);

      if (alreadySynced === "1") {
        return;
      }

      await Promise.all(
        photosToSync.map((p) =>
          fetch(`${API_BASE_URL}/tasks/${id}/photos`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              imageUri: p.imageUri,
              caption: p.caption,
              workerId: user?.id ?? null,
              workerName: user?.name ?? "",
              aiResult: p.aiResult,
              gpsVerified: p.gpsVerified,
              gpsDistance: p.gpsDistance,
            }),
          }).catch(() => undefined),
        ),
      );

      if (Platform.OS === "web") {
        localStorage.setItem(PHOTOS_SYNC_KEY, "1");
      } else {
        await AsyncStorage.setItem(PHOTOS_SYNC_KEY, "1");
      }
    } catch (error) {
      console.log("Error syncing photos to backend (kept locally):", error);
    }
  };

  // Load work photos when screen is focused (to get updates from upload page)
  useFocusEffect(
    useCallback(() => {
      loadWorkPhotos();
    }, [id]),
  );

  // Load work photos for this task from storage
  const loadWorkPhotos = async () => {
    try {
      const saved =
        Platform.OS === "web"
          ? localStorage.getItem(PHOTOS_STORAGE_KEY)
          : await AsyncStorage.getItem(PHOTOS_STORAGE_KEY);

      if (saved) {
        const allPhotos = JSON.parse(saved);
        // Filter photos for this specific task
        const taskPhotos = allPhotos
          .filter((p: WorkPhoto) => p.taskId === id)
          .map((p: any) => ({ ...p, timestamp: new Date(p.timestamp) }));
        setWorkPhotos(taskPhotos);

        // After loading local photos, try syncing them to the shared backend once
        await syncPhotosToBackend(taskPhotos);
      } else {
        setWorkPhotos([]);
      }
    } catch (error) {
      console.log("Error loading work photos:", error);
      setWorkPhotos([]);
    }
  };

  const loadSavedData = async () => {
    try {
      // Load notes
      const savedNotes =
        Platform.OS === "web"
          ? localStorage.getItem(getNotesStorageKey())
          : await AsyncStorage.getItem(getNotesStorageKey());

      if (savedNotes) {
        const parsed = JSON.parse(savedNotes);
        setTaskNotes(
          parsed.map((n: any) => ({ ...n, timestamp: new Date(n.timestamp) })),
        );
      }

      // Load progress
      const savedProgress =
        Platform.OS === "web"
          ? localStorage.getItem(getProgressStorageKey())
          : await AsyncStorage.getItem(getProgressStorageKey());

      if (savedProgress) {
        const { progress, status } = JSON.parse(savedProgress);
        setCurrentProgress(progress);
        setTaskStatus(status);
      } else if (task) {
        setCurrentProgress(task.progress);
        setTaskStatus(task.status);
      }
    } catch (error) {
      console.log("Error loading saved data:", error);
      if (task) {
        setCurrentProgress(task.progress);
        setTaskStatus(task.status);
      }
    }
  };

  // Save notes to storage
  const saveNotes = async (notesToSave: TaskNote[]) => {
    try {
      const data = JSON.stringify(notesToSave);
      if (Platform.OS === "web") {
        localStorage.setItem(getNotesStorageKey(), data);
      } else {
        await AsyncStorage.setItem(getNotesStorageKey(), data);
      }
    } catch (error) {
      console.log("Error saving notes:", error);
    }
  };

  // Save progress to storage with timestamp
  const saveProgress = async (progress: number, status: string) => {
    try {
      const data = JSON.stringify({
        progress,
        status,
        updatedAt: new Date().toISOString(), // Track when progress was updated
      });
      if (Platform.OS === "web") {
        localStorage.setItem(getProgressStorageKey(), data);
      } else {
        await AsyncStorage.setItem(getProgressStorageKey(), data);
      }
    } catch (error) {
      console.log("Error saving progress:", error);
    }
  };

  // Sync status/progress changes to the shared backend so Supervisor sees updates
  const syncStatusToBackend = async (status: string, progress: number) => {
    try {
      if (!id || !token || token === "demo_token") return;
      const statusMap: Record<
        string,
        "Pending" | "In Progress" | "Completed" | "Cancelled"
      > = {
        pending: "Pending",
        in_progress: "In Progress",
        completed: "Completed",
        cancelled: "Cancelled",
      };
      const apiStatus = statusMap[status] || "Pending";
      const updated = await jobsAPI.updateStatus(
        String(id),
        apiStatus,
        progress,
      );
      setTask((prev) => {
        if (prev) {
          const merged: Task = {
            ...prev,
            status: status as Task["status"],
            progress,
            updatedAt: new Date().toISOString(),
          };
          try {
            // Emit merged task (use local id) so listeners get a valid Task shape
            taskEvents.emit("taskUpdated", merged);
          } catch (e) {
            // ignore emitter failures
          }
          return merged;
        }
        // If prev not present, try to map API response to Task but ensure id is string
        try {
          const emitted = jobToTask(updated as any);
          taskEvents.emit("taskUpdated", emitted);
          return emitted;
        } catch (e) {
          return task;
        }
      });
    } catch (error) {
      console.log("Error syncing status to backend:", error);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Open progress update modal
  const openProgressModal = () => {
    setShowProgressModal(true);
  };

  // Handle progress update with notes
  const handleUpdateProgress = async () => {
    setIsUpdating(true);

    // Determine new status
    let newStatus = taskStatus;
    if (currentProgress === 100) {
      newStatus = "completed";
    } else if (currentProgress > 0) {
      newStatus = "in_progress";
    } else {
      newStatus = "pending";
    }

    // Save progress locally and sync to backend
    await saveProgress(currentProgress, newStatus);
    setTaskStatus(newStatus);
    await syncStatusToBackend(newStatus, currentProgress);

    // If we're running in demo/local mode (no backend), emit a local update so lists update
    if (!token || token === "demo_token") {
      if (task) {
        const updatedLocal = {
          ...task,
          status: newStatus as Task["status"],
          progress: currentProgress,
          updatedAt: new Date().toISOString(),
        };
        setTask(updatedLocal);
        try {
          taskEvents.emit("taskUpdated", updatedLocal);
        } catch (e) {}
      }
    }

    // Add note if provided
    if (notes.trim()) {
      const newNote: TaskNote = {
        id: `note_${Date.now()}`,
        text: notes.trim(),
        progress: currentProgress,
        timestamp: new Date(),
        userName: user?.name || "Worker",
      };

      const updatedNotes = [newNote, ...taskNotes];
      setTaskNotes(updatedNotes);
      await saveNotes(updatedNotes);
    }

    setIsUpdating(false);
    setShowProgressModal(false);

    if (Platform.OS === "web") {
      alert(
        `Progress updated to ${currentProgress}%!${notes ? " Note saved." : ""}`,
      );
    } else {
      Alert.alert(
        "✅ Progress Updated!",
        `Task progress is now ${currentProgress}%${notes ? "\n\nYour note has been saved." : ""}`,
        [{ text: "OK" }],
      );
    }
    setNotes("");
  };

  // Add a standalone note
  const handleAddNote = async () => {
    if (!notes.trim()) {
      if (Platform.OS === "web") {
        alert("Please enter a note");
      } else {
        Alert.alert("Error", "Please enter a note");
      }
      return;
    }

    const newNote: TaskNote = {
      id: `note_${Date.now()}`,
      text: notes.trim(),
      progress: currentProgress,
      timestamp: new Date(),
      userName: user?.name || "Worker",
    };

    const updatedNotes = [newNote, ...taskNotes];
    setTaskNotes(updatedNotes);
    await saveNotes(updatedNotes);

    setNotes("");
    setShowNotesModal(false);

    if (Platform.OS !== "web") {
      Alert.alert("✅ Note Saved!", "Your note has been added to this task.");
    }
  };

  // Delete a note
  const handleDeleteNote = (noteId: string) => {
    const confirmDelete = async () => {
      const updatedNotes = taskNotes.filter((n) => n.id !== noteId);
      setTaskNotes(updatedNotes);
      await saveNotes(updatedNotes);
    };

    if (Platform.OS === "web") {
      if (confirm("Delete this note?")) {
        confirmDelete();
      }
    } else {
      Alert.alert("Delete Note", "Are you sure you want to delete this note?", [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: confirmDelete },
      ]);
    }
  };

  // Format note timestamp
  const formatNoteTime = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - new Date(date).getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return new Date(date).toLocaleDateString();
  };

  // Quick complete task
  const handleCompleteTask = () => {
    const confirmComplete = () => {
      setCurrentProgress(100);
      setTaskStatus("completed");
      // Fire-and-forget sync to backend so Supervisor sees completion
      syncStatusToBackend("completed", 100);
      // Emit local update for demo mode so lists update immediately
      if (!token || token === "demo_token") {
        if (task) {
          const updatedLocal = {
            ...task,
            status: "completed" as Task["status"],
            progress: 100,
            updatedAt: new Date().toISOString(),
          };
          setTask(updatedLocal);
          try {
            taskEvents.emit("taskUpdated", updatedLocal);
          } catch (e) {}
        }
      }
      if (Platform.OS === "web") {
        alert("Task marked as complete!");
      } else {
        Alert.alert(
          "🎉 Task Completed!",
          "Great job! This task has been marked as complete.",
        );
      }
    };

    if (Platform.OS === "web") {
      if (confirm("Mark this task as complete?")) {
        confirmComplete();
      }
    } else {
      Alert.alert(
        "Complete Task",
        "Are you sure you want to mark this task as complete?",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Complete", style: "default", onPress: confirmComplete },
        ],
      );
    }
  };

  // Start task (change from pending to in_progress)
  const handleStartTask = () => {
    setTaskStatus("in_progress");
    setCurrentProgress(10);
    if (Platform.OS !== "web") {
      Alert.alert("🚀 Task Started!", "Good luck with your work!");
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "urgent":
        return colors.error;
      case "high":
        return colors.warning;
      case "medium":
        return colors.info;
      default:
        return colors.text;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "#22c55e";
      case "in_progress":
        return colors.primary;
      case "pending":
        return colors.warning;
      default:
        return colors.textMuted;
    }
  };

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
                { backgroundColor: getStatusColor(taskStatus) + "20" },
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: getStatusColor(taskStatus) },
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: getStatusColor(taskStatus) },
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
              color={getPriorityColor(task.priority)}
            />
            <StatusBadge
              label={taskStatus.replace("_", " ").toUpperCase()}
              color={getStatusColor(taskStatus)}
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
              onPress={() => router.push("/(tabs)/map")}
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
              {formatDate(task.dueDate)}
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
            onPress={() => router.push("/(tabs)/upload")}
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
            onPress={() => router.push("/(tabs)/upload")}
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
                onPress={() => router.push("/(tabs)/upload")}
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
                  onPress={() => router.push("/(tabs)/upload")}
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
              onPress={() => router.push("/(tabs)/upload")}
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
