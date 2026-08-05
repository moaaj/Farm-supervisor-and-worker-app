import { IconSymbol } from "@/components/ui/icon-symbol";
import { LogoutButton } from "@/components/LogoutButton";
import { useAuth } from "@/contexts/AuthContext";
import { fetchTasks, Task } from "@/services/taskService";
import { fetchWorkers } from "@/services/workerService";
import { fetchAssets } from "@/services/assetService";
import { fetchAreas } from "@/services/areaService";
import { fetchAIInsights } from "@/services/aiChatService";
import { useDashboardWeather } from "@/hooks/use-dashboard-weather";
import { useCanopyNetWeather } from "@/hooks/useCanopyNetData";
import { useFocusEffect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useState } from "react";
import { useResponsiveWindow } from "@/hooks/use-responsive-window";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  RefreshControl,
  ActivityIndicator,
} from "react-native";
import { CANOPYNET_ICON } from "@/constants/canopynetBranding";

const GRID_GUTTER = 12;

interface OverviewStats {
  activeTasks: number;
  workers: number;
  maintenance: number;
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
    case 'Completed': return 'Task Completed';
    case 'In Progress': return 'Task In Progress';
    case 'Pending': return 'New Task Created';
    case 'Cancelled': return 'Task Cancelled';
    default: return 'Task Updated';
  }
};

