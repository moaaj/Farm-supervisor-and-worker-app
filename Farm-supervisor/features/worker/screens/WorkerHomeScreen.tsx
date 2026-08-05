import { Avatar } from "@/features/worker/components/ui/Avatar";
import { Card } from "@/features/worker/components/ui/Card";
import { CanopyNetLoginCard } from "@/features/worker/components/canopynet/CanopyNetLoginCard";
import { CANOPYNET_ICON } from "@/features/worker/constants/canopynetBranding";
import { StatusBar } from "expo-status-bar";
import { IconSymbol } from "@/features/worker/components/ui/icon-symbol";
import { ProgressBar } from "@/features/worker/components/ui/ProgressBar";
import {
  BorderRadius,
  Colors,
  FontSizes,
  FontWeights,
  Spacing,
} from "@/features/worker/constants/theme";
import { useAuth } from "@/features/worker/contexts/AuthContext";
import { useCanopyNetAuth } from "@/features/worker/hooks/useCanopyNetAuth";
import { useRealtimeTasks } from "@/features/worker/hooks/useRealtimeTasks";
import {
  canopyClockIn,
  canopyClockOut,
  useCanopyNetDashboard,
} from "@/features/worker/hooks/useCanopyNetData";
import {
  currentWorker,
  notifications,
  tasks as mockTasks,
} from "@/features/worker/data/mockData";
import { taskEvents } from "@/features/worker/services/events";
import { selectTasks, useTaskStore } from "@/features/worker/stores/taskStore";
import { useShallow } from "zustand/react/shallow";
import { useColorScheme } from "@/features/worker/hooks/use-color-scheme";
import { Task } from "@/features/worker/types";
import { useFocusEffect, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import React, { useCallback, useState, useEffect, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  Alert,
  Image,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

// Interface for weekly progress
interface WeeklyProgressData {
  completed: number;
  total: number;
  percentage: number;
}

// Interface for today's stats
interface TodayStatsData {
  tasksCompleted: number;
  hoursWorked: number;
}

export default function DashboardScreen() {
  const router = useRouter();
  const colorScheme = useColorScheme() ?? "light";
  const colors = Colors[colorScheme];
  const [refreshing, setRefreshing] = useState(false);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [notificationsModalVisible, setNotificationsModalVisible] =
    useState(false);
  const [activeTasks, setActiveTasks] = useState<Task[]>([]);
  const [weeklyProgress, setWeeklyProgress] = useState<WeeklyProgressData>({
    completed: 0,
    total: 0,
    percentage: 0,
  });
  const [todayStats, setTodayStats] = useState<TodayStatsData>({
    tasksCompleted: 0,
    hoursWorked: 0,
  });

  // Get user from auth context
  const { user, token, logout, updateAvatar } = useAuth();
  const workerId = user?.id ?? null;
  const hasRealToken = !!token && token !== "demo_token";
  const storeTasks = useTaskStore(useShallow(selectTasks));
  const fetchTasksSafe = useTaskStore((s) => s.fetchTasksSafe);
  const [liveNotifications, setLiveNotifications] = useState(notifications);
  const seenEventKeys = useRef<Set<string>>(new Set());
  const { lastEvent } = useRealtimeTasks(workerId, {
    showAlertOnError: false,
    authToken: token,
  });

  const {
    weather: canopyWeather,
    sections: canopySections,
    loading: canopyLoading,
    refresh: refreshCanopy,
  } = useCanopyNetDashboard();
  const canopyAuth = useCanopyNetAuth();
  const [attendanceBusy, setAttendanceBusy] = useState(false);

  // Calculate weekly progress and today's stats from backend tasks
  const calculateProgressAndStats = useCallback(async () => {
    try {
      if (!workerId) {
        setWeeklyProgress({ completed: 0, total: 0, percentage: 0 });
        setTodayStats({ tasksCompleted: 0, hoursWorked: 0 });
        return;
      }
      let allTasks: Task[] = hasRealToken
        ? storeTasks.length > 0
          ? storeTasks
          : await fetchTasksSafe({ workerId, hasRealToken, force: false })
        : mockTasks;

      // Overlay any locally saved progress/status from TaskDetail (demo/offline updates)
      try {
        const tasksWithLocal = await Promise.all(
          allTasks.map(async (t) => {
            try {
              const key = `task_progress_${t.id}`;
              const saved =
                Platform.OS === "web"
                  ? localStorage.getItem(key)
                  : await AsyncStorage.getItem(key);
              if (saved) {
                const parsed = JSON.parse(saved);
                return {
                  ...t,
                  progress:
                    typeof parsed.progress === "number"
                      ? parsed.progress
                      : t.progress,
                  status: parsed.status || t.status,
                  updatedAt: parsed.updatedAt || t.updatedAt,
                } as Task;
              }
            } catch (e) {
              // ignore local read errors
            }
            return t;
          }),
        );
        allTasks = tasksWithLocal;
      } catch (e) {
        // ignore overlay failures
      }

      let completedTasks = 0;
      let totalProgress = 0;
      let todayCompletedTasks = 0;
      let todayHoursWorked = 0;

      // Get today's date for comparison
      const today = new Date();
      const todayStr = today.toISOString().split("T")[0];

      // Walk through tasks assigned to this worker
      for (const task of allTasks) {
        const status: Task["status"] = task.status || "pending";
        const progress: number =
          typeof task.progress === "number"
            ? task.progress
            : status === "completed"
              ? 100
              : 0;

        const updatedAtRaw: string = task.updatedAt || task.dueDate || "";
        const updatedDate =
          updatedAtRaw && !Number.isNaN(new Date(updatedAtRaw).getTime())
            ? new Date(updatedAtRaw).toISOString().split("T")[0]
            : null;

        const completedToday =
          status === "completed" && updatedDate === todayStr;

        // Count completed tasks
        if (status === "completed") {
          completedTasks++;
        }

        // Count today's completed tasks
        if (completedToday) {
          todayCompletedTasks++;
        }

        // Simple approximation: 2 hours for each task completed today
        if (completedToday) {
          todayHoursWorked += 2;
        }

        totalProgress += progress;
      }

      // Calculate overall percentage (average progress across all tasks)
      const overallPercentage =
        allTasks.length > 0 ? Math.round(totalProgress / allTasks.length) : 0;

      setWeeklyProgress({
        completed: completedTasks,
        total: allTasks.length,
        percentage: overallPercentage,
      });

      // Set today's stats - round hours to 1 decimal place
      setTodayStats({
        tasksCompleted:
          todayCompletedTasks > 0 ? todayCompletedTasks : completedTasks, // Show completed tasks count
        hoursWorked: Math.round(todayHoursWorked * 10) / 10,
      });

      // Derive current active jobs list (pending / in_progress)
      const current = allTasks.filter(
        (t) => t.status === "pending" || t.status === "in_progress",
      );
      setActiveTasks(current);
    } catch (error) {
      console.error("Error calculating progress:", error);
      // Fallback: reset to zeros if anything goes wrong
      setWeeklyProgress({
        completed: 0,
        total: 0,
        percentage: 0,
      });

      setTodayStats({
        tasksCompleted: 0,
        hoursWorked: 0,
      });
    }
  }, [workerId, hasRealToken, storeTasks, fetchTasksSafe]);

  // Recalculate progress when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      calculateProgressAndStats();
    }, [calculateProgressAndStats]),
  );

  // Recalculate when another screen updates a task
  useEffect(() => {
    const handler = (updated: Task) => {
      try {
        // eslint-disable-next-line no-console
        console.debug(
          "[Dashboard] received taskUpdated",
          updated.id,
          updated.status,
          updated.progress,
        );
      } catch (e) {}
      // Merge updated task into current activeTasks for immediate feedback
      setActiveTasks((prev) => {
        const exists = prev.some((t) => t.id === updated.id);
        if (exists)
          return prev.map((t) =>
            t.id === updated.id ? { ...t, ...updated } : t,
          );
        return [updated, ...prev];
      });

      // Recalculate weekly progress and today's stats from merged tasks
      setWeeklyProgress((prev) => {
        try {
          const all = ((): Task[] => {
            // combine currently known tasks (activeTasks) with the updated one
            return [updated];
          })();
          // best-effort: use updated as single-item update to adjust counts
          const completed = updated.status === "completed" ? 1 : 0;
          const total = Math.max(prev.total, 1);
          const percentage = Math.round(
            (prev.percentage * prev.total + (updated.progress ?? 0)) / total,
          );
          return {
            completed: Math.max(prev.completed, completed),
            total,
            percentage,
          };
        } catch (e) {
          return prev;
        }
      });
    };
    taskEvents.on("taskUpdated", handler);
    return () => taskEvents.off("taskUpdated", handler);
  }, [calculateProgressAndStats]);

  useEffect(() => {
    if (!lastEvent) return;
    const key = `${lastEvent.type}:${lastEvent.task.id}:${lastEvent.task.assignedTime}`;
    if (seenEventKeys.current.has(key)) return;
    seenEventKeys.current.add(key);

    const isUpdate = lastEvent.type === "taskUpdated";
    const item = {
      id: `notif-${Date.now()}-${lastEvent.task.id}`,
      type: isUpdate ? "reminder" : "task_assigned",
      title: lastEvent.task.title || "Task",
      message: isUpdate
        ? "Updated by supervisor"
        : "New task assigned to you",
      timestamp: new Date().toISOString(),
      read: false,
      taskId: String(lastEvent.task.id),
    } as const;

    setLiveNotifications((prev) => [item, ...prev].slice(0, 50));
  }, [lastEvent]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    Promise.all([calculateProgressAndStats(), refreshCanopy()]).finally(() => {
      setTimeout(() => setRefreshing(false), 500);
    });
  }, [calculateProgressAndStats, refreshCanopy]);

  const handleCanopyClockIn = async () => {
    if (!workerId) return;
    setAttendanceBusy(true);
    try {
      await canopyClockIn(workerId);
      await refreshCanopy();
      Alert.alert('Clocked in', 'CanopyNet attendance recorded.');
    } catch (err) {
      Alert.alert('Attendance', err instanceof Error ? err.message : 'Clock-in failed');
    } finally {
      setAttendanceBusy(false);
    }
  };

  const handleCanopyClockOut = async () => {
    if (!workerId) return;
    setAttendanceBusy(true);
    try {
      await canopyClockOut(workerId);
      await refreshCanopy();
      Alert.alert('Clocked out', 'CanopyNet attendance recorded.');
    } catch (err) {
      Alert.alert('Attendance', err instanceof Error ? err.message : 'Clock-out failed');
    } finally {
      setAttendanceBusy(false);
    }
  };

  // --- Logout Logic ---
  const handleLogout = () => {
    if (Platform.OS === "web") {
      if (confirm("Are you sure you want to logout?")) {
        logout();
        router.replace("/login");
      }
    } else {
      Alert.alert("Confirm Logout", "Are you sure you want to log out?", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Logout",
          style: "destructive",
          onPress: async () => {
            await logout();
            router.replace("/login");
          },
        },
      ]);
    }
  };

  // --- Change Profile Picture ---
  const handleChangeProfilePicture = async () => {
    // Request permission
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== "granted") {
      Alert.alert(
        "Permission Required",
        "Please allow access to your photo library to change your profile picture.",
      );
      return;
    }

    // Launch image picker
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      const imageUri = result.assets[0].uri;

      // Update avatar using the dedicated function
      await updateAvatar(imageUri);
      setProfileModalVisible(false);

      if (Platform.OS !== "web") {
        Alert.alert("Success", "Profile picture updated!");
      }
    }
  };

  // --- Take Photo for Profile ---
  const handleTakePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();

    if (status !== "granted") {
      Alert.alert(
        "Permission Required",
        "Please allow access to your camera to take a profile picture.",
      );
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      const imageUri = result.assets[0].uri;

      // Update avatar using the dedicated function
      await updateAvatar(imageUri);
      setProfileModalVisible(false);

      if (Platform.OS !== "web") {
        Alert.alert("Success", "Profile picture updated!");
      }
    }
  };

  const unreadNotifications = liveNotifications.filter((n) => !n.read).length;

  const openNotifications = () => {
    setLiveNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setNotificationsModalVisible(true);
  };

  const closeNotifications = () => {
    setNotificationsModalVisible(false);
  };

  const formatNotificationTime = (timestamp: string) => {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(undefined, {
      dateStyle: "short",
      timeStyle: "short",
    });
  };

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  };

  // Helper to get first name only if needed, or use full name
  const displayName = user?.name ? user.name.split(" ")[0] : "Worker";

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={[styles.greeting, { color: colors.textSecondary }]}>
              {getGreeting()},
            </Text>
            {/* 3. Display the dynamic name here */}
            <Text style={[styles.userName, { color: colors.text }]}>
              {displayName} 👋
            </Text>
          </View>

          <View style={styles.headerRight}>
            {/* Notifications */}
            <TouchableOpacity
              onPress={openNotifications}
              style={[
                styles.iconBtn,
                { backgroundColor: colors.backgroundSecondary },
              ]}
            >
              <IconSymbol name="bell.fill" size={20} color={colors.icon} />
              {unreadNotifications > 0 && (
                <View
                  style={[
                    styles.notificationBadge,
                    { backgroundColor: colors.error },
                  ]}
                >
                  <Text style={styles.notificationCount}>
                    {unreadNotifications}
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            {/* Logout Button */}
            <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
              <IconSymbol
                name="rectangle.portrait.and.arrow.right"
                size={16}
                color="#FFF"
              />
              <Text style={styles.logoutText}>Logout</Text>
            </TouchableOpacity>

            {/* User Avatar - Tappable to change */}
            <TouchableOpacity
              onPress={() => setProfileModalVisible(true)}
              style={styles.avatarContainer}
            >
              {user?.avatar_url ? (
                <Image
                  source={{ uri: user.avatar_url }}
                  style={styles.avatarImage}
                />
              ) : (
                <Avatar
                  source={currentWorker.avatar}
                  name={user?.name || currentWorker.name}
                  size={44}
                  status={currentWorker.status}
                />
              )}
              <View style={styles.editBadge}>
                <IconSymbol name="pencil" size={10} color="#FFF" />
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* Profile Picture Modal */}
        <Modal
          animationType="slide"
          transparent={true}
          visible={profileModalVisible}
          onRequestClose={() => setProfileModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.modalContent,
                { backgroundColor: colors.backgroundSecondary },
              ]}
            >
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Change Profile Picture
              </Text>

              {/* Current Avatar Preview */}
              <View style={styles.avatarPreview}>
                {user?.avatar_url ? (
                  <Image
                    source={{ uri: user.avatar_url }}
                    style={styles.previewImage}
                  />
                ) : (
                  <View
                    style={[
                      styles.previewPlaceholder,
                      { backgroundColor: colors.primary },
                    ]}
                  >
                    <Text style={styles.previewInitial}>
                      {user?.name?.charAt(0)?.toUpperCase() || "U"}
                    </Text>
                  </View>
                )}
              </View>

              {/* Options */}
              <TouchableOpacity
                style={[
                  styles.modalOption,
                  { backgroundColor: colors.primary },
                ]}
                onPress={handleChangeProfilePicture}
              >
                <IconSymbol name="photo.fill" size={20} color="#FFF" />
                <Text style={styles.modalOptionText}>Choose from Gallery</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalOption, { backgroundColor: "#00C853" }]}
                onPress={handleTakePhoto}
              >
                <IconSymbol name="camera.fill" size={20} color="#FFF" />
                <Text style={styles.modalOptionText}>Take a Photo</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.modalCancel,
                  { borderColor: colors.textSecondary },
                ]}
                onPress={() => setProfileModalVisible(false)}
              >
                <Text
                  style={[
                    styles.modalCancelText,
                    { color: colors.textSecondary },
                  ]}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Notifications Modal */}
        <Modal
          animationType="slide"
          transparent={true}
          visible={notificationsModalVisible}
          onRequestClose={closeNotifications}
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.modalContent,
                { backgroundColor: colors.backgroundSecondary },
              ]}
            >
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Task Notifications
              </Text>

              <ScrollView
                style={styles.notificationsList}
                contentContainerStyle={styles.notificationsListContent}
                showsVerticalScrollIndicator={false}
              >
                {liveNotifications.length === 0 ? (
                  <Text
                    style={[
                      styles.emptyNotificationText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    No task updates yet.
                  </Text>
                ) : (
                  liveNotifications.map((n) => (
                    <View
                      key={n.id}
                      style={[
                        styles.notificationItem,
                        { borderColor: colors.border },
                      ]}
                    >
                      <Text
                        style={[styles.notificationTaskName, { color: colors.text }]}
                      >
                        {n.title}
                      </Text>
                      <Text
                        style={[
                          styles.notificationMessage,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {n.message}
                      </Text>
                      <Text
                        style={[
                          styles.notificationTimestamp,
                          { color: colors.textMuted },
                        ]}
                      >
                        {formatNotificationTime(n.timestamp)}
                      </Text>
                    </View>
                  ))
                )}
              </ScrollView>

              <TouchableOpacity
                style={[styles.modalCancel, { borderColor: colors.textSecondary }]}
                onPress={closeNotifications}
              >
                <Text
                  style={[
                    styles.modalCancelText,
                    { color: colors.textSecondary },
                  ]}
                >
                  Close
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Weekly Progress Card */}
        <Card variant="elevated" style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <View>
              <Text style={[styles.progressTitle, { color: colors.text }]}>
                Weekly Progress
              </Text>
              <Text
                style={[
                  styles.progressSubtitle,
                  { color: colors.textSecondary },
                ]}
              >
                {weeklyProgress.completed} of {weeklyProgress.total} tasks done
              </Text>
            </View>
            <View
              style={[styles.progressCircle, { borderColor: colors.primary }]}
            >
              <Text style={[styles.progressPercent, { color: colors.primary }]}>
                {weeklyProgress.percentage}%
              </Text>
            </View>
          </View>
          <ProgressBar
            progress={weeklyProgress.percentage}
            height={10}
            variant="primary"
          />
        </Card>

        {/* Stats Overview */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Today&apos;s Overview
        </Text>
        <View style={styles.statsGrid}>
          <Card variant="outlined" style={styles.statCard}>
            <View
              style={[
                styles.statIcon,
                { backgroundColor: colors.successLight },
              ]}
            >
              <IconSymbol
                name="checkmark.circle.fill"
                size={24}
                color={colors.success}
              />
            </View>
            <Text style={[styles.statValue, { color: colors.text }]}>
              {todayStats.tasksCompleted}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
              Completed
            </Text>
          </Card>

          <Card variant="outlined" style={styles.statCard}>
            <View
              style={[
                styles.statIcon,
                { backgroundColor: colors.warningLight },
              ]}
            >
              <IconSymbol name="clock.fill" size={24} color={colors.warning} />
            </View>
            <Text style={[styles.statValue, { color: colors.text }]}>
              {todayStats.hoursWorked}h
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
              Hours
            </Text>
          </Card>
        </View>

        {/* CanopyNet field data */}
        <View style={styles.canopyTitleRow}>
          <Image source={CANOPYNET_ICON} style={styles.canopyTitleIcon} resizeMode="contain" />
          <Text style={[styles.sectionTitle, { color: colors.text, paddingHorizontal: 0 }]}>
            CanopyNet Field Data
          </Text>
        </View>
        <Card variant="elevated" style={styles.canopyCard}>
          {canopyLoading && !canopyWeather ? (
            <Text style={{ color: colors.textSecondary }}>Loading sensors…</Text>
          ) : (
            <>
              {canopyWeather ? (
                <View style={styles.canopyWeatherRow}>
                  <IconSymbol name="cloud.sun.fill" size={22} color={colors.primary} />
                  <View style={styles.canopyWeatherInfo}>
                    <Text style={[styles.canopyWeatherTitle, { color: colors.text }]}>
                      {canopyWeather.device || 'Weather station'}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                      {[canopyWeather.windSpeed, canopyWeather.rainRate, canopyWeather.windDirection]
                        .filter(Boolean)
                        .join(' · ') || 'Live station data'}
                    </Text>
                  </View>
                </View>
              ) : null}
              <View style={styles.canopyMetaRow}>
                {canopySections.slice(0, 4).map((s) => (
                  <View key={s.key} style={styles.canopyMetaItem}>
                    <Text style={[styles.canopyMetaValue, { color: colors.text }]}>
                      {s.status === 'ok' ? s.count : '—'}
                    </Text>
                    <Text style={[styles.canopyMetaLabel, { color: colors.textMuted }]}>
                      {s.label}
                    </Text>
                  </View>
                ))}
              </View>
              <View style={styles.attendanceRow}>
                <TouchableOpacity
                  style={[styles.attendanceBtn, { backgroundColor: colors.primary }]}
                  onPress={handleCanopyClockIn}
                  disabled={attendanceBusy}
                >
                  <Text style={styles.attendanceBtnText}>Clock In</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.attendanceBtn, { backgroundColor: colors.warning }]}
                  onPress={handleCanopyClockOut}
                  disabled={attendanceBusy}
                >
                  <Text style={styles.attendanceBtnText}>Clock Out</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </Card>

        <CanopyNetLoginCard auth={canopyAuth} onAuthChange={refreshCanopy} />

        {/* --- ACTIVE TASKS SECTION --- */}
        <View style={styles.sectionHeader}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.text, paddingHorizontal: 0 },
            ]}
          >
            Current Jobs
          </Text>
          <TouchableOpacity onPress={() => router.push("/worker/tasks")}>
            <Text style={[styles.seeAll, { color: colors.primary }]}>
              See All
            </Text>
          </TouchableOpacity>
        </View>

        {activeTasks.map((task) => (
          <TouchableOpacity
            key={task.id}
            onPress={() =>
              router.push({ pathname: "/worker/task-detail", params: { id: task.id } })
            }
          >
            <Card
              variant="elevated"
              style={StyleSheet.flatten([
                styles.taskCard,
                { borderColor: colors.primary },
              ])}
            >
              <View style={styles.taskContentRow}>
                {/* 1. Big Icon (Left) */}
                <View
                  style={[
                    styles.taskIconContainer,
                    { backgroundColor: colors.primaryLight },
                  ]}
                >
                  <IconSymbol
                    name="figure.walk"
                    size={28}
                    color={colors.primary}
                  />
                </View>

                {/* 2. Info (Middle) */}
                <View style={styles.taskInfo}>
                  <Text style={[styles.taskTitle, { color: colors.text }]}>
                    {task.title}
                  </Text>

                  {/* Location with Icon */}
                  <View style={styles.locationRow}>
                    <IconSymbol
                      name="location.fill"
                      size={14}
                      color={colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.taskLocationText,
                        { color: colors.textSecondary },
                      ]}
                    >
                      {task.location.name}
                    </Text>
                  </View>
                </View>

                {/* 3. Status (Right) */}
                <View style={styles.statusContainer}>
                  <View style={styles.statusDot} />
                  <Text style={styles.statusText}>ACTIVE</Text>
                </View>
              </View>
            </Card>
          </TouchableOpacity>
        ))}

        {/* Bottom Logout Session */}
        <TouchableOpacity style={styles.footerLogoutBtn} onPress={handleLogout}>
          <IconSymbol name="power" size={18} color={colors.textSecondary} />
          <Text
            style={[styles.footerLogoutText, { color: colors.textSecondary }]}
          >
            Logout Session
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: Spacing.lg,
    paddingTop: Platform.OS === "android" ? Spacing.xl : Spacing.md,
    paddingBottom: Spacing.lg,
  },
  headerLeft: {},
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  greeting: { fontSize: FontSizes.md },
  userName: { fontSize: FontSizes.xxl, fontWeight: FontWeights.bold },

  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },

  notificationBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: BorderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#FFF",
  },
  notificationCount: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: FontWeights.bold,
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#C62828",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },
  logoutText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },

  progressCard: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.lg,
    borderRadius: BorderRadius.xl,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.md,
  },
  progressTitle: { fontSize: FontSizes.lg, fontWeight: FontWeights.semibold },
  progressSubtitle: { fontSize: FontSizes.sm },
  progressCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  progressPercent: { fontSize: FontSizes.md, fontWeight: FontWeights.bold },

  sectionTitle: {
    fontSize: FontSizes.lg,
    fontWeight: FontWeights.semibold,
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  seeAll: { fontSize: FontSizes.sm, fontWeight: FontWeights.semibold },

  statsGrid: {
    flexDirection: "row",
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  statCard: {
    flex: 1,
    alignItems: "center",
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.lg,
  },
  statIcon: {
    width: 48,
    height: 48,
    borderRadius: BorderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing.sm,
  },
  statValue: { fontSize: FontSizes.xxl, fontWeight: FontWeights.bold },
  statLabel: { fontSize: FontSizes.sm },

  canopyTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Spacing.lg,
  },
  canopyTitleIcon: {
    width: 24,
    height: 24,
  },
  canopyCard: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.lg,
    padding: Spacing.md,
  },
  canopyWeatherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  canopyWeatherInfo: { flex: 1 },
  canopyWeatherTitle: {
    fontSize: FontSizes.md,
    fontWeight: FontWeights.bold,
  },
  canopyMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  canopyMetaItem: {
    flex: 1,
    minWidth: '40%',
    alignItems: 'center',
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  canopyMetaValue: {
    fontSize: FontSizes.lg,
    fontWeight: FontWeights.bold,
  },
  canopyMetaLabel: {
    fontSize: FontSizes.xs,
    textAlign: 'center',
    marginTop: 2,
  },
  attendanceRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  attendanceBtn: {
    flex: 1,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
  },
  attendanceBtnText: {
    color: '#FFF',
    fontWeight: FontWeights.bold,
    fontSize: FontSizes.sm,
  },

  // --- TASK STYLES ---
  taskCard: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    padding: 15,
    borderRadius: BorderRadius.lg,
    borderWidth: 2,
    borderColor: "transparent",
  },
  taskContentRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  taskIconContainer: {
    width: 50,
    height: 50,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: Spacing.md,
  },
  taskInfo: {
    flex: 1,
    justifyContent: "center",
  },
  taskTitle: {
    fontSize: FontSizes.md,
    fontWeight: "800",
    marginBottom: 4,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  taskLocationText: {
    fontSize: FontSizes.sm,
    fontWeight: "600",
  },
  statusContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: Spacing.sm,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#00C853",
    marginBottom: 4,
  },
  statusText: {
    fontSize: 10,
    fontWeight: "900",
    color: "#00C853",
    letterSpacing: 0.5,
  },

  footerLogoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 20,
    padding: 15,
    gap: 8,
  },
  footerLogoutText: { fontWeight: "600", fontSize: 14 },

  // --- PROFILE PICTURE STYLES ---
  avatarContainer: {
    position: "relative",
  },
  avatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: "#00D9FF",
  },
  editBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#C62828",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#1A1A2E",
  },

  // --- MODAL STYLES ---
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.7)",
    justifyContent: "flex-end",
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 20,
  },
  avatarPreview: {
    alignItems: "center",
    marginBottom: 24,
  },
  previewImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 3,
    borderColor: "#00D9FF",
  },
  previewPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  previewInitial: {
    fontSize: 40,
    fontWeight: "700",
    color: "#FFF",
  },
  modalOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    gap: 10,
  },
  modalOptionText: {
    color: "#FFF",
    fontSize: 16,
    fontWeight: "600",
  },
  modalCancel: {
    alignItems: "center",
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
  },
  modalCancelText: {
    fontSize: 16,
    fontWeight: "600",
  },
  notificationsList: {
    maxHeight: 360,
  },
  notificationsListContent: {
    paddingBottom: 8,
  },
  notificationItem: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  notificationTaskName: {
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 4,
  },
  notificationMessage: {
    fontSize: 14,
    marginBottom: 6,
  },
  notificationTimestamp: {
    fontSize: 12,
  },
  emptyNotificationText: {
    textAlign: "center",
    fontSize: 14,
    paddingVertical: 16,
  },
});
