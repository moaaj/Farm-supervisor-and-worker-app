import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Linking,
  RefreshControl,
} from 'react-native';
import * as Location from 'expo-location';
import MapView, { Marker, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { router } from 'expo-router';
import { Colors, Spacing, FontSizes, FontWeights, BorderRadius } from '@/features/worker/constants/theme';
import { useColorScheme } from '@/features/worker/hooks/use-color-scheme';
import { useCanopyNetMapData } from '@/features/worker/hooks/useCanopyNetData';
import { Card } from '@/features/worker/components/ui/Card';
import { Badge } from '@/features/worker/components/ui/Badge';
import { Button } from '@/features/worker/components/ui/Button';
import { IconSymbol } from '@/features/worker/components/ui/icon-symbol';
import { tasks, locations } from '@/features/worker/data/mockData';

export default function MapScreen() {
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme];
  // Height of the floating bottom tab bar, so overlays sit above it.
  const tabBarHeight = useBottomTabBarHeight();
  const { devices, blocks, loading: canopyLoading, refresh: refreshCanopyMap } = useCanopyNetMapData();
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [currentRegion, setCurrentRegion] = useState<Region | null>(null);
  const [locationPermissionDenied, setLocationPermissionDenied] = useState(false);
  const mapRef = useRef<MapView | null>(null);

  const resolveCoordinates = (location: any, fallbackIndex = 0) => {
    const lat =
      Number(location?.latitude ?? location?.lat ?? location?.coords?.latitude);
    const lng =
      Number(location?.longitude ?? location?.lng ?? location?.coords?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { latitude: lat, longitude: lng };
    }

    // Fallback spread around a default farm centroid.
    return {
      latitude: 3.1402 + fallbackIndex * 0.006,
      longitude: 101.6939 + fallbackIndex * 0.006,
    };
  };

  const mapPins = useMemo(() => {
    const canopyRaw = [
      ...devices.map((item, index) => ({
        // Spread raw item FIRST so its own `id`/`type` can't override the
        // synthetic unique key below (that caused duplicate map-pin keys).
        ...(item as Record<string, unknown>),
        id: `cn-device-${index}`,
        name: String((item as Record<string, unknown>).name ?? (item as Record<string, unknown>).device_id ?? `Device ${index + 1}`),
        type: 'device' as const,
        source: 'CanopyNet',
      })),
      ...blocks.map((item, index) => ({
        ...(item as Record<string, unknown>),
        id: `cn-block-${index}`,
        name: String((item as Record<string, unknown>).name ?? (item as Record<string, unknown>).block_name ?? `Block ${index + 1}`),
        type: 'block' as const,
        source: 'CanopyNet',
      })),
    ];

    if (canopyRaw.length > 0) {
      return canopyRaw.map((location, index) => ({
        ...location,
        ...resolveCoordinates(location, index),
      }));
    }

    return locations.map((location, index) => ({
      ...location,
      ...resolveCoordinates(location, index),
    }));
  }, [devices, blocks]);

  const initialRegion = useMemo<Region>(() => {
    const first = mapPins[0];
    return {
      latitude: first?.latitude ?? 3.1402,
      longitude: first?.longitude ?? 101.6939,
      latitudeDelta: 0.08,
      longitudeDelta: 0.08,
    };
  }, [mapPins]);

  // Fit every pin into view so all nodes are visible at once.
  const fitAllPins = useCallback(() => {
    if (mapPins.length === 0) return;
    if (mapPins.length === 1) {
      const p = mapPins[0];
      mapRef.current?.animateToRegion(
        {
          latitude: p.latitude,
          longitude: p.longitude,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        },
        400,
      );
      return;
    }
    mapRef.current?.fitToCoordinates(
      mapPins.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
      {
        edgePadding: { top: 80, right: 80, bottom: 220, left: 80 },
        animated: true,
      },
    );
  }, [mapPins]);

  // Auto-fit once when the CanopyNet pins first load (they arrive async, after
  // the map is already rendered), so nodes aren't left off-screen.
  const didAutoFit = useRef(false);
  useEffect(() => {
    if (didAutoFit.current) return;
    if (canopyLoading) return;
    if (mapPins.length === 0) return;
    if (selectedLocation) return;
    didAutoFit.current = true;
    // Slight delay so the MapView has committed the markers.
    const t = setTimeout(fitAllPins, 300);
    return () => clearTimeout(t);
  }, [canopyLoading, mapPins, selectedLocation, fitAllPins]);

  // When a node is selected (marker tap or list tap), pan/zoom the map to it
  // so it's actually visible instead of off-screen.
  useEffect(() => {
    if (!selectedLocation) return;
    const pin = mapPins.find((p) => p.id === selectedLocation);
    if (!pin) return;
    const region: Region = {
      latitude: pin.latitude,
      longitude: pin.longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };
    setCurrentRegion(region);
    mapRef.current?.animateToRegion(region, 450);
  }, [selectedLocation, mapPins]);

  const focusOnUserLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationPermissionDenied(true);
        return;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const nextRegion: Region = {
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
        latitudeDelta: 0.03,
        longitudeDelta: 0.03,
      };
      setLocationPermissionDenied(false);
      setCurrentRegion(nextRegion);
      mapRef.current?.animateToRegion(nextRegion, 450);
    } catch {
      setLocationPermissionDenied(true);
    }
  };

  const getTasksForLocation = (locationId: string) => {
    return tasks.filter((t) => t.location.id === locationId);
  };

  const getLocationStatus = (locationId: string) => {
    const locationTasks = getTasksForLocation(locationId);
    if (locationTasks.some((t) => t.status === 'in_progress')) return 'active';
    if (locationTasks.some((t) => t.status === 'pending')) return 'pending';
    return 'completed';
  };

  const pinSubtitle = (pin: (typeof mapPins)[number]) => {
    if ('address' in pin && pin.address) return String(pin.address);
    return `${pin.latitude.toFixed(4)}, ${pin.longitude.toFixed(4)}`;
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return colors.primary;
      case 'pending':
        return colors.warning;
      case 'completed':
        return colors.success;
      default:
        return colors.textMuted;
    }
  };

  const handleGetDirections = () => {
    const location = mapPins.find((l) => l.id === selectedLocation);
    if (!location) return;
    const query =
      'address' in location && location.address
        ? encodeURIComponent(String(location.address))
        : `${location.latitude},${location.longitude}`;
    const url = Platform.select({
      ios: `maps:0,0?q=${query}`,
      android: `geo:0,0?q=${query}`,
      default: `https://www.google.com/maps/search/?api=1&query=${query}`,
    });
    if (url) Linking.openURL(url);
  };

  const selectedLocationData = mapPins.find((l) => l.id === selectedLocation);
  const selectedLocationTasks = selectedLocation ? getTasksForLocation(selectedLocation) : [];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.text }]}>Work Locations</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {canopyLoading
              ? 'Loading CanopyNet…'
              : `${mapPins.length} pins${devices.length + blocks.length > 0 ? ' · CanopyNet' : ''} • ${tasks.filter((t) => t.status === 'in_progress').length} active`}
          </Text>
        </View>
        <View style={[styles.viewToggle, { backgroundColor: colors.backgroundSecondary }]}>
          <TouchableOpacity
            style={[
              styles.toggleBtn,
              viewMode === 'map' && { backgroundColor: colors.card },
            ]}
            onPress={() => setViewMode('map')}
          >
            <IconSymbol
              name="map.fill"
              size={18}
              color={viewMode === 'map' ? colors.primary : colors.textMuted}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.toggleBtn,
              viewMode === 'list' && { backgroundColor: colors.card },
            ]}
            onPress={() => setViewMode('list')}
          >
            <IconSymbol
              name="list.bullet"
              size={18}
              color={viewMode === 'list' ? colors.primary : colors.textMuted}
            />
          </TouchableOpacity>
        </View>
      </View>

      {viewMode === 'map' ? (
        <>
          {/* Interactive field map */}
          <View style={[styles.mapContainer, { backgroundColor: colors.backgroundSecondary }]}>
            {Platform.OS === 'web' ? (
              <View style={[styles.mapPlaceholder, { borderColor: colors.border }]}>
                <Text style={[styles.webMapTitle, { color: colors.text }]}>Field map preview</Text>
                <Text style={[styles.webMapSubtitle, { color: colors.textSecondary }]}>
                  Open interactive directions to locate your field quickly.
                </Text>
                <Button
                  title="Open in Google Maps"
                  onPress={() => {
                    const pin = mapPins.find((p) => p.id === selectedLocation) ?? mapPins[0];
                    const url = `https://www.google.com/maps/search/?api=1&query=${pin.latitude},${pin.longitude}`;
                    Linking.openURL(url);
                  }}
                  variant="primary"
                  icon={<IconSymbol name="map.fill" size={16} color="#FFFFFF" />}
                />
              </View>
            ) : (
              <MapView
                ref={(ref) => {
                  mapRef.current = ref;
                }}
                provider={PROVIDER_GOOGLE}
                style={styles.liveMap}
                initialRegion={initialRegion}
                onMapReady={() => {
                  if (selectedLocation) return;
                  if (currentRegion) {
                    mapRef.current?.animateToRegion(currentRegion, 350);
                    return;
                  }
                  fitAllPins();
                }}
                showsUserLocation
                showsMyLocationButton={false}
                loadingEnabled
              >
                {mapPins.map((pin) => {
                  const status = getLocationStatus(pin.id);
                  const isSelected = selectedLocation === pin.id;
                  return (
                    <Marker
                      key={pin.id}
                      coordinate={{ latitude: pin.latitude, longitude: pin.longitude }}
                      title={pin.name}
                      description={pinSubtitle(pin)}
                      pinColor={isSelected ? colors.primary : getStatusColor(status)}
                      onPress={() => setSelectedLocation(pin.id)}
                    />
                  );
                })}
              </MapView>
            )}

            {/* Map Legend */}
            <View style={[styles.mapLegend, { backgroundColor: colors.card }]}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
                <Text style={[styles.legendText, { color: colors.textSecondary }]}>Active</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: colors.warning }]} />
                <Text style={[styles.legendText, { color: colors.textSecondary }]}>Pending</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
                <Text style={[styles.legendText, { color: colors.textSecondary }]}>Done</Text>
              </View>
            </View>

            {/* Map Controls */}
            <View style={styles.mapControls}>
              <TouchableOpacity
                style={[styles.mapControlBtn, { backgroundColor: colors.card }]}
                onPress={() => {
                  const base = currentRegion ?? initialRegion;
                  const next = {
                    ...base,
                    latitudeDelta: Math.max(0.005, base.latitudeDelta * 0.75),
                    longitudeDelta: Math.max(0.005, base.longitudeDelta * 0.75),
                  };
                  setCurrentRegion(next);
                  mapRef.current?.animateToRegion(next, 250);
                }}
              >
                <IconSymbol name="plus" size={20} color={colors.text} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.mapControlBtn, { backgroundColor: colors.card }]}
                onPress={() => {
                  const base = currentRegion ?? initialRegion;
                  const next = {
                    ...base,
                    latitudeDelta: Math.min(0.35, base.latitudeDelta * 1.25),
                    longitudeDelta: Math.min(0.35, base.longitudeDelta * 1.25),
                  };
                  setCurrentRegion(next);
                  mapRef.current?.animateToRegion(next, 250);
                }}
              >
                <Text style={[styles.minusText, { color: colors.text }]}>−</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.mapControlBtn, { backgroundColor: colors.primary }]}
                onPress={focusOnUserLocation}
              >
                <IconSymbol name="location.fill" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
          {locationPermissionDenied && (
            <Text style={[styles.permissionHint, { color: colors.warning }]}>
              Enable location permission to jump to your current field position.
            </Text>
          )}

          {/* Selected Location Details */}
          {selectedLocationData && (
            <View
              style={[
                styles.locationDetails,
                { paddingBottom: tabBarHeight + Spacing.md },
              ]}
            >
              <Card variant="elevated" style={styles.locationCard}>
                <View style={styles.locationHeader}>
                  <View style={[styles.locationIcon, { backgroundColor: colors.primaryLight }]}>
                    <IconSymbol name="pin.fill" size={20} color={colors.primary} />
                  </View>
                  <View style={styles.locationInfo}>
                    <Text style={[styles.locationName, { color: colors.text }]}>
                      {selectedLocationData.name}
                    </Text>
                    <Text style={[styles.locationAddress, { color: colors.textSecondary }]}>
                      {pinSubtitle(selectedLocationData)}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedLocation(null)}>
                    <IconSymbol name="xmark" size={20} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <View style={styles.locationTasks}>
                  <Text style={[styles.tasksTitle, { color: colors.text }]}>
                    Tasks at this location ({selectedLocationTasks.length})
                  </Text>
                  {selectedLocationTasks.slice(0, 2).map((task) => (
                    <TouchableOpacity
                      key={task.id}
                      style={[styles.taskItem, { backgroundColor: colors.backgroundSecondary }]}
                      onPress={() => router.push({ pathname: '/worker/task-detail', params: { id: task.id } })}
                    >
                      <View style={styles.taskItemContent}>
                        <Text style={[styles.taskItemTitle, { color: colors.text }]}>
                          {task.title}
                        </Text>
                        <Badge
                          label={task.status.replace('_', ' ')}
                          variant={task.status === 'completed' ? 'success' : 'primary'}
                          size="sm"
                        />
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>

                <Button
                  title="Get Directions"
                  onPress={handleGetDirections}
                  variant="primary"
                  fullWidth
                  icon={<IconSymbol name="arrow.right" size={18} color="#FFFFFF" />}
                  iconPosition="right"
                />
              </Card>
            </View>
          )}
        </>
      ) : (
        /* List View */
        <ScrollView
          showsVerticalScrollIndicator={false}
          style={styles.listContainer}
          contentContainerStyle={{ paddingBottom: tabBarHeight + Spacing.lg }}
          refreshControl={
            <RefreshControl refreshing={canopyLoading} onRefresh={refreshCanopyMap} />
          }
        >
          {mapPins.map((location) => {
            const locationTasks = getTasksForLocation(location.id);
            const status = getLocationStatus(location.id);
            const address =
              'address' in location && location.address
                ? String(location.address)
                : `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`;

            return (
              <Card
                key={location.id}
                variant="elevated"
                style={styles.listCard}
                onPress={() => {
                  setSelectedLocation(location.id);
                  setViewMode('map');
                }}
              >
                <View style={styles.listCardHeader}>
                  <View style={[styles.listIcon, { backgroundColor: `${getStatusColor(status)}20` }]}>
                    <IconSymbol name="location.fill" size={24} color={getStatusColor(status)} />
                  </View>
                  <View style={styles.listInfo}>
                    <Text style={[styles.listName, { color: colors.text }]}>{location.name}</Text>
                    <Text style={[styles.listAddress, { color: colors.textSecondary }]}>
                      {address}
                    </Text>
                  </View>
                  <IconSymbol name="chevron.right" size={20} color={colors.textMuted} />
                </View>

                <View style={[styles.listDivider, { backgroundColor: colors.border }]} />

                <View style={styles.listStats}>
                  <View style={styles.listStat}>
                    <Text style={[styles.listStatValue, { color: colors.text }]}>
                      {locationTasks.length}
                    </Text>
                    <Text style={[styles.listStatLabel, { color: colors.textSecondary }]}>
                      Total Tasks
                    </Text>
                  </View>
                  <View style={styles.listStat}>
                    <Text style={[styles.listStatValue, { color: colors.primary }]}>
                      {locationTasks.filter((t) => t.status === 'in_progress').length}
                    </Text>
                    <Text style={[styles.listStatLabel, { color: colors.textSecondary }]}>
                      In Progress
                    </Text>
                  </View>
                  <View style={styles.listStat}>
                    <Text style={[styles.listStatValue, { color: colors.success }]}>
                      {locationTasks.filter((t) => t.status === 'completed').length}
                    </Text>
                    <Text style={[styles.listStatLabel, { color: colors.textSecondary }]}>
                      Completed
                    </Text>
                  </View>
                </View>
              </Card>
            );
          })}
          <View style={{ height: Spacing.xxl * 2 }} />
        </ScrollView>
      )}

      {/* Quick Location Cards (Map View) */}
      {viewMode === 'map' && !selectedLocation && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[
            styles.quickLocations,
            { bottom: tabBarHeight + Spacing.md },
          ]}
          contentContainerStyle={styles.quickLocationsContent}
        >
          {mapPins.map((location) => {
            const status = getLocationStatus(location.id);
            const taskCount = getTasksForLocation(location.id).length;

            return (
              <TouchableOpacity
                key={location.id}
                style={[styles.quickCard, { backgroundColor: colors.card }]}
                onPress={() => setSelectedLocation(location.id)}
              >
                <View style={[styles.quickStatus, { backgroundColor: getStatusColor(status) }]} />
                <Text style={[styles.quickName, { color: colors.text }]} numberOfLines={1}>
                  {location.name}
                </Text>
                <Text style={[styles.quickTasks, { color: colors.textSecondary }]}>
                  {taskCount} task{taskCount !== 1 ? 's' : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
  },
  title: {
    fontSize: FontSizes.xxxl,
    fontWeight: FontWeights.bold,
  },
  subtitle: {
    fontSize: FontSizes.md,
    marginTop: Spacing.xs,
  },
  viewToggle: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: BorderRadius.md,
  },
  toggleBtn: {
    padding: Spacing.sm,
    borderRadius: BorderRadius.sm,
  },
  mapContainer: {
    flex: 1,
    margin: Spacing.lg,
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
  },
  mapPlaceholder: {
    flex: 1,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    position: 'relative',
    backgroundColor: '#E8F4EA',
  },
  liveMap: {
    flex: 1,
  },
  webMapTitle: {
    fontSize: FontSizes.lg,
    fontWeight: FontWeights.bold,
    marginBottom: Spacing.sm,
  },
  webMapSubtitle: {
    fontSize: FontSizes.sm,
    marginBottom: Spacing.md,
  },
  mapGrid: {
    flex: 1,
    position: 'relative',
  },
  mapPin: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  pinPulse: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    opacity: 0.5,
  },
  mapLegend: {
    position: 'absolute',
    bottom: Spacing.md,
    left: Spacing.md,
    flexDirection: 'row',
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    gap: Spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontSize: FontSizes.xs,
  },
  mapControls: {
    position: 'absolute',
    right: Spacing.md,
    top: Spacing.md,
    gap: Spacing.xs,
  },
  permissionHint: {
    fontSize: FontSizes.xs,
    paddingHorizontal: Spacing.lg,
    marginTop: -Spacing.sm,
    marginBottom: Spacing.sm,
    fontWeight: FontWeights.medium,
  },
  mapControlBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  minusText: {
    fontSize: 24,
    fontWeight: FontWeights.bold,
    lineHeight: 24,
  },
  locationDetails: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
  },
  locationCard: {},
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  locationIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  locationInfo: {
    flex: 1,
  },
  locationName: {
    fontSize: FontSizes.lg,
    fontWeight: FontWeights.semibold,
  },
  locationAddress: {
    fontSize: FontSizes.sm,
    marginTop: 2,
  },
  locationTasks: {
    marginBottom: Spacing.md,
  },
  tasksTitle: {
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.semibold,
    marginBottom: Spacing.sm,
  },
  taskItem: {
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.xs,
  },
  taskItemContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  taskItemTitle: {
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.medium,
    flex: 1,
    marginRight: Spacing.sm,
  },
  quickLocations: {
    position: 'absolute',
    bottom: Spacing.lg,
    left: 0,
    right: 0,
  },
  quickLocationsContent: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  quickCard: {
    width: 150,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  quickStatus: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginBottom: Spacing.sm,
  },
  quickName: {
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.semibold,
    marginBottom: 2,
  },
  quickTasks: {
    fontSize: FontSizes.xs,
  },
  listContainer: {
    flex: 1,
    paddingTop: Spacing.sm,
  },
  listCard: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
  },
  listCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  listIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  listInfo: {
    flex: 1,
  },
  listName: {
    fontSize: FontSizes.lg,
    fontWeight: FontWeights.semibold,
  },
  listAddress: {
    fontSize: FontSizes.sm,
    marginTop: 2,
  },
  listDivider: {
    height: 1,
    marginVertical: Spacing.md,
  },
  listStats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  listStat: {
    alignItems: 'center',
  },
  listStatValue: {
    fontSize: FontSizes.xl,
    fontWeight: FontWeights.bold,
  },
  listStatLabel: {
    fontSize: FontSizes.xs,
    marginTop: 2,
  },
});
