/**
 * Tasks screen: shows task list with real-time updates from Supervisor app.
 * Connects to backend via Socket.IO (WORKER_ID), appends new tasks to the list,
 * and renders with FlatList (title, description, assigned time).
 * Handles network errors and reconnection; works on web and mobile.
 */

import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { IconSymbol } from "@/components/ui/icon-symbol";
import {
  BorderRadius,
  Colors,
  FontSizes,
  FontWeights,
  Spacing,
} from "@/constants/theme";
import { tasks as mockTasks } from "@/data/mockData";
import { useAuth } from "@/contexts/AuthContext";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useRealtimeTasks } from "@/hooks/useRealtimeTasks";
import { ensureBackendHealthy, jobsAPI } from "@/services/api";
import { RealtimeTaskItem, Task } from "@/types";
import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { taskEvents } from "@/services/events";
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Platform,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

type FilterStatus = "all" | "pending" | "in_progress" | "completed";

/** Backend row shape for Farm-supervisor /api/tasks. */
interface JobRow {
  id: string | number;
  title: string;
  description?: string;
  task_type?: string;
  task_subtype?: string;
  status?: "Pending" | "In Progress" | "Completed" | "Cancelled";
  priority?: "Low" | "Medium" | "High";
  assigned_to_id?: number | string;
  assigned_to_name?: string;
  start_date?: string;
  end_date?: string;
  created_at?: string;
  updated_at?: string;
  progress?: number;
  area_id?: number | string;
  area_name?: string;
  asset_id?: number | string;
  asset_name?: string;
  [key: string]: unknown;
}

/** Map API job row to Task for the list. */
function jobToTask(j: JobRow): Task {
  const statusRaw = j.status || "Pending";
  const statusMap: Record<string, Task["status"]> = {
    Pending: "pending",
    "In Progress": "in_progress",
    Completed: "completed",
    Cancelled: "pending",
  };
  const status = statusMap[statusRaw] || "pending";

  const priorityRaw = j.priority || "Medium";
  const priorityMap: Record<string, Task["priority"]> = {
    Low: "low",
    Medium: "medium",
    High: "high",
  };
  const priority = priorityMap[priorityRaw] || "medium";

  return {
    id: String(j.id),
    title: j.title,
    description: j.description || "",
    status,
    priority,
    dueDate: j.end_date || j.start_date || new Date().toISOString(),
    createdAt: j.created_at || new Date().toISOString(),
    updatedAt: j.updated_at || new Date().toISOString(),
    progress: typeof j.progress === "number" ? j.progress : 0,
    estimatedHours: 0,
    photos: [], // actual photo count is derived from local submissions on the dashboard/detail screens
    assignedTo: {
      id: j.assigned_to_id ? String(j.assigned_to_id) : "",
      name: j.assigned_to_name || "—",
      role: "",
      phone: "",
      email: "",
      status: "online",
    },
    location: {
      id: j.area_id ? String(j.area_id) : "",
      name: j.area_name || "—",
      address: "",
      latitude: 0,
      longitude: 0,
    },
  };
}

/** Convert a real-time task to a minimal Task so we can render it in the same list. */
function realtimeToTask(r: RealtimeTaskItem): Task {
  return {
    id: String(r.id),
    title: r.title,
    description: r.description,
    status: "pending",
    priority: "medium",
    dueDate: r.assignedTime,
    createdAt: r.assignedTime,
    updatedAt: r.assignedTime,
    progress: 0,
    estimatedHours: 0,
    photos: [],
    assignedTo: {
      id: "",
      name: "",
      role: "",
      phone: "",
      email: "",
      status: "online",
    },
    location: { id: "", name: "—", address: "", latitude: 0, longitude: 0 },
  };
}

