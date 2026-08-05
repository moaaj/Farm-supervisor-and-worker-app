/**
 * Tasks screen: layout + list UI. Data from useWorkerTasksScreen (store + realtime).
 */

import { WorkerTaskListItem } from "@/features/worker/components/tasks/WorkerTaskListItem";
import { IconSymbol } from "@/features/worker/components/ui/icon-symbol";
import {
  BorderRadius,
  Colors,
  FontSizes,
  FontWeights,
  Spacing,
} from "@/features/worker/constants/theme";
import { useColorScheme } from "@/features/worker/hooks/use-color-scheme";
import { usePhotoSubmissionCounts } from "@/features/worker/hooks/usePhotoSubmissionCounts";
import { useWorkerTasksScreen } from "@/features/worker/hooks/useWorkerTasksScreen";
import { Task } from "@/features/worker/types";
import {
  computeTaskStats,
  filterWorkerTasks,
  TASK_STATUS_FILTERS,
} from "@/features/worker/utils/taskListFilters";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useMemo } from "react";
import {
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

export default function TasksScreen() {
  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme];

  const {
    hasRealToken,
    allTasks,
    searchQuery,
    setSearchQuery,
    activeFilter,
    setActiveFilter,
    isInitialLoading,
    refreshing,
    jobsError,
    onRefresh,
    connectionStatus,
    connectionError,
    clearError,
  } = useWorkerTasksScreen();

  const { photoCounts, loadPhotoCounts } = usePhotoSubmissionCounts();

  useFocusEffect(
    useCallback(() => {
      void loadPhotoCounts();
    }, [loadPhotoCounts]),
  );

  const filteredTasks = useMemo(
    () => filterWorkerTasks(allTasks, searchQuery, activeFilter),
    [allTasks, searchQuery, activeFilter],
  );

  const stats = useMemo(() => computeTaskStats(allTasks), [allTasks]);

  const renderTaskItem = useCallback(
    ({ item: task }: { item: Task }) => (
      <WorkerTaskListItem
        task={task}
        photoCount={photoCounts[task.id] ?? 0}
        colors={colors}
      />
    ),
    [colors, photoCounts],
  );

  return (
    <View style={[styles.container, { paddingTop: 10 }]}>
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

      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>My Tasks</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {stats.inProgress} in progress, {stats.pending} pending
        </Text>
      </View>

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

      <View style={styles.filterWrapper}>
        <FlatList
          data={TASK_STATUS_FILTERS}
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
