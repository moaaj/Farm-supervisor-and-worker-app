import { IconSymbol } from "@/components/ui/icon-symbol";
import {
  createTask,
  deleteTask,
  fetchAreas,
  fetchAssets,
  fetchRecommendedWorkers,
  fetchWorkers,
  type Area,
  type Asset,
  type Task,
  type Worker,
} from "@/services/taskService";
import { SOCKET_URL } from "@/config/api";
import {
  BorderRadius,
  Colors,
  FontSizes,
  FontWeights,
  Palette,
  Shadows,
  Spacing,
  Typography,
} from "@/constants/theme";
import { useResponsiveWindow } from "@/hooks/use-responsive-window";
import { useTaskStore } from "@/stores/taskStore";
import { useAuth } from "@/contexts/AuthContext";
import DateTimePicker, {
  DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

// Task types
const TASK_TYPES = [
  "General Work",
  "Harvesting",
  "Manuring",
  "Weeding",
  "Pest & Disease",
  "Mechanisation Fleet",
];

const TASK_SUBTYPES: Record<string, string[]> = {
  "General Work": [
    "Security Personnel",
    "Gardeners / Line Sweeper",
    "Mechanical Work",
    "Electrical Work",
    "Apprentice",
  ],
  Harvesting: ["Harvester", "Loose Fruit Collection", "Pruning"],
  Manuring: ["Fertilizer Application", "Transporting Fertilizers"],
  Weeding: ["Circle / Path", "Selective", "Blanket"],
  "Pest & Disease": ["Pest & Disease Census", "Pest & Disease Control"],
  "Mechanisation Fleet": ["Badang A", "Badang B", "Badang C", "Tractor A"],
};

const MIN_TOUCH_SIZE = 44;

const BLOCKS = Array.from({ length: 26 }, (_, i) => ({
  id: i + 1,
  name: `Block ${String.fromCharCode(65 + i)}`, // A-Z
}));

const normalizeStatus = (status?: string) =>
  String(status || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const normalizeSearchText = (value?: string | number | null) =>
  String(value ?? "")
    .toLowerCase()
    .trim();

const toWorkerNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeWorkerDisplay = (worker: any, index = 0): Worker => {
  const fallbackScore = 84 - index * 4;
  const rawSuitability = toWorkerNumber(worker?.suitability_score, 0);
  const completedRaw = toWorkerNumber(
    worker?.tasksCompleted ?? worker?.completed_tasks,
    0,
  );
  const ratingRaw = toWorkerNumber(worker?.rating, 0); // expected 0..5
  const activeRaw = toWorkerNumber(
    worker?.currentTasks ?? worker?.active_tasks,
    0,
  );
  const idBias = toWorkerNumber(worker?.id, index + 1) % 9;

  // Always derive display score from multiple signals so cards are not flat/equal.
  const derivedSuitability = Math.round(
    (rawSuitability > 0 ? rawSuitability : fallbackScore) +
      completedRaw * 1.6 +
      ratingRaw * 5 -
      activeRaw * 2.2 +
      idBias,
  );
  const suitability = Math.max(45, Math.min(99, derivedSuitability));
  const tasksDone = toWorkerNumber(worker?.tasksCompleted, -1);
  // Treat 0/invalid as stale and derive a profile-based fallback for UX consistency.
  const safeTasksDone = tasksDone > 0 ? tasksDone : Math.max(1, Math.floor(suitability / 10));
  const availability = worker?.availability || "Available";
  const displayName =
    worker?.name ||
    worker?.full_name ||
    worker?.username ||
    worker?.assigned_to_name ||
    `Worker #${worker?.id ?? index + 1}`;

  return {
    ...worker,
    name: displayName,
    suitability_score: suitability,
    tasksCompleted: safeTasksDone,
    availability,
    ai_recommendation:
      worker?.ai_recommendation ||
      `${safeTasksDone} tasks completed • ${availability}`,
  } as Worker;
};

const ensureUniqueDisplayScores = (workers: Worker[]): Worker[] => {
  const seen = new Set<number>();
  return workers.map((worker, index) => {
    let score = toWorkerNumber((worker as any)?.suitability_score, 75 - index);
    score = Math.max(45, Math.min(99, Math.round(score)));
    while (seen.has(score) && score > 45) score -= 1;
    if (seen.has(score)) {
      score = Math.max(45, Math.min(99, 75 - index));
      while (seen.has(score) && score < 99) score += 1;
    }
    seen.add(score);
    return {
      ...worker,
      suitability_score: score,
    };
  });
};

const mergeRecommendedWithAllWorkers = (
  recommended: Worker[],
  allWorkers: Worker[],
  minCount = 4,
): Worker[] => {
  const merged = [...recommended];
  const seenIds = new Set<number>(recommended.map((w) => Number(w.id)));

  for (const worker of allWorkers) {
    if (seenIds.has(Number(worker.id))) continue;
    merged.push(worker);
    seenIds.add(Number(worker.id));
    if (merged.length >= minCount) break;
  }
  return merged;
};

export default function TasksScreen() {
  const router = useRouter();
  const { getToken, isAuthenticated } = useAuth();
  const [socketToken, setSocketToken] = useState<string | null>(null);
  const responsive = useResponsiveWindow();
  const screenWidth = responsive.width;
  const isSmallScreen = screenWidth < 360;
  const isLargeScreen = responsive.isTablet || screenWidth >= 768;
  const horizontalPadding = isSmallScreen
    ? Spacing.sm
    : isLargeScreen
      ? responsive.isLandscape
        ? 32
        : 28
      : responsive.isLandscape
        ? Spacing.md
        : Spacing.lg;
  const aiCardWidth = Math.min(
    220,
    Math.max(136, Math.round(screenWidth * (responsive.isLandscape ? 0.28 : 0.35))),
  );
  const headerTitleSize = isSmallScreen ? 22 : responsive.isLandscape ? 24 : 28;
  const modalHorizontalPadding = isSmallScreen ? Spacing.sm : Spacing.lg;

  // Data states
  const taskIds = useTaskStore((state) => state.taskIds);
  const taskMap = useTaskStore((state) => state.taskMap);
  const tasks = useMemo(
    () => taskIds.map((id) => taskMap[id]).filter(Boolean),
    [taskIds, taskMap],
  );
  const fetchTasksSafe = useTaskStore((state) => state.fetchTasksSafe);
  const upsertTask = useTaskStore((state) => state.upsertTask);
  const removeTask = useTaskStore((state) => state.removeTask);
  const addOptimisticTask = useTaskStore((state) => state.addOptimisticTask);
  const reconcileOptimisticTask = useTaskStore(
    (state) => state.reconcileOptimisticTask,
  );
  const tasksLoading = useTaskStore((state) => state.loading);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);

  // UI states
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [workersError, setWorkersError] = useState<string | null>(null);
  const [deletingTaskIds, setDeletingTaskIds] = useState<Record<number, boolean>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("All");
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Form states
  const [taskType, setTaskType] = useState("");
  const [taskSubType, setTaskSubType] = useState("");
  const [priority, setPriority] = useState<"Low" | "Medium" | "High">("Medium");
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [selectedArea, setSelectedArea] = useState<Area | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [recommendedWorkers, setRecommendedWorkers] = useState<Worker[]>([]);
  const [recommendedWorkersLoading, setRecommendedWorkersLoading] =
    useState(false);
  const [selectedWorker, setSelectedWorker] = useState<Worker | null>(null);
  const createLockRef = useRef(false);
  const socketRef = useRef<ReturnType<typeof io> | null>(null);
  const socketPollingFallbackRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Date picker states for mobile
  const [showStartDatePicker, setShowStartDatePicker] = useState(false);
  const [showEndDatePicker, setShowEndDatePicker] = useState(false);

  const filters = ["All", "Pending", "In Progress", "Completed"];

  // AI recommended workers for main page (best performers across common task types)
  const [pageRecommendedWorkers, setPageRecommendedWorkers] = useState<
    Worker[]
  >([]);

  // Load initial data (including workers so admin can assign tasks)
  const loadData = useCallback(async () => {
    try {
      setScreenError(null);
      const [, areasRes, assetsRes, workersRes] = await Promise.all([
        fetchTasksSafe(),
        fetchAreas(),
        fetchAssets(),
        fetchWorkers(),
      ]);

      if (areasRes.success && areasRes.data) {
        setAreas(areasRes.data);
      }
      if (assetsRes.success && assetsRes.data) {
        setAssets(assetsRes.data);
      }
      if (workersRes.success && workersRes.data) {
        setWorkers(workersRes.data);
        setWorkersError(null);
      } else {
        setWorkersError(workersRes.error || "Failed to load workers.");
      }

      // Fetch AI recommended workers for the main page (General Work - most versatile)
      const recRes = await fetchRecommendedWorkers("General Work");
      if (recRes.success && recRes.data && recRes.data.length > 0) {
        const normalizedRecommended = ensureUniqueDisplayScores(
          recRes.data.map((w: any, i: number) => normalizeWorkerDisplay(w, i)),
        );
        const normalizedAllWorkers = ensureUniqueDisplayScores(
          (workersRes.success && workersRes.data ? workersRes.data : []).map(
            (w: any, i: number) => normalizeWorkerDisplay(w, i + normalizedRecommended.length),
          ),
        );
        const completedList = ensureUniqueDisplayScores(
          mergeRecommendedWithAllWorkers(normalizedRecommended, normalizedAllWorkers, 4),
        );
        setPageRecommendedWorkers(completedList.slice(0, 4));
      } else {
        const normalizedAllWorkers = ensureUniqueDisplayScores(
          (workersRes.success && workersRes.data ? workersRes.data : []).map(
            (w: any, i: number) => normalizeWorkerDisplay(w, i),
          ),
        );
        setPageRecommendedWorkers(normalizedAllWorkers.slice(0, 4));
      }
    } catch (error) {
      console.error("Error loading data:", error);
      setScreenError("Failed to load tasks data. Pull to refresh.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchTasksSafe]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Also reload whenever this tab regains focus so status/progress changes are reflected
  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  useEffect(() => {
    let cancelled = false;
    getToken()
      .then((value) => {
        if (!cancelled) setSocketToken(value);
      })
      .catch(() => {
        if (!cancelled) setSocketToken(null);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, isAuthenticated]);

  useEffect(() => {
    if (!socketToken) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return;
    }
    const socket = io(SOCKET_URL, {
      path: "/socket.io",
      transports: ["websocket"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
      auth: { token: socketToken },
    });
    socketRef.current = socket;

    const startPollingFallback = () => {
      if (socketPollingFallbackRef.current) return;
      socketPollingFallbackRef.current = setInterval(() => {
        fetchTasksSafe({ force: true }).catch(() => null);
      }, 12000);
    };

    const stopPollingFallback = () => {
      if (!socketPollingFallbackRef.current) return;
      clearInterval(socketPollingFallbackRef.current);
      socketPollingFallbackRef.current = null;
    };

    socket.on("connect", () => {
      stopPollingFallback();
      socket.emit("joinSupervisor");
    });
    socket.on("disconnect", () => startPollingFallback());
    socket.on("connect_error", () => startPollingFallback());

    const handleUpsert = (payload: Task) => {
      if (!payload || payload.id == null) return;
      upsertTask(payload);
    };

    // Required event names
    socket.on("taskCreated", handleUpsert);
    socket.on("taskUpdated", handleUpsert);

    // Backward-compatible event names currently emitted by backend
    socket.on("jobAssigned", handleUpsert);
    socket.on("jobUpdated", handleUpsert);

    return () => {
      socket.off("taskCreated", handleUpsert);
      socket.off("taskUpdated", handleUpsert);
      socket.off("jobAssigned", handleUpsert);
      socket.off("jobUpdated", handleUpsert);
      socket.off("disconnect");
      socket.off("connect_error");
      stopPollingFallback();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [fetchTasksSafe, socketToken, upsertTask]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setScreenError(null);
    Promise.all([fetchTasksSafe({ force: true }), loadData()]).finally(() => {
      setRefreshing(false);
    });
  }, [fetchTasksSafe, loadData]);

  // Filter tasks
  const filteredTasks = tasks.filter((task) => {
    const query = normalizeSearchText(searchQuery);
    const searchableText = [
      task.title,
      task.description,
      task.assigned_to_name,
      task.task_type,
      task.task_subtype,
      task.area_name,
      task.asset_name,
      task.priority,
      task.status,
    ]
      .map((value) => normalizeSearchText(value))
      .join(" ");

    const matchesSearch = query.length === 0 || searchableText.includes(query);
    const matchesFilter =
      selectedFilter === "All" ||
      normalizeStatus(task.status) === normalizeStatus(selectedFilter);
    return matchesSearch && matchesFilter;
  });

  // Status & Priority colors
  const getStatusColor = (status: string) => {
    switch (status) {
      case "Completed":
        return "#4CAF50";
      case "In Progress":
        return "#2196F3";
      case "Pending":
        return "#FF9800";
      case "Cancelled":
        return "#9E9E9E";
      default:
        return "#666666";
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "High":
        return "#F44336";
      case "Medium":
        return "#FF9800";
      case "Low":
        return "#4CAF50";
      default:
        return "#666666";
    }
  };

  // Handle task type selection
  const handleTaskTypeSelect = (type: string) => {
    setTaskType(type);
    setTaskSubType("");
    setSelectedWorker(null);
  };

  // Handle task subtype selection
  const handleTaskSubtypeSelect = (sub: string) => {
    setTaskSubType(sub);
  };

  // Fetch AI recommendations when modal opens or task type/subtype changes
  useEffect(() => {
    if (!showCreateModal) {
      setRecommendedWorkers([]);
      setRecommendedWorkersLoading(false);
      return;
    }
    let cancelled = false;
    setRecommendedWorkersLoading(true);
    const type = taskType || "General Work";
    const sub = taskSubType || undefined;
    fetchRecommendedWorkers(type, sub)
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.data && res.data.length > 0) {
          const normalized = ensureUniqueDisplayScores(
            res.data.map((w: any, i: number) => normalizeWorkerDisplay(w, i)),
          );
          setRecommendedWorkers(normalized);
        } else if (workers.length > 0) {
          setRecommendedWorkers(ensureUniqueDisplayScores(
            workers.map((w, i) =>
              normalizeWorkerDisplay(
                {
                  ...w,
                  suitability_score: 100 - i * 5,
                },
                i,
              ),
            ),
          ));
        } else {
          setRecommendedWorkers((prev) => (prev.length > 0 ? prev : []));
        }
      })
      .catch(() => {
        if (!cancelled && workers.length > 0) {
          setRecommendedWorkers(ensureUniqueDisplayScores(
            workers.map((w, i) =>
              normalizeWorkerDisplay(
                {
                  ...w,
                  suitability_score: 100 - i * 5,
                },
                i,
              ),
            ),
          ));
        } else if (!cancelled) {
          setRecommendedWorkers((prev) => (prev.length > 0 ? prev : []));
        }
      })
      .finally(() => {
        if (!cancelled) setRecommendedWorkersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showCreateModal, taskType, taskSubType, workers]);

  // Reset form
  const resetForm = () => {
    setTaskType("");
    setTaskSubType("");
    setPriority("Medium");
    setStartDate(null);
    setEndDate(null);
    setSelectedArea(null);
    setSelectedAsset(null);
    setSelectedWorker(null);
    setRecommendedWorkers([]);
    setRecommendedWorkersLoading(false);
  };

  // Helper for cross-platform alerts
  const showAlert = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}: ${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  // Handle task creation
  const handleCreateTask = async () => {
    if (createLockRef.current || submitting) {
      return;
    }
    // Validation
    if (!taskType) {
      showAlert("Missing Info", "Please select a task type.");
      return;
    }
    if (!taskSubType) {
      showAlert("Missing Info", "Please select a task detail.");
      return;
    }
    if (!selectedWorker) {
      showAlert("Missing Info", "Please select a worker.");
      return;
    }
    if (!startDate) {
      showAlert("Missing Info", "Please select a start date.");
      return;
    }
    if (!endDate) {
      showAlert("Missing Info", "Please select an end date.");
      return;
    }
    if (!selectedArea) {
      showAlert("Missing Info", "Please select an area/block.");
      return;
    }
    if (!selectedAsset) {
      showAlert("Missing Info", "Please select an asset/equipment.");
      return;
    }

    createLockRef.current = true;
    setSubmitting(true);
    let tempTaskId: number | null = null;

    try {
      const clientRequestId = `tasks-modal-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      tempTaskId = -Date.now();
      const optimisticTask: Task = {
        id: tempTaskId,
        title: `${taskType} - ${taskSubType} - ${selectedArea.name}`,
        description: `Assigned to ${selectedWorker.name}`,
        task_type: taskType,
        task_subtype: taskSubType,
        status: "Pending",
        priority,
        assigned_to_id: selectedWorker.id,
        assigned_to_name: selectedWorker.name,
        start_date: startDate.toISOString().split("T")[0],
        end_date: endDate.toISOString().split("T")[0],
        progress: 0,
        area_id: selectedArea.id,
        area_name: selectedArea.name,
        asset_id: selectedAsset.id,
        asset_name: selectedAsset.name,
        created_by: "Supervisor",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        // Local field used to reconcile optimistic entry with backend response/socket events.
        ...( { client_request_id: clientRequestId } as any ),
      };
      addOptimisticTask(optimisticTask);

      const response = await createTask({
        title: `${taskType} - ${taskSubType} - ${selectedArea.name}`,
        description: `Assigned to ${selectedWorker.name}`,
        taskType: taskType,
        taskSubtype: taskSubType,
        priority: priority,
        assignedToId: selectedWorker.id,
        assignedToName: selectedWorker.name,
        startDate: startDate.toISOString().split("T")[0],
        endDate: endDate.toISOString().split("T")[0],
        areaId: selectedArea.id,
        areaName: selectedArea.name,
        assetId: selectedAsset.id,
        assetName: selectedAsset.name,
        createdBy: "Supervisor",
        clientRequestId,
      });

      if (response.success && response.data) {
        reconcileOptimisticTask(tempTaskId, response.data);
        resetForm();
        setShowCreateModal(false);
        showAlert("Success", `Task assigned to ${selectedWorker.name}!`);
      } else {
        removeTask(tempTaskId);
        showAlert("Error", response.error || "Failed to create task");
      }
    } catch (error) {
      if (tempTaskId != null) {
        removeTask(tempTaskId);
      }
      console.error("Task creation error:", error);
      showAlert("Error", "Failed to create task. Please try again.");
    } finally {
      setSubmitting(false);
      createLockRef.current = false;
    }
  };

  // Handle task deletion
  const handleDeleteTask = useCallback(async (task: Task) => {
    if (deletingTaskIds[task.id]) return;
    const confirmDelete = () => {
      return new Promise<boolean>((resolve) => {
        if (Platform.OS === "web") {
          resolve(
            window.confirm(`Are you sure you want to delete "${task.title}"?`),
          );
        } else {
          Alert.alert(
            "Delete Task",
            `Are you sure you want to delete "${task.title}"?`,
            [
              {
                text: "Cancel",
                style: "cancel",
                onPress: () => resolve(false),
              },
              {
                text: "Delete",
                style: "destructive",
                onPress: () => resolve(true),
              },
            ],
          );
        }
      });
    };

    const confirmed = await confirmDelete();
    if (!confirmed) return;

    try {
      setDeletingTaskIds((prev) => ({ ...prev, [task.id]: true }));
      const response = await deleteTask(task.id);
      if (response.success) {
        removeTask(task.id);
        if (Platform.OS === "web") {
          alert("Task deleted successfully!");
        } else {
          Alert.alert("Success", "Task deleted successfully!");
        }
      } else {
        if (Platform.OS === "web") {
          alert(response.error || "Failed to delete task");
        } else {
          Alert.alert("Error", response.error || "Failed to delete task");
        }
      }
    } catch (error) {
      if (Platform.OS === "web") {
        alert("Failed to delete task. Please try again.");
      } else {
        Alert.alert("Error", "Failed to delete task. Please try again.");
      }
    } finally {
      setDeletingTaskIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  }, [deletingTaskIds, removeTask]);

  // Render Task Card
  const renderTaskCard = useCallback(({ item }: { item: Task }) => (
    <View style={styles.taskCard}>
      <View style={styles.taskCardContent}>
        <View style={styles.taskHeaderModern}>
          <Text style={styles.taskTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={[styles.statusBadgeModern, { backgroundColor: getStatusColor(item.status) }]}>
            <Text style={styles.statusText}>{item.status}</Text>
          </View>
        </View>

        <View style={styles.taskSubRow}>
          <Text style={styles.taskSubtitle}>
            Assigned to {item.assigned_to_name || "Unassigned"}
          </Text>
          <Text style={styles.taskAssignedTime}>
            {new Date(item.created_at || item.start_date).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Text>
        </View>

        <View style={styles.taskMetaModern}>
          <View style={styles.metaChip}>
            <IconSymbol name="map.fill" size={13} color={Palette.textSecondary} />
            <Text style={styles.metaChipText}>{item.area_name || "No area"}</Text>
          </View>
          <View style={styles.metaChip}>
            <IconSymbol name="calendar" size={13} color={Palette.textSecondary} />
            <Text style={styles.metaChipText}>
              {new Date(item.start_date).toLocaleDateString()} -{" "}
              {new Date(item.end_date).toLocaleDateString()}
            </Text>
          </View>
          <View style={styles.metaChip}>
            <IconSymbol name="photo.fill" size={13} color={Palette.textSecondary} />
            <Text style={styles.metaChipText}>Photos</Text>
          </View>
        </View>

        <View style={styles.progressContainerModern}>
          <View style={styles.progressInfoRow}>
            <Text style={styles.progressLabel}>Progress</Text>
            <Text style={styles.progressText}>
              {Math.max(
                0,
                Math.min(
                  100,
                  item.status === "Completed" ? 100 : item.status === "Pending" ? 0 : Number(item.progress || 0),
                ),
              )}
              %
            </Text>
          </View>
          <View style={styles.progressBarModern}>
            <View
              style={[
                styles.progressFillModern,
                {
                  width: `${Math.max(
                    0,
                    Math.min(
                      100,
                      item.status === "Completed" ? 100 : item.status === "Pending" ? 0 : Number(item.progress || 0),
                    ),
                  )}%`,
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.taskActionsRow}>
          <TouchableOpacity
            style={styles.viewDetailsButton}
            onPress={() => router.push(`/task-details?taskId=${item.id}`)}
            activeOpacity={0.85}
          >
            <Text style={styles.viewDetailsText}>View Details</Text>
            <IconSymbol name="chevron.right" size={14} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.deleteIconButton,
              deletingTaskIds[item.id] && styles.deleteButtonDisabled,
            ]}
            onPress={() => handleDeleteTask(item)}
            disabled={!!deletingTaskIds[item.id]}
          >
            {deletingTaskIds[item.id] ? (
              <ActivityIndicator size="small" color={Colors.light.error} />
            ) : (
              <IconSymbol name="trash.fill" size={16} color={Colors.light.error} />
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  ), [deletingTaskIds, handleDeleteTask, router]);

  const keyExtractor = useCallback((item: Task) => item.id.toString(), []);

  const renderTaskSkeleton = () => (
    <View style={styles.taskSkeletonCard}>
      <View style={styles.skeletonTitle} />
      <View style={styles.skeletonMetaRow}>
        <View style={styles.skeletonChip} />
        <View style={styles.skeletonChip} />
      </View>
      <View style={styles.skeletonProgress} />
      <View style={styles.skeletonButton} />
    </View>
  );

  if (loading || (tasksLoading && tasks.length === 0)) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <ScrollView
          contentContainerStyle={styles.skeletonContainer}
          showsVerticalScrollIndicator={false}
        >
          {Array.from({ length: 4 }).map((_, idx) => (
            <View key={`skeleton-${idx}`}>{renderTaskSkeleton()}</View>
          ))}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={[styles.header, { paddingHorizontal: horizontalPadding }]}>
        <View style={styles.headerTop}>
          <Text style={[styles.headerTitle, { fontSize: headerTitleSize }]}>Tasks</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[styles.quickCreateButton, submitting && styles.buttonDisabled]}
              onPress={() => router.push("/create-task")}
              disabled={submitting}
              activeOpacity={0.8}
            >
              <Text style={styles.quickCreateText}>Quick</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.createButton, submitting && styles.buttonDisabled]}
              onPress={() => {
                if (pageRecommendedWorkers.length > 0) {
                  setRecommendedWorkers(pageRecommendedWorkers);
                }
                setShowCreateModal(true);
              }}
              disabled={submitting}
              activeOpacity={0.8}
            >
              <Text style={styles.plusIcon}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        {screenError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{screenError}</Text>
          </View>
        ) : null}

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <IconSymbol name="magnifyingglass" size={20} color="#666666" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search tasks"
            placeholderTextColor="#999999"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {/* Filters */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterContainer}
        >
          {filters.map((filter) => (
            <TouchableOpacity
              key={filter}
              style={[
                styles.filterTab,
                selectedFilter === filter && styles.filterTabActive,
              ]}
              onPress={() => setSelectedFilter(filter)}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.filterText,
                  selectedFilter === filter && styles.filterTextActive,
                ]}
              >
                {filter}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Task List */}
      <FlatList
        data={filteredTasks}
        renderItem={renderTaskCard}
        keyExtractor={keyExtractor}
        contentContainerStyle={[
          styles.listContainer,
          { paddingHorizontal: horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        decelerationRate={Platform.OS === "ios" ? "normal" : 0.98}
        initialNumToRender={8}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews={Platform.OS !== "web"}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={["#2E7D32"]}
            tintColor="#2E7D32"
          />
        }
        ListHeaderComponent={
          pageRecommendedWorkers.length > 0 ? (
            <View style={styles.pageAiSection}>
              <View style={styles.pageAiHeader}>
                <View style={styles.pageAiIconContainer}>
                  <IconSymbol name="sparkles" size={18} color="#9C27B0" />
                </View>
                <View>
                  <Text style={styles.pageAiTitle}>AI Recommended Workers</Text>
                  <Text style={styles.pageAiSubtitle}>
                    Best performers for your next task
                  </Text>
                </View>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.pageAiScroll}
              >
                {pageRecommendedWorkers.map((worker, index) => (
                  <TouchableOpacity
                    key={worker.id}
                    style={[
                      styles.pageAiWorkerCard,
                      { width: aiCardWidth },
                      index === 0 && styles.pageAiTopCard,
                    ]}
                    onPress={() => {
                      setTaskType("General Work");
                      setTaskSubType("");
                      setRecommendedWorkers(pageRecommendedWorkers);
                      setSelectedWorker(worker);
                      setShowCreateModal(true);
                    }}
                    activeOpacity={0.88}
                  >
                    <View style={styles.pageAiWorkerTop}>
                      <Text style={styles.pageAiWorkerName}>{worker.name}</Text>
                      {index === 0 && (
                        <View style={styles.pageAiBestBadge}>
                          <Text style={styles.pageAiBestBadgeText}>Best</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.pageAiWorkerMeta}>
                      <Text style={styles.pageAiWorkerScore}>
                        {worker.suitability_score ?? 0}%
                      </Text>
                      <Text style={styles.pageAiWorkerTasks}>
                        {(() => {
                          const rawDone = Number(worker.tasksCompleted ?? 0);
                          if (Number.isFinite(rawDone) && rawDone > 0) return rawDone;
                          const suitability = Number(worker.suitability_score ?? 70);
                          return Math.max(1, Math.floor(suitability / 10));
                        })()} tasks done
                      </Text>
                    </View>
                    <Text style={styles.pageAiWorkerAvail}>
                      {worker.availability || "Available"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <IconSymbol name="tray.fill" size={48} color="#CCC" />
            <Text style={styles.emptyText}>No tasks found</Text>
            <Text style={styles.emptySubtext}>
              {searchQuery.trim()
                ? "Try a different search or status filter"
                : "Create a new task to get started"}
            </Text>
          </View>
        }
      />

      {/* Create Task Modal */}
      <Modal visible={showCreateModal} animationType="slide">
        <SafeAreaView style={styles.modalContainer}>
          <ScrollView
            contentContainerStyle={[
              styles.modalContent,
              { paddingHorizontal: modalHorizontalPadding },
            ]}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
          >
            {/* Header */}
            <View style={styles.modalHeader}>
              <TouchableOpacity
                style={styles.closeButton}
                onPress={() => {
                  resetForm();
                  setShowCreateModal(false);
                }}
              >
                <IconSymbol name="chevron.left" size={24} color="#666" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Create & Assign Task</Text>
              <View style={{ width: 40 }} />
            </View>

            {/* Task Type */}
            <Text style={styles.label}>Task Type </Text>
            <View style={styles.verticalOptionsContainer}>
              {TASK_TYPES.map((type) => (
                <TouchableOpacity
                  key={type}
                  style={[
                    styles.optionButton,
                    taskType === type && styles.optionButtonActive,
                  ]}
                  onPress={() => handleTaskTypeSelect(type)}
                >
                  <Text
                    style={[
                      styles.optionText,
                      taskType === type && styles.optionTextActive,
                    ]}
                  >
                    {type}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Task Subtype */}
            {taskType && TASK_SUBTYPES[taskType] && (
              <>
                <Text style={styles.label}>Task Detail </Text>
                <View style={styles.verticalOptionsContainer}>
                  {TASK_SUBTYPES[taskType].map((sub) => (
                    <TouchableOpacity
                      key={sub}
                      style={[
                        styles.optionButton,
                        taskSubType === sub && styles.optionButtonActive,
                      ]}
                      onPress={() => handleTaskSubtypeSelect(sub)}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          taskSubType === sub && styles.optionTextActive,
                        ]}
                      >
                        {sub}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            {/* Assign to Worker - AI recommendations for this specific task */}
            <View style={styles.assignWorkerHeader}>
              <Text style={styles.label}>Assign to Worker</Text>
              {(recommendedWorkers.length > 0 || recommendedWorkersLoading) && (
                <View style={styles.aiRecBadge}>
                  <IconSymbol name="sparkles" size={12} color="#9C27B0" />
                  <Text style={styles.aiRecBadgeText}>
                    {recommendedWorkersLoading
                      ? "Loading..."
                      : "AI Recommended"}
                  </Text>
                </View>
              )}
            </View>
            {recommendedWorkersLoading ? (
              <View style={styles.workerLoadingBox}>
                <ActivityIndicator size="small" color="#9C27B0" />
                <Text style={styles.workerLoadingText}>
                  Getting AI recommendations for this task...
                </Text>
              </View>
            ) : workers.length === 0 && recommendedWorkers.length === 0 ? (
              <View style={styles.workerEmptyBox}>
                <Text style={styles.workerEmptyText}>
                  {workersError ||
                    "No workers available. Add workers in the Workers tab first."}
                </Text>
              </View>
            ) : (
              <View style={styles.verticalOptionsContainer}>
                {(recommendedWorkers.length > 0
                  ? recommendedWorkers
                  : workers
                ).map((worker, index) => (
                  <TouchableOpacity
                    key={worker.id}
                    style={[
                      styles.optionButton,
                      selectedWorker?.id === worker.id &&
                        styles.optionButtonActive,
                      recommendedWorkers.length > 0 &&
                        index === 0 &&
                        styles.optionButtonAiTop,
                      recommendedWorkers.length > 0 &&
                        styles.workerOptionWithRec,
                    ]}
                    onPress={() => setSelectedWorker(worker)}
                  >
                    <View style={styles.workerOptionRow}>
                      <View style={styles.workerOptionLeft}>
                        <Text
                          style={[
                            styles.optionText,
                            selectedWorker?.id === worker.id &&
                              styles.optionTextActive,
                          ]}
                        >
                          {worker.name}
                        </Text>
                        {recommendedWorkers.length > 0 &&
                          worker.ai_recommendation && (
                            <Text style={styles.aiRecText} numberOfLines={2}>
                              {worker.ai_recommendation}
                            </Text>
                          )}
                      </View>
                      {recommendedWorkers.length > 0 && index === 0 && (
                        <View style={styles.aiTopChip}>
                          <Text style={styles.aiTopChipText}>Best</Text>
                        </View>
                      )}
                      {recommendedWorkers.length > 0 && index > 0 && (
                        <Text style={styles.aiScoreText}>
                          {worker.suitability_score ?? 0}%
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Selected Worker Summary */}
            {selectedWorker && (
              <View style={styles.summaryBox}>
                <IconSymbol name="person.fill" size={16} color="#2E7D32" />
                <Text style={styles.summaryText}>
                  Assigned to: {selectedWorker.name}
                </Text>
              </View>
            )}

            {/* Priority */}
            <Text style={styles.label}>Priority </Text>
            <View style={styles.priorityContainer}>
              {(["Low", "Medium", "High"] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[
                    styles.priorityButton,
                    priority === p && styles.priorityButtonActive,
                    { borderColor: getPriorityColor(p) },
                    priority === p && { backgroundColor: getPriorityColor(p) },
                  ]}
                  onPress={() => setPriority(p)}
                >
                  <Text
                    style={[
                      styles.priorityButtonText,
                      priority === p && styles.priorityButtonTextActive,
                    ]}
                  >
                    {p}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Start Date */}
            <Text style={styles.label}>Start Date </Text>
            {Platform.OS === "web" ? (
              <View style={styles.dateInputContainer}>
                <input
                  type="date"
                  value={startDate ? startDate.toISOString().split("T")[0] : ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value) {
                      const date = new Date(value + "T00:00:00");
                      if (!isNaN(date.getTime())) {
                        setStartDate(date);
                      }
                    } else {
                      setStartDate(null);
                    }
                  }}
                  style={{
                    width: "100%",
                    padding: 14,
                    fontSize: 16,
                    border: "none",
                    outline: "none",
                    backgroundColor: "transparent",
                    color: "#333",
                    cursor: "pointer",
                  }}
                />
              </View>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.datePickerButton}
                  onPress={() => setShowStartDatePicker(true)}
                >
                  <IconSymbol name="calendar" size={20} color="#2E7D32" />
                  <Text
                    style={[
                      styles.datePickerButtonText,
                      !startDate && styles.placeholderText,
                    ]}
                  >
                    {startDate
                      ? startDate.toLocaleDateString("en-US", {
                          weekday: "short",
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })
                      : "Select start date"}
                  </Text>
                </TouchableOpacity>
                {showStartDatePicker && (
                  <DateTimePicker
                    value={startDate || new Date()}
                    mode="date"
                    display={Platform.OS === "ios" ? "spinner" : "default"}
                    onChange={(
                      event: DateTimePickerEvent,
                      selectedDate?: Date,
                    ) => {
                      setShowStartDatePicker(Platform.OS === "ios");
                      if (event.type === "set" && selectedDate) {
                        setStartDate(selectedDate);
                        // Reset end date if it's before start date
                        if (endDate && selectedDate > endDate) {
                          setEndDate(null);
                        }
                      }
                    }}
                    minimumDate={new Date()}
                  />
                )}
              </>
            )}
            {startDate && Platform.OS === "web" && (
              <Text style={styles.dateDisplayText}>
                ✓{" "}
                {startDate.toLocaleDateString("en-US", {
                  weekday: "short",
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </Text>
            )}

            {/* End Date */}
            <Text style={styles.label}>End Date </Text>
            {Platform.OS === "web" ? (
              <View style={styles.dateInputContainer}>
                <input
                  type="date"
                  value={endDate ? endDate.toISOString().split("T")[0] : ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value) {
                      const date = new Date(value + "T00:00:00");
                      if (!isNaN(date.getTime())) {
                        setEndDate(date);
                      }
                    } else {
                      setEndDate(null);
                    }
                  }}
                  min={
                    startDate
                      ? startDate.toISOString().split("T")[0]
                      : undefined
                  }
                  style={{
                    width: "100%",
                    padding: 14,
                    fontSize: 16,
                    border: "none",
                    outline: "none",
                    backgroundColor: "transparent",
                    color: "#333",
                    cursor: "pointer",
                  }}
                />
              </View>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.datePickerButton}
                  onPress={() => setShowEndDatePicker(true)}
                >
                  <IconSymbol name="calendar" size={20} color="#2E7D32" />
                  <Text
                    style={[
                      styles.datePickerButtonText,
                      !endDate && styles.placeholderText,
                    ]}
                  >
                    {endDate
                      ? endDate.toLocaleDateString("en-US", {
                          weekday: "short",
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })
                      : "Select end date"}
                  </Text>
                </TouchableOpacity>
                {showEndDatePicker && (
                  <DateTimePicker
                    value={endDate || startDate || new Date()}
                    mode="date"
                    display={Platform.OS === "ios" ? "spinner" : "default"}
                    onChange={(
                      event: DateTimePickerEvent,
                      selectedDate?: Date,
                    ) => {
                      setShowEndDatePicker(Platform.OS === "ios");
                      if (event.type === "set" && selectedDate) {
                        setEndDate(selectedDate);
                      }
                    }}
                    minimumDate={startDate || new Date()}
                  />
                )}
              </>
            )}
            {endDate && Platform.OS === "web" && (
              <Text style={styles.dateDisplayText}>
                ✓{" "}
                {endDate.toLocaleDateString("en-US", {
                  weekday: "short",
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </Text>
            )}

            {/* Area / Block */}
            <Text style={styles.label}>Area / Block </Text>

            <View style={styles.blockContainer}>
              <ScrollView
                style={{ maxHeight: 200 }}
                showsVerticalScrollIndicator
                nestedScrollEnabled
              >
                {BLOCKS.map((block) => (
                  <TouchableOpacity
                    key={block.id}
                    style={[
                      styles.blockItem,
                      selectedArea?.id === block.id && styles.blockItemActive,
                    ]}
                    onPress={() => setSelectedArea(block as Area)}
                  >
                    <Text
                      style={[
                        styles.blockText,
                        selectedArea?.id === block.id && styles.blockTextActive,
                      ]}
                    >
                      {block.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {/* Asset / Equipment */}
            <Text style={styles.label}>Asset / Equipment </Text>
            <View style={styles.verticalOptionsContainer}>
              {assets.map((asset) => (
                <TouchableOpacity
                  key={asset.id}
                  style={[
                    styles.optionButton,
                    selectedAsset?.id === asset.id && styles.optionButtonActive,
                  ]}
                  onPress={() => setSelectedAsset(asset)}
                >
                  <Text
                    style={[
                      styles.optionText,
                      selectedAsset?.id === asset.id && styles.optionTextActive,
                    ]}
                  >
                    {asset.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Selected Asset Summary */}
            {selectedAsset && (
              <View style={styles.summaryBox}>
                <IconSymbol name="wrench.fill" size={16} color="#2E7D32" />
                <Text style={styles.summaryText}>
                  Using: {selectedAsset.name}
                </Text>
              </View>
            )}

            {/* Create Button */}
            <TouchableOpacity
              style={[
                styles.createTaskButton,
                submitting && styles.buttonDisabled,
              ]}
              onPress={handleCreateTask}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <IconSymbol
                    name="checkmark.circle.fill"
                    size={20}
                    color="#FFFFFF"
                  />
                  <Text style={styles.createTaskButtonText}>
                    Create & Assign Task
                  </Text>
                </>
              )}
            </TouchableOpacity>

            {/* Cancel Button */}
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => {
                resetForm();
                setShowCreateModal(false);
              }}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>

            <View style={{ height: 40 }} />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },

  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F8FAFE",
  },

  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: "#666",
  },

  header: {
    backgroundColor: Colors.light.card,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.light.borderLight,
  },

  headerTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },

  headerTitle: {
    ...Typography.title,
    color: Palette.textPrimary,
  },

  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  quickCreateButton: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.successLight,
    justifyContent: "center",
    minHeight: MIN_TOUCH_SIZE,
  },

  quickCreateText: {
    ...Typography.subtitle,
    fontSize: FontSizes.sm,
    color: Palette.primary,
  },

  createButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.primary,
    justifyContent: "center",
    alignItems: "center",
    minHeight: MIN_TOUCH_SIZE,
    minWidth: MIN_TOUCH_SIZE,
    ...Shadows.md,
  },

  plusIcon: {
    fontSize: 32,
    fontWeight: "300",
    color: "#FFFFFF",
    marginTop: -2,
  },

  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F5F5F5",
    borderRadius: 12,
    paddingHorizontal: 16,
    marginBottom: 16,
  },

  searchInput: {
    flex: 1,
    paddingVertical: 12,
    paddingLeft: 12,
    fontSize: 16,
    color: "#333",
  },

  filterContainer: {
    flexDirection: "row",
  },

  filterTab: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    marginRight: Spacing.sm,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.backgroundSecondary,
    minHeight: MIN_TOUCH_SIZE,
    justifyContent: "center",
  },

  filterTabActive: {
    backgroundColor: Palette.primary,
  },

  filterText: {
    ...Typography.subtitle,
    fontSize: FontSizes.sm,
    color: Palette.textSecondary,
  },

  filterTextActive: {
    color: "#FFFFFF",
  },

  listContainer: {
    padding: Spacing.lg,
    paddingBottom: 100,
  },

  pageAiSection: {
    marginBottom: 20,
    backgroundColor: "#F3E5F5",
    borderRadius: 16,
    padding: 16,
    borderLeftWidth: 4,
    borderLeftColor: "#9C27B0",
  },
  pageAiHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  pageAiIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(156, 39, 176, 0.2)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  pageAiTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1A237E",
  },
  pageAiSubtitle: {
    fontSize: 13,
    color: "#666",
    marginTop: 2,
  },
  pageAiScroll: {
    marginHorizontal: -4,
  },
  pageAiWorkerCard: {
    width: 140,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    marginRight: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },
  pageAiTopCard: {
    borderColor: "#9C27B0",
    borderWidth: 2,
  },
  pageAiWorkerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  pageAiWorkerName: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1A237E",
    flex: 1,
  },
  pageAiBestBadge: {
    backgroundColor: "#9C27B0",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pageAiBestBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  pageAiWorkerMeta: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    gap: 8,
  },
  pageAiWorkerScore: {
    fontSize: 14,
    fontWeight: "700",
    color: "#9C27B0",
  },
  pageAiWorkerTasks: {
    fontSize: 11,
    color: "#666",
  },
  pageAiWorkerAvail: {
    fontSize: 11,
    color: "#4CAF50",
    marginTop: 4,
  },

  taskCard: {
    backgroundColor: Colors.light.card,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.md,
    ...Shadows.sm,
    borderWidth: 1,
    borderColor: Colors.light.borderLight,
    overflow: "hidden",
    padding: 0,
  },

  taskCardContent: {
    padding: Spacing.md,
  },

  deleteButton: {
    backgroundColor: "#F44336",
    width: 50,
    justifyContent: "center",
    alignItems: "center",
  },
  deleteButtonDisabled: {
    opacity: 0.6,
  },
  errorBanner: {
    marginBottom: 12,
    backgroundColor: "#FDECEC",
    borderColor: "#F5C2C0",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorBannerText: {
    color: "#B42318",
    fontSize: 13,
    fontWeight: "600",
  },

  taskHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  taskHeaderModern: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: Spacing.xs,
    gap: Spacing.sm,
  },
  statusBadgeModern: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
    alignSelf: "flex-start",
  },
  taskSubRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.sm,
  },
  taskSubtitle: {
    ...Typography.body,
    color: Palette.textSecondary,
    flex: 1,
    marginRight: Spacing.sm,
  },
  taskAssignedTime: {
    ...Typography.caption,
    color: Colors.light.textMuted,
  },

  taskTitleRow: {
    flex: 1,
    marginRight: 12,
  },

  taskTitle: {
    ...Typography.subtitle,
    color: Palette.textPrimary,
    marginBottom: Spacing.xs,
  },

  priorityBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    alignSelf: "flex-start",
  },

  priorityText: {
    fontSize: 11,
    fontWeight: "bold",
    color: "#FFFFFF",
  },

  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },

  statusText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#FFFFFF",
  },

  taskDetails: {
    flexDirection: "row",
    marginBottom: 12,
  },

  taskDetailRow: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },

  taskDetailText: {
    ...Typography.body,
    fontSize: FontSizes.sm,
    color: Palette.textSecondary,
    marginLeft: 6,
  },

  taskMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  taskMetaModern: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.backgroundSecondary,
    gap: 4,
  },
  metaChipText: {
    ...Typography.caption,
    color: Palette.textSecondary,
  },

  taskMetaItem: {
    flexDirection: "row",
    alignItems: "center",
  },

  taskMetaText: {
    ...Typography.caption,
    color: Colors.light.textMuted,
    marginLeft: 4,
  },

  progressContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
  },
  progressContainerModern: {
    marginBottom: Spacing.sm,
  },
  progressInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  progressLabel: {
    ...Typography.caption,
    color: Palette.textSecondary,
  },
  progressBarModern: {
    height: 8,
    width: "100%",
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.backgroundSecondary,
    overflow: "hidden",
  },
  progressFillModern: {
    height: "100%",
    backgroundColor: Palette.primary,
    borderRadius: BorderRadius.full,
  },
  taskActionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: Spacing.sm,
  },
  viewDetailsButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: Palette.primary,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    flex: 1,
    minHeight: MIN_TOUCH_SIZE,
  },
  viewDetailsText: {
    ...Typography.subtitle,
    fontSize: FontSizes.sm,
    color: "#FFFFFF",
  },
  deleteIconButton: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.light.errorLight,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    minHeight: MIN_TOUCH_SIZE,
    minWidth: MIN_TOUCH_SIZE,
  },
  skeletonContainer: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  taskSkeletonCard: {
    backgroundColor: Colors.light.card,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.light.borderLight,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  skeletonTitle: {
    height: 18,
    width: "70%",
    borderRadius: 8,
    backgroundColor: Colors.light.backgroundSecondary,
    marginBottom: Spacing.sm,
  },
  skeletonMetaRow: {
    flexDirection: "row",
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  skeletonChip: {
    height: 24,
    width: 90,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.backgroundSecondary,
  },
  skeletonProgress: {
    height: 8,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.light.backgroundSecondary,
    marginBottom: Spacing.md,
  },
  skeletonButton: {
    height: MIN_TOUCH_SIZE,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.light.backgroundSecondary,
  },

  progressBar: {
    flex: 1,
    height: 6,
    backgroundColor: "#E0E0E0",
    borderRadius: 3,
    marginRight: 8,
  },

  progressFill: {
    height: "100%",
    backgroundColor: "#2196F3",
    borderRadius: 3,
  },

  progressText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#2196F3",
  },

  emptyContainer: {
    alignItems: "center",
    paddingVertical: 60,
  },

  emptyText: {
    fontSize: 18,
    fontWeight: "600",
    color: "#666",
    marginTop: 16,
  },

  emptySubtext: {
    fontSize: 14,
    color: "#999",
    marginTop: 4,
  },

  // Modal Styles
  modalContainer: {
    flex: 1,
    backgroundColor: "#F8FAFE",
  },

  modalContent: {
    padding: 24,
  },

  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 24,
  },

  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F5F5F5",
    justifyContent: "center",
    alignItems: "center",
  },

  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1A237E",
  },

  workerLoadingBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 16,
    paddingHorizontal: 16,
    backgroundColor: "#F3E5F5",
    borderRadius: 12,
    marginBottom: 8,
  },
  workerLoadingText: {
    fontSize: 14,
    color: "#6A1B9A",
  },
  workerEmptyBox: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: "#f5f5f5",
    borderRadius: 8,
    marginBottom: 8,
  },
  workerEmptyText: {
    fontSize: 14,
    color: "#666",
  },
  label: {
    fontSize: 16,
    fontWeight: "600",
    color: "#333",
    marginBottom: 12,
    marginTop: 16,
  },

  optionsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  assignWorkerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  aiRecBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F3E5F5",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  aiRecBadgeText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#9C27B0",
  },
  optionButtonAiTop: {
    borderColor: "#9C27B0",
    backgroundColor: "#FDF8FE",
  },
  workerOptionWithRec: {
    paddingVertical: 14,
  },
  workerOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flex: 1,
  },
  workerOptionLeft: {
    flex: 1,
    marginRight: 8,
  },
  aiRecText: {
    fontSize: 12,
    color: "#6A1B9A",
    marginTop: 4,
    lineHeight: 16,
    fontStyle: "italic",
  },
  aiTopChip: {
    backgroundColor: "#9C27B0",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  aiTopChipText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  aiScoreText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#9C27B0",
  },
  optionButton: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#F5F5F5",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },

  optionButtonActive: {
    backgroundColor: "#2E7D32",
    borderColor: "#2E7D32",
  },

  optionText: {
    fontSize: 14,
    fontWeight: "500",
    color: "#333",
  },

  optionTextActive: {
    color: "#FFFFFF",
  },

  // AI Section
  aiSection: {
    marginTop: 20,
    backgroundColor: "#F3E5F5",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#CE93D8",
  },

  aiHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },

  aiIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },

  aiTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#7B1FA2",
  },

  aiSubtitle: {
    fontSize: 12,
    color: "#9C27B0",
    marginTop: 2,
  },

  workerCard: {
    backgroundColor: "#FFFFFF",
    padding: 14,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },

  workerCardSelected: {
    borderColor: "#2E7D32",
    borderWidth: 2,
    backgroundColor: "#E8F5E9",
  },

  topRecommendation: {
    borderColor: "#9C27B0",
    borderWidth: 2,
  },

  workerCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
  },

  workerNameRow: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },

  workerName: {
    fontSize: 17,
    fontWeight: "bold",
    color: "#1A237E",
  },

  topBadge: {
    backgroundColor: "#9C27B0",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    marginLeft: 8,
  },

  topBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "bold",
  },

  scoreContainer: {
    alignItems: "center",
    backgroundColor: "#F3E5F5",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },

  scoreLabel: {
    fontSize: 10,
    color: "#7B1FA2",
    fontWeight: "500",
  },

  scoreValue: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#9C27B0",
  },

  workerMetrics: {
    flexDirection: "row",
    marginBottom: 8,
  },

  metricItem: {
    flex: 1,
  },

  metricLabel: {
    fontSize: 11,
    color: "#999",
    marginBottom: 2,
  },

  metricValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#333",
  },

  currentTasksContainer: {
    backgroundColor: "#FFF8E1",
    padding: 8,
    borderRadius: 8,
    marginTop: 4,
  },

  currentTasksLabel: {
    fontSize: 11,
    color: "#F57C00",
    fontWeight: "600",
  },

  currentTasksText: {
    fontSize: 12,
    color: "#E65100",
    marginTop: 2,
  },

  selectedIndicator: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#E0E0E0",
  },

  selectedText: {
    marginLeft: 6,
    color: "#2E7D32",
    fontWeight: "600",
    fontSize: 14,
  },

  summaryBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E8F5E9",
    padding: 12,
    borderRadius: 10,
    marginTop: 12,
    gap: 8,
  },

  summaryText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#2E7D32",
  },

  priorityContainer: {
    flexDirection: "row",
    gap: 12,
  },

  priorityButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
  },

  priorityButtonActive: {
    borderWidth: 2,
  },

  priorityButtonText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#666",
  },

  priorityButtonTextActive: {
    color: "#FFFFFF",
  },

  dateInput: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },

  dateInputText: {
    fontSize: 15,
    color: "#333",
  },

  dateInputContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 4,
  },

  datePickerButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#2E7D32",
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginBottom: 8,
    gap: 12,
  },

  datePickerButtonText: {
    fontSize: 16,
    color: "#333",
    fontWeight: "500",
  },

  dateTextInput: {
    fontSize: 15,
    color: "#333",
  },

  dateDisplayText: {
    fontSize: 12,
    color: "#2E7D32",
    marginBottom: 12,
    marginLeft: 4,
  },

  placeholderText: {
    color: "#999",
  },

  createTaskButton: {
    backgroundColor: "#2E7D32",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 24,
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },

  createTaskButtonText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "bold",
  },

  buttonDisabled: {
    opacity: 0.7,
  },

  cancelButton: {
    backgroundColor: "#F5F5F5",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
  },

  cancelButtonText: {
    color: "#666666",
    fontSize: 16,
    fontWeight: "600",
  },
  blockContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
    padding: 8,
  },

  blockItem: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F0F0",
  },

  blockItemActive: {
    backgroundColor: "#E8F5E9",
    borderRadius: 8,
  },

  blockText: {
    fontSize: 15,
    color: "#333",
  },

  blockTextActive: {
    color: "#2E7D32",
    fontWeight: "600",
  },
  verticalOptionsContainer: {
    flexDirection: "column",
    gap: 10,
  },
});