export default function TasksScreen() {
  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme];
  const { user, token } = useAuth();
  const workerId = user?.id ?? null;

  const {
    tasks: realtimeTasks,
    connectionStatus,
    error: connectionError,
    clearError,
  } = useRealtimeTasks(workerId, {
    showAlertOnError: false,
    authToken: token,
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterStatus>("all");
  const [apiTasks, setApiTasks] = useState<Task[]>([]);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const hasRealToken = !!token && token !== "demo_token";
  const [photoCounts, setPhotoCounts] = useState<Record<string, number>>({});
  const PHOTOS_STORAGE_KEY = "work_photos_submissions";

  const loadPhotoCounts = useCallback(async () => {
    try {
      const saved =
        Platform.OS === "web"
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
      console.log("Error loading photo counts:", error);
      setPhotoCounts({});
    }
  }, []);

  const dedupeById = useCallback((items: Task[]) => {
    const map = new Map<string, Task>();
    for (const task of items) {
      const key = String((task as { id?: string; _id?: string }).id ?? (task as { _id?: string })._id ?? "");
      if (!key) continue;
      map.set(key, { ...task, id: key });
    }
    return Array.from(map.values());
  }, []);

  const fetchJobs = useCallback(async (showSpinner = false) => {
    if (!user || !hasRealToken || !workerId) {
      setApiTasks([]);
      setJobsError(null);
      return;
    }
    if (showSpinner) setIsInitialLoading(true);
    setJobsError(null);
    try {
      const healthy = await ensureBackendHealthy();
      if (!healthy) {
        setApiTasks([]);
        setJobsError("Backend is unreachable. Check API_BASE_URL and that server is running.");
        return;
      }
      let rows: JobRow[] | null = null;
      try {
        rows = await jobsAPI.getAll({ workerId });
      } catch {
        rows = await jobsAPI.getAll({ workerId });
      }
      const mapped = Array.isArray(rows) ? rows.map(jobToTask) : [];
      setApiTasks(dedupeById(mapped));
    } catch (err: any) {
      setApiTasks([]);
      const msg = err?.message || "";
      setJobsError(
        /401|403|token|unauthorized/i.test(msg)
          ? "Please log in with your worker account to see assigned tasks."
          : msg || "Could not load tasks. Pull down to refresh.",
      );
    } finally {
      setRefreshing(false);
      if (showSpinner) setIsInitialLoading(false);
    }
  }, [user?.id, hasRealToken, workerId, dedupeById]);

  useEffect(() => {
    fetchJobs(true);
  }, [fetchJobs]);

  // Listen for task updates emitted from TaskDetail so we can merge immediately
  useEffect(() => {
    const handler = (updated: Task) => {
      try {
        // eslint-disable-next-line no-console
        console.debug(
          "[Tasks] received taskUpdated",
          updated.id,
          updated.status,
          updated.progress,
        );
      } catch (e) {}
      setApiTasks((prev) => {
        const exists = prev.some((t) => t.id === updated.id);
        if (exists) {
          return prev.map((t) =>
            t.id === updated.id ? { ...t, ...updated } : t,
          );
        }
        // If it's new, prepend so it appears in the list
        return [updated, ...prev];
      });
    };
    taskEvents.on("taskUpdated", handler);
    return () => taskEvents.off("taskUpdated", handler);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (hasRealToken) fetchJobs();
      void loadPhotoCounts();
      // Periodic refresh so Razak sees new assignments within 30s without leaving the tab
      const interval = hasRealToken
        ? setInterval(() => {
            fetchJobs();
          }, 30000)
        : null;
      return () => {
        if (interval) clearInterval(interval);
      };
    }, [hasRealToken, fetchJobs, loadPhotoCounts]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchJobs();
  }, [fetchJobs]);

  const filters: { label: string; value: FilterStatus }[] = [
    { label: "Pending", value: "pending" },
    { label: "In Progress", value: "in_progress" },
    { label: "Completed", value: "completed" },
  ];

  // Merge: API jobs + real-time; when worker is logged in to real backend, never show mock (so assigned work is clear).
  const allTasks = useMemo(() => {
    const fromApi = dedupeById(apiTasks);
    const fromRealtime = realtimeTasks
      .map(realtimeToTask)
      .filter((t) => !fromApi.some((i) => String(i.id) === String(t.id)));
    const combined = dedupeById([...fromApi, ...fromRealtime]);
    if (combined.length > 0) return combined;
    if (hasRealToken) return [];
    return [
      ...mockTasks,
      ...fromRealtime.filter((t) => !mockTasks.some((i) => i.id === t.id)),
    ];
  }, [apiTasks, realtimeTasks, hasRealToken, dedupeById]);

  const filteredTasks = useMemo(
    () =>
      allTasks.filter((task) => {
        const matchesSearch =
          task.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          task.location.name.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesFilter =
          activeFilter === "all" || task.status === activeFilter;
        return matchesSearch && matchesFilter;
      }),
    [allTasks, searchQuery, activeFilter],
  );

  const getStatusColor = (status: Task["status"]) => {
    switch (status) {
      case "completed":
        return "success";
      case "in_progress":
        return "primary";
      case "verified":
        return "info";
      default:
        return "default";
    }
  };

  const getPriorityColor = (priority: Task["priority"]) => {
    switch (priority) {
      case "urgent":
        return "error";
      case "high":
        return "warning";
      case "medium":
        return "info";
      default:
        return "default";
    }
  };

  const formatDueDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffHours = Math.round(
      (date.getTime() - now.getTime()) / (1000 * 60 * 60),
    );
    if (diffHours < 0) return "Overdue";
    if (diffHours < 24) return `${diffHours}h left`;
    const diffDays = Math.round(diffHours / 24);
    return `${diffDays}d left`;
  };

  const formatAssignedTime = (dateString: string) => {
    const d = new Date(dateString);
    return d.toLocaleString(undefined, {
      dateStyle: "short",
      timeStyle: "short",
    });
  };

  const stats = useMemo(() => {
    const total = allTasks.length;
    const completed = allTasks.filter((t) => t.status === "completed").length;
    const inProgress = allTasks.filter(
      (t) => t.status === "in_progress",
    ).length;
    const pending = allTasks.filter((t) => t.status === "pending").length;
    return { total, completed, inProgress, pending };
  }, [allTasks]);

  const renderTaskItem = useCallback(
    ({ item: task }: { item: Task }) => (
      <Card
        variant="elevated"
        style={styles.taskCard}
        onPress={() =>
          router.push({ pathname: "/task-detail", params: { id: task.id } })
        }
      >
      <View style={styles.taskHeader}>
        <View style={styles.badges}>
          <Badge
            label={task.priority}
            variant={
              getPriorityColor(task.priority) as
                | "default"
                | "error"
                | "warning"
                | "info"
            }
            size="sm"
          />
          <Badge
            label={task.status.replace("_", " ")}
            variant={
              getStatusColor(task.status) as
                | "default"
                | "success"
                | "primary"
                | "info"
            }
            size="sm"
          />
        </View>
        <Text
          style={[
            styles.dueDate,
            {
              color:
                formatDueDate(task.dueDate) === "Overdue"
                  ? colors.error
                  : colors.textSecondary,
            },
          ]}
        >
          {formatDueDate(task.dueDate)}
        </Text>
      </View>

      <Text style={[styles.taskTitle, { color: colors.text }]}>
        {task.title}
      </Text>
      <Text
        style={[styles.taskDescription, { color: colors.textSecondary }]}
        numberOfLines={2}
      >
        {task.description}
      </Text>

      <View style={styles.taskMeta}>
        <View style={styles.metaItem}>
          <IconSymbol name="location.fill" size={16} color={colors.textMuted} />
          <Text style={[styles.metaText, { color: colors.textSecondary }]}>
            {task.location.name}
          </Text>
        </View>
        <View style={styles.metaItem}>
          <IconSymbol name="clock.fill" size={16} color={colors.textMuted} />
          <Text style={[styles.metaText, { color: colors.textSecondary }]}>
            Assigned: {formatAssignedTime(task.createdAt)}
          </Text>
        </View>
        <View style={styles.metaItem}>
          <IconSymbol name="camera.fill" size={16} color={colors.textMuted} />
          <Text style={[styles.metaText, { color: colors.textSecondary }]}>
            {photoCounts[task.id] ?? 0}
          </Text>
        </View>
      </View>

      {task.status !== "pending" && (
        <View style={styles.progressSection}>
          <View style={styles.progressHeader}>
            <Text style={[styles.progressLabel, { color: colors.textMuted }]}>
              Progress
            </Text>
            <Text style={[styles.progressValue, { color: colors.text }]}>
              {task.progress}%
            </Text>
          </View>
          <ProgressBar
            progress={task.progress}
            height={6}
            variant={task.progress === 100 ? "success" : "primary"}
          />
        </View>
      )}

      <View style={styles.taskFooter}>
        <TouchableOpacity
          style={[
            styles.actionButton,
            { backgroundColor: colors.backgroundSecondary },
          ]}
          onPress={() =>
            router.push({ pathname: "/task-detail", params: { id: task.id } })
          }
        >
          <IconSymbol name="arrow.right" size={18} color={colors.primary} />
          <Text style={[styles.actionButtonText, { color: colors.primary }]}>
            View Details
          </Text>
        </TouchableOpacity>
      </View>
      </Card>
    ),
    [colors, photoCounts],
  );

  return (
    <View style={[styles.container, { paddingTop: 10 }]}>
      {/* Connection status and error banner */}
      {connectionStatus !== "disconnected" && (
        <View
          style={[
            styles.connectionBar,
            {
              backgroundColor:
                connectionStatus === "connected"
                  ? colors.successLight
                  : connectionStatus === "error"
                    ? colors.errorLight
                    : colors.infoLight,
            },
          ]}
        >
          <Text
            style={[
              styles.connectionText,
              {
                color:
                  connectionStatus === "connected"
                    ? colors.success
                    : connectionStatus === "error"
                      ? colors.error
                      : colors.info,
              },
            ]}
          >
            {connectionStatus === "connecting" && "Connecting…"}
            {connectionStatus === "connected" &&
              "Live: new tasks will appear here"}
            {connectionStatus === "error" &&
              (connectionError || "Connection issue")}
          </Text>
          {connectionError && (
            <TouchableOpacity onPress={clearError} hitSlop={8}>
              <Text style={[styles.dismissText, { color: colors.textMuted }]}>
                Dismiss
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Jobs load error – e.g. not logged in to backend, or network */}
      {jobsError && (
        <View
          style={[styles.connectionBar, { backgroundColor: colors.errorLight }]}
        >
          <Text
            style={[styles.connectionText, { color: colors.error, flex: 1 }]}
            numberOfLines={2}
          >
            {jobsError}
          </Text>
          <TouchableOpacity onPress={onRefresh}>
            <Text style={[styles.dismissText, { color: colors.primary }]}>
              Retry
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Header */}
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>My Tasks</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {stats.inProgress} in progress, {stats.pending} pending
        </Text>
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <View
          style={[
            styles.searchBar,
            { backgroundColor: colors.backgroundSecondary },
          ]}
        >
          <IconSymbol
            name="magnifyingglass"
            size={20}
            color={colors.textMuted}
          />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search tasks or locations..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery("")}>
              <IconSymbol name="xmark" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterWrapper}>
        <FlatList
          data={filters}
          horizontal
          keyExtractor={(item) => item.value}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterContent}
          renderItem={({ item: filter }) => (
            <TouchableOpacity
              style={[
                styles.filterTab,
                {
                  backgroundColor:
                    activeFilter === filter.value
                      ? colors.primary
                      : colors.backgroundSecondary,
                },
              ]}
              onPress={() => setActiveFilter(filter.value)}
            >
              <Text
                style={[
                  styles.filterText,
                  {
                    color:
                      activeFilter === filter.value
                        ? "#ec77b7ff"
                        : colors.textSecondary,
                  },
                ]}
              >
                {filter.label}
              </Text>
              {filter.value !== "all" && (
                <View
                  style={[
                    styles.filterCount,
                    {
                      backgroundColor:
                        activeFilter === filter.value
                          ? "rgba(255,255,255,0.2)"
                          : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterCountText,
                      {
                        color:
                          activeFilter === filter.value
                            ? "#f90d0dff"
                            : colors.textMuted,
                      },
                    ]}
                  >
                    {filter.value === "pending"
                      ? stats.pending
                      : filter.value === "in_progress"
                        ? stats.inProgress
                        : stats.completed}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          )}
        />
      </View>

      {/* Task List - scrollable FlatList with title, description, assigned time */}
      <FlatList
        data={filteredTasks}
        keyExtractor={(item) => item.id}
        renderItem={renderTaskItem}
        initialNumToRender={8}
        maxToRenderPerBatch={10}
        updateCellsBatchingPeriod={40}
        windowSize={7}
        removeClippedSubviews={Platform.OS === "android"}
        contentContainerStyle={[
          styles.taskListContent,
          filteredTasks.length === 0 && styles.taskListEmpty,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <IconSymbol name="checklist" size={64} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {isInitialLoading
                ? "Loading your assigned tasks..."
                : jobsError
                ? "Tasks could not be loaded"
                : hasRealToken && !searchQuery && activeFilter === "all"
                  ? "No tasks assigned to you yet"
                  : "No tasks found"}
            </Text>
            <Text
              style={[styles.emptySubtitle, { color: colors.textSecondary }]}
            >
              {isInitialLoading
                ? "Please wait while we connect to the backend."
                : jobsError
                ? "Tap Retry above or pull down to refresh"
                : searchQuery
                  ? "Try a different search term"
                  : hasRealToken
                    ? "When a supervisor assigns you work, it will appear here."
                    : "No tasks match this filter"}
            </Text>
          </View>
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  connectionBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  connectionText: {
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.medium,
  },
  dismissText: {
    fontSize: FontSizes.sm,
  },
  header: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  title: {
    fontSize: FontSizes.xxxl,
    fontWeight: FontWeights.bold,
  },
  subtitle: {
    fontSize: FontSizes.md,
    marginTop: Spacing.xs,
  },
  searchContainer: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    borderRadius: BorderRadius.md,
    gap: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: FontSizes.md,
    padding: 0,
  },
  filterWrapper: {
    maxHeight: 50,
  },
  filterContent: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  filterTab: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.full,
    gap: Spacing.xs,
  },
  filterText: {
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.medium,
  },
  filterCount: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  filterCountText: {
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.semibold,
  },
  taskListContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xxl * 2,
  },
  taskListEmpty: {
    flexGrow: 1,
  },
  taskCard: {
    marginBottom: Spacing.md,
  },
  taskHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.sm,
  },
  badges: {
    flexDirection: "row",
    gap: Spacing.xs,
  },
  dueDate: {
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.medium,
  },
  taskTitle: {
    fontSize: FontSizes.lg,
    fontWeight: FontWeights.semibold,
    marginBottom: Spacing.xs,
  },
  taskDescription: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
    marginBottom: Spacing.md,
  },
  taskMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  metaText: {
    fontSize: FontSizes.sm,
  },
  progressSection: {
    marginBottom: Spacing.md,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: Spacing.xs,
  },
  progressLabel: {
    fontSize: FontSizes.sm,
  },
  progressValue: {
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.semibold,
  },
  taskFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
    gap: Spacing.xs,
  },
  actionButtonText: {
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.semibold,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.xxl * 2,
  },
  emptyTitle: {
    fontSize: FontSizes.xl,
    fontWeight: FontWeights.semibold,
    marginTop: Spacing.md,
  },
  emptySubtitle: {
    fontSize: FontSizes.md,
    marginTop: Spacing.xs,
  },
});
