import { IconSymbol } from "@/components/ui/icon-symbol";
import { LogoutButton } from "@/components/LogoutButton";
import { useAuth } from "@/contexts/AuthContext";
import { fetchTasks, Task } from "@/services/taskService";
import { fetchWorkers } from "@/services/workerService";
import { fetchAreas } from "@/services/areaService";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useState } from "react";
import { useResponsiveWindow } from "@/hooks/use-responsive-window";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  RefreshControl,
  ActivityIndicator,
} from "react-native";

const GRID_GUTTER = 12;

interface OverviewStats {
  activeTasks: number;
  workers: number;
  areas: number;
}

// Helper function to format relative time
const getRelativeTime = (dateString: string): string => {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
  return date.toLocaleDateString();
};

// Helper to get activity title based on task status
const getActivityTitle = (task: Task): string => {
  switch (task.status) {
    case 'Verified': return 'Task Verified';
    case 'Completed': return 'Task Completed';
    case 'In Progress': return 'Task In Progress';
    case 'Pending': return 'New Task Created';
    case 'Cancelled': return 'Task Cancelled';
    default: return 'Task Updated';
  }
};

export function SupervisorDashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const responsive = useResponsiveWindow();
  const innerWidth = Math.min(responsive.width, responsive.contentMaxWidth);
  const cols = responsive.dashboardGridColumns;
  const hPad = responsive.horizontalPadding;
  const tileWidth = Math.max(
    124,
    (innerWidth - hPad * 2 - GRID_GUTTER * (cols - 1)) / cols,
  );
  
  const [stats, setStats] = useState<OverviewStats>({
    activeTasks: 0,
    workers: 0,
    areas: 0,
  });
  const [recentTasks, setRecentTasks] = useState<Task[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Load dashboard data
  const loadDashboardData = useCallback(async () => {
    try {
      const [tasksRes, workersRes, areasRes] = await Promise.all([
        fetchTasks({}),
        fetchWorkers(),
        fetchAreas(),
      ]);

      // Count active tasks (Pending + In Progress)
      const activeTasks = tasksRes.success && tasksRes.data 
        ? tasksRes.data.filter(t => t.status === 'Pending' || t.status === 'In Progress').length 
        : 0;

      // Count total workers
      const totalWorkers = workersRes.success && workersRes.data 
        ? workersRes.data.length 
        : 0;

      // Count total areas
      const totalAreas = areasRes.success && areasRes.data 
        ? areasRes.data.length 
        : 0;

      setStats({
        activeTasks,
        workers: totalWorkers,
        areas: totalAreas,
      });

      // Get recent tasks (sorted by updated_at or created_at, limit to 5)
      if (tasksRes.success && tasksRes.data) {
        const sortedTasks = [...tasksRes.data]
          .sort((a, b) => {
            const dateA = new Date(a.updated_at || a.created_at).getTime();
            const dateB = new Date(b.updated_at || b.created_at).getTime();
            return dateB - dateA; // Most recent first
          })
          .slice(0, 5); // Get top 5 recent tasks
        setRecentTasks(sortedTasks);
      }
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // Reload whenever Dashboard tab regains focus (e.g. after marking complete)
  useFocusEffect(
    useCallback(() => {
      loadDashboardData();
    }, [loadDashboardData]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadDashboardData();
  }, [loadDashboardData]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      {/* Header */}
      <View style={styles.headerGradient}>
        <View style={[styles.header, { paddingHorizontal: hPad }]}>
          <View style={styles.headerContent}>
            <View style={styles.userInfo}>
              <Text style={styles.greeting}>{getGreeting()},</Text>
              <Text
                style={[
                  styles.userName,
                  {
                    fontSize: responsive.isTablet
                      ? responsive.isLandscape
                        ? 30
                        : 32
                      : responsive.isLandscape
                        ? 22
                        : 28,
                  },
                ]}
                numberOfLines={responsive.isLandscape ? 1 : 2}
              >
                {user?.fullName || user?.name || "Supervisor"}
              </Text>

              <Text style={styles.userRole}>Farm Supervisor</Text>
            </View>

            <View style={styles.headerActions}>
              <TouchableOpacity
                style={styles.avatarButton}
                onPress={() => router.push("/")}
              >
                <IconSymbol
                  name="house.fill"
                  size={responsive.isLandscape ? 34 : 40}
                  color="#FFFFFF"
                />
              </TouchableOpacity>
              <LogoutButton
                color="#FFFFFF"
                size={22}
                style={{ backgroundColor: "rgba(255,255,255,0.2)" }}
              />
            </View>
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#2E7D32']}
            tintColor="#2E7D32"
          />
        }
      >
        <View
          style={{
            width: "100%",
            maxWidth: responsive.contentMaxWidth,
            alignSelf: "center",
          }}
        >
        {/* Quick Stats */}
        <View style={[styles.statsContainer, { paddingHorizontal: hPad, paddingTop: 24 }]}>
          <Text
            style={[
              styles.sectionTitle,
              responsive.isLandscape && !responsive.isTablet && { fontSize: 18, marginBottom: 12 },
            ]}
          >
            📊 Todays Overview
          </Text>

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#4CAF50" />
            </View>
          ) : (
            <View style={[styles.statsGrid, { columnGap: GRID_GUTTER, rowGap: 16 }]}>
              <StatCard title="Active Tasks" value={stats.activeTasks.toString()} trend="pending" cardWidth={tileWidth} />
              <StatCard title="Workers" value={stats.workers.toString()} trend="total" cardWidth={tileWidth} />
              <StatCard title="Areas" value={stats.areas.toString()} trend="active" cardWidth={tileWidth} />
            </View>
          )}
        </View>

        {/* Quick Actions */}
        <View style={[styles.actionsContainer, { paddingHorizontal: hPad }]}>
          <Text
            style={[
              styles.sectionTitle,
              responsive.isLandscape && !responsive.isTablet && { fontSize: 18, marginBottom: 12 },
            ]}
          >
            ⚡ Quick Actions
          </Text>

          <View style={[styles.actionsGrid, { columnGap: GRID_GUTTER, rowGap: 16 }]}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push("/tasks")}
            >
            <ActionCard
              title="Create Task"
              subtitle="Assign new work"
              icon="plus.circle.fill"
              color="#FFD600" // Yellow
              cardWidth={tileWidth}
            />
          </TouchableOpacity>

            <TouchableOpacity onPress={() => router.push("/areas")}>
              <ActionCard
                title="View Areas"
                subtitle="Manage Area"
                icon="map.fill"
                color="#F44336" // Red
                cardWidth={tileWidth}
              />
            </TouchableOpacity>

            <TouchableOpacity onPress={() => router.push("/workers")}>
            <ActionCard
              title="Manage Workers"
              subtitle="Check Progress"
              icon="person.3.fill"
              color="#2196F3" // Blue
              cardWidth={tileWidth}
            />
          </TouchableOpacity>
          </View>
        </View>

        {/* Recent Activity */}
        <View style={[styles.activityContainer, { paddingHorizontal: hPad }]}>
          <Text style={styles.sectionTitle}>🕐 Recent Activity</Text>

          <View style={styles.activityCard}>
            {recentTasks.length > 0 ? (
              recentTasks.map((task) => (
                <ActivityItem
                  key={task.id}
                  title={getActivityTitle(task)}
                  subtitle={`${task.title}${task.assigned_to_name ? ` - ${task.assigned_to_name}` : ''}`}
                  time={getRelativeTime(task.updated_at || task.created_at)}
                  status={task.status}
                />
              ))
            ) : (
              <View style={styles.emptyActivity}>
                <Text style={styles.emptyActivityText}>No recent activity</Text>
                <Text style={styles.emptyActivitySubtext}>Tasks will appear here when created</Text>
              </View>
            )}
          </View>
        </View>

        <View style={{ height: responsive.scrollBottomInset }} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/* ---------- COMPONENTS ---------- */

function StatCard({
  title,
  value,
  trend,
  cardWidth,
}: {
  title: string;
  value: string;
  trend: string;
  cardWidth: number;
}) {
  return (
    <View style={[styles.statCard, { width: cardWidth }]}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statTitle}>{title}</Text>
      <Text style={styles.statTrend}>{trend}</Text>
    </View>
  );
}