export default function DashboardScreen() {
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
    maintenance: 0,
    areas: 0,
  });
  const [recentTasks, setRecentTasks] = useState<Task[]>([]);
  const [aiInsights, setAiInsights] = useState<string[]>([]);
  const { weather, refreshWeather } = useDashboardWeather();
  const { weather: canopyWeather, loading: canopyWeatherLoading, refresh: refreshCanopyWeather } = useCanopyNetWeather();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Load dashboard data
  const loadDashboardData = useCallback(async () => {
    try {
      const [tasksRes, workersRes, assetsRes, areasRes] = await Promise.all([
        fetchTasks({}),
        fetchWorkers(),
        fetchAssets(),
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

      // Count maintenance due (assets with status 'Maintenance Required')
      const maintenanceDue = assetsRes.success && assetsRes.data 
        ? assetsRes.data.filter(a => a.status === 'Maintenance Required').length 
        : 0;

      // Count total areas
      const totalAreas = areasRes.success && areasRes.data 
        ? areasRes.data.length 
        : 0;

      setStats({
        activeTasks,
        workers: totalWorkers,
        maintenance: maintenanceDue,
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

      // Fetch AI insights (non-blocking)
      const tasks = tasksRes.success && tasksRes.data ? tasksRes.data : [];
      const sortedForContext = [...tasks]
        .sort((a, b) => {
          const dateA = new Date(a.updated_at || a.created_at).getTime();
          const dateB = new Date(b.updated_at || b.created_at).getTime();
          return dateB - dateA;
        })
        .slice(0, 5)
        .map((t: Task) => ({ title: t.title }));
      fetchAIInsights({
        activeTasks,
        workers: totalWorkers,
        maintenance: maintenanceDue,
        areas: totalAreas,
        recentTasks: sortedForContext,
      }).then(({ insights }) => setAiInsights(insights));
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
      void refreshWeather("focus");
      void refreshCanopyWeather();
    }, [loadDashboardData, refreshWeather, refreshCanopyWeather]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadDashboardData();
    void refreshWeather("pull");
    void refreshCanopyWeather();
  }, [loadDashboardData, refreshWeather, refreshCanopyWeather]);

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
        {/* Weather Widget */}
        <View style={[styles.weatherContainer, { paddingHorizontal: hPad }]}>
          <View style={styles.weatherCard}>
            <View style={styles.weatherBadge}>
              <Text style={styles.weatherBadgeText}>Live Weather</Text>
            </View>
            <View style={styles.weatherContent}>
              <View style={styles.weatherLeft}>
                <View style={styles.weatherIconWrap}>
                  <IconSymbol name="sun.max.fill" size={24} color="#FFFFFF" />
                </View>
                <View style={styles.weatherInfo}>
                  <Text
                    style={[
                      styles.weatherTemp,
                      responsive.isLandscape &&
                        !responsive.isTablet && { fontSize: 26, lineHeight: 30 },
                    ]}
                  >
                    {Number.isFinite(Number(weather.temperature)) ? `${weather.temperature}°C` : "--°C"}
                  </Text>
                  <Text style={styles.weatherDesc}>{weather.condition}</Text>
                </View>
              </View>

              <View style={styles.weatherRight}>
                <Text style={styles.weatherLabel}>Location</Text>
                <Text
                  style={[
                    styles.weatherLocation,
                    responsive.isPhone &&
                      responsive.isLandscape && { fontSize: 16, marginBottom: 4 },
                  ]}
                  numberOfLines={2}
                >
                  {weather.location}
                </Text>
                <Text style={styles.weatherHumidity}>
                  Humidity: {Number.isFinite(Number(weather.humidity)) ? `${weather.humidity}%` : "--%"}
                </Text>
              </View>
            </View>
            <Text style={styles.weatherUpdatedAt}>
              Updated {new Date(weather.lastUpdated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </Text>
            {canopyWeather ? (
              <View style={styles.canopyWeatherStrip}>
                <Text style={styles.canopyWeatherLabel}>CanopyNet station</Text>
                <Text style={styles.canopyWeatherText} numberOfLines={1}>
                  {[canopyWeather.device, canopyWeather.windSpeed, canopyWeather.rainRate]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* CanopyNet IoT — tap to open full monitor */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => router.push("/canopynet")}
          style={[styles.canopyPromoWrap, { paddingHorizontal: hPad }]}
        >
          <View style={styles.canopyPromoCard}>
            <View style={styles.canopyPromoIcon}>
              <Image source={CANOPYNET_ICON} style={styles.canopyPromoLogo} resizeMode="contain" />
            </View>
            <View style={styles.canopyPromoBody}>
              <Text style={styles.canopyPromoTitle}>CanopyNet IoT</Text>
              {canopyWeatherLoading ? (
                <Text style={styles.canopyPromoSub}>Loading live station data…</Text>
              ) : canopyWeather ? (
                <Text style={styles.canopyPromoSub} numberOfLines={2}>
                  {[canopyWeather.device, canopyWeather.windSpeed, canopyWeather.rainRate]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              ) : (
                <Text style={styles.canopyPromoSub}>
                  Weather, devices, UGV, workforce — tap to open
                </Text>
              )}
            </View>
            <IconSymbol name="chevron.right" size={22} color="#B2DFDB" />
          </View>
        </TouchableOpacity>

        {/* Quick Stats */}
        <View style={[styles.statsContainer, { paddingHorizontal: hPad }]}>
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
              <StatCard title="Maintenance" value={stats.maintenance.toString()} trend="due" cardWidth={tileWidth} />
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

            <TouchableOpacity onPress={() => router.push("/assets")}>
            <ActionCard
              title="Asset Status"
              subtitle="Equipment check"
              icon="wrench.fill"
              color="#9C27B0" // Purple
              cardWidth={tileWidth}
            />
          </TouchableOpacity>

            <TouchableOpacity onPress={() => router.push("/canopynet")}>
              <ActionCard
                title="CanopyNet IoT"
                subtitle="Sensors & analytics"
                icon="sensors"
                color="#00897B"
                cardWidth={tileWidth}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* AI Insights */}
        <View style={[styles.activityContainer, { paddingHorizontal: hPad }]}>
          <View style={styles.aiInsightsHeader}>
            <Text style={styles.sectionTitle}>🤖 AI Insights</Text>
            <TouchableOpacity
              onPress={() => router.push('/ai-chat')}
              style={styles.aiChatLink}
            >
              <Text style={styles.aiChatLinkText}>Ask AI →</Text>
            </TouchableOpacity>
          </View>
          <View style={[styles.activityCard, styles.aiInsightsCard]}>
            {aiInsights.length > 0 ? (
              aiInsights.map((insight, i) => (
                <View key={i} style={styles.aiInsightItem}>
                  <Text style={styles.aiInsightText}>{insight}</Text>
                </View>
              ))
            ) : (
              <View style={styles.aiInsightItem}>
                <Text style={styles.aiInsightPlaceholder}>
                  Tap "Ask AI" to get personalized recommendations for your farm.
                </Text>
              </View>
            )}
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

  weatherContainer: {
    paddingVertical: 24,
    paddingHorizontal: 0,
  },

  weatherCard: {
    backgroundColor: "#1976D2",
    borderRadius: 20,
    padding: 18,
    shadowColor: "#0D47A1",
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },

  weatherBadge: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 12,
  },

  weatherBadgeText: {
    color: "#E3F2FD",
    fontSize: 12,
    fontWeight: "700",
  },

  weatherContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  weatherLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },

  weatherIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.22)",
    justifyContent: "center",
    alignItems: "center",
  },

  weatherInfo: {
    marginLeft: 12,
  },

  weatherTemp: {
    fontSize: 30,
    fontWeight: "bold",
    color: "#FFFFFF",
    lineHeight: 34,
  },

  weatherDesc: {
    color: "#E3F2FD",
    fontSize: 14,
    fontWeight: "600",
  },

  weatherRight: {
    alignItems: "flex-end",
    flex: 1.2,
    marginLeft: 10,
  },

  weatherLabel: {
    color: "#BBDEFB",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 2,
  },

  weatherLocation: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "700",
    textAlign: "right",
    marginBottom: 6,
  },

  weatherHumidity: {
    color: "#BBDEFB",
    fontSize: 13,
    fontWeight: "600",
  },

  weatherUpdatedAt: {
    marginTop: 12,
    color: "rgba(227,242,253,0.9)",
    fontSize: 11,
    textAlign: "right",
  },
  canopyWeatherStrip: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.2)",
  },
  canopyWeatherLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255,255,255,0.75)",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  canopyWeatherText: {
    fontSize: 12,
    color: "#FFFFFF",
    fontWeight: "600",
  },
  canopyPromoWrap: {
    marginBottom: 16,
  },
  canopyPromoCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#00695C",
    borderRadius: 14,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: "#004D40",
  },
  canopyPromoIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  canopyPromoLogo: {
    width: 30,
    height: 30,
  },
  canopyPromoBody: {
    flex: 1,
  },
  canopyPromoTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    marginBottom: 2,
  },
  canopyPromoSub: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 12,
    lineHeight: 16,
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
  aiInsightsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  aiChatLink: {
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  aiChatLinkText: {
    color: '#9C27B0',
    fontWeight: '600',
    fontSize: 14,
  },
  aiInsightsCard: {
    backgroundColor: '#F3E5F5',
    borderLeftWidth: 4,
    borderLeftColor: '#9C27B0',
  },
  aiInsightItem: {
    marginBottom: 8,
  },
  aiInsightText: {
    fontSize: 14,
    color: '#1A237E',
    lineHeight: 20,
  },
  aiInsightPlaceholder: {
    fontSize: 14,
    color: '#666666',
    fontStyle: 'italic',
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