function ActionCard({
  title,
  subtitle,
  icon = "house.fill",
  color = "#2196F3", // default color
  cardWidth,
}: {
  title: string;
  subtitle: string;
  icon?: string;
  color?: string;
  cardWidth: number;
}) {
  return (
    <View style={[styles.actionCard, { backgroundColor: color, width: cardWidth }]}>
      <IconSymbol name={icon} size={28} color="#FFFFFF" />
      <Text style={styles.actionTitle}>{title}</Text>
      <Text style={styles.actionSubtitle}>{subtitle}</Text>
    </View>
  );
}

function ActivityItem({
  title,
  subtitle,
  time,
  status,
}: {
  title: string;
  subtitle: string;
  time: string;
  status?: string;
}) {
  const getStatusColor = (status?: string) => {
    switch (status) {
      case 'Verified': return '#00897B';
      case 'Completed': return '#4CAF50';
      case 'In Progress': return '#2196F3';
      case 'Pending': return '#FF9800';
      case 'Cancelled': return '#9E9E9E';
      default: return '#666666';
    }
  };

  return (
    <View style={styles.activityItem}>
      {status && (
        <View style={[styles.activityStatusDot, { backgroundColor: getStatusColor(status) }]} />
      )}
      <View style={styles.activityContent}>
        <Text style={styles.activityTitle}>{title}</Text>
        <Text style={styles.activitySubtitle} numberOfLines={1}>{subtitle}</Text>
        <Text style={styles.activityTime}>{time}</Text>
      </View>
    </View>
  );
}

/* ---------- STYLES ---------- */

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFE",
  },

  headerGradient: {
    backgroundColor: "#2E7D32",
    paddingTop: 20,
    paddingBottom: 30,
  },

  header: {
    paddingHorizontal: 0,
  },

  headerContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  userInfo: {
    flex: 1,
  },

  greeting: {
    fontSize: 16,
    color: "#E8F5E8",
  },

  userName: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#FFFFFF",
  },

  userRole: {
    fontSize: 14,
    color: "#C8E6C9",
  },

  headerActions: {
    flexDirection: "row",
    gap: 12,
  },

  notificationButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.2)",
    justifyContent: "center",
    alignItems: "center",
  },

  notificationBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    backgroundColor: "#FF5722",
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },

  notificationBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
  },

  avatarButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.2)",
    justifyContent: "center",
    alignItems: "center",
  },

  scrollView: {
    marginTop: -20,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: "#F8FAFE",
  },

  sectionTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#1A237E",
    marginBottom: 16,
  },

  statsContainer: {
    paddingHorizontal: 0,
  },

  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
  },

  statCard: {
    backgroundColor: "#4CAF50",
    borderRadius: 16,
    padding: 20,
  },

  statValue: {
    fontSize: 28,
    color: "#FFFFFF",
    fontWeight: "bold",
  },

  statTitle: {
    color: "#FFFFFF",
  },

  statTrend: {
    color: "#E8F5E8",
    fontSize: 12,
  },

  actionsContainer: {
    paddingHorizontal: 0,
  },

  actionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
  },

  actionCard: {
    backgroundColor: "#2196F3",
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
  },

  actionTitle: {
    color: "#FFFFFF",
    fontWeight: "bold",
    marginTop: 8,
  },

  actionSubtitle: {
    color: "#FFFFFF",
    fontSize: 12,
  },

  activityContainer: {
    paddingHorizontal: 0,
    paddingBottom: 20,
  },
  activityCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
  },

  activityItem: {
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "flex-start",
  },

  activityStatusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 12,
    marginTop: 5,
  },

  activityContent: {
    flex: 1,
  },

  activityTitle: {
    fontWeight: "600",
    color: "#1A237E",
  },

  activitySubtitle: {
    color: "#666666",
  },

  activityTime: {
    fontSize: 12,
    color: "#999999",
    marginTop: 2,
  },

  emptyActivity: {
    alignItems: "center",
    paddingVertical: 20,
  },

  emptyActivityText: {
    color: "#666666",
    fontSize: 14,
    fontWeight: "500",
  },

  emptyActivitySubtext: {
    color: "#999999",
    fontSize: 12,
    marginTop: 4,
  },

  loadingContainer: {
    height: 150,
    justifyContent: "center",
    alignItems: "center",
  },
});

export default SupervisorDashboard;
