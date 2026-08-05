import { CanopyNetLoginCard } from '@/components/canopynet/CanopyNetLoginCard';
import { CanopyNetSectionCard } from '@/components/canopynet/CanopyNetSectionCard';
import { CANOPYNET_ICON, CANOPYNET_LOGO } from '@/constants/canopynetBranding';
import { useCanopyNetData } from '@/hooks/useCanopyNetData';
import { useCanopyNetAuth } from '@/hooks/useCanopyNetAuth';
import { useResponsiveWindow } from '@/hooks/use-responsive-window';
import React from 'react';
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function CanopyNetScreen() {
  const responsive = useResponsiveWindow();
  const hPad = responsive.horizontalPadding;
  const { sections, groups, weather, loading, refreshing, lastLoadedAt, refresh } =
    useCanopyNetData();
  const auth = useCanopyNetAuth();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingHorizontal: hPad }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            colors={['#2E7D32']}
            tintColor="#2E7D32"
          />
        }
      >
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Image source={CANOPYNET_ICON} style={styles.heroLogo} resizeMode="contain" />
          </View>
          <View style={styles.heroText}>
            <Text style={styles.heroTitle}>CanopyNet IoT</Text>
            <Text style={styles.heroSubtitle}>
              Live farm sensors, workforce, and operations via CanopyNet API
            </Text>
          </View>
        </View>

        <CanopyNetLoginCard auth={auth} onAuthChange={refresh} />

        {weather && (
          <View style={styles.weatherCard}>
            <Text style={styles.weatherTitle}>Station Weather</Text>
            <Text style={styles.weatherDevice}>{weather.device || 'Weather node'}</Text>
            <View style={styles.weatherRow}>
              {weather.windSpeed ? (
                <Text style={styles.weatherStat}>Wind {weather.windSpeed}</Text>
              ) : null}
              {weather.windDirection ? (
                <Text style={styles.weatherStat}>Dir {weather.windDirection}</Text>
              ) : null}
              {weather.rainRate ? (
                <Text style={styles.weatherStat}>Rain {weather.rainRate}</Text>
              ) : null}
            </View>
          </View>
        )}

        {loading && sections.length === 0 ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color="#2E7D32" />
            <Text style={styles.loadingText}>Connecting to CanopyNet…</Text>
          </View>
        ) : (
          groups.map((group) => {
            const groupSections = sections.filter((s) => s.group === group);
            const okCount = groupSections.filter((s) => s.status === 'ok').length;
            return (
              <View key={group} style={styles.group}>
                <View style={styles.groupHeader}>
                  <Text style={styles.groupTitle}>{group}</Text>
                  <Text style={styles.groupMeta}>
                    {okCount}/{groupSections.length} live
                  </Text>
                </View>
                {groupSections.map((section) => (
                  <CanopyNetSectionCard key={section.key} section={section} />
                ))}
              </View>
            );
          })
        )}

        {lastLoadedAt ? (
          <Text style={styles.footer}>
            Last sync {new Date(lastLoadedAt).toLocaleTimeString()}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7F5',
  },
  scroll: {
    paddingBottom: 120,
    paddingTop: 8,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1B5E20',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  heroLogo: {
    width: 36,
    height: 36,
  },
  heroWordmark: {
    width: 160,
    height: 26,
  },
  heroText: {
    flex: 1,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  authBanner: {
    backgroundColor: '#FFF3E0',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FFE0B2',
  },
  authBannerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#E65100',
    marginBottom: 4,
  },
  authBannerText: {
    fontSize: 12,
    color: '#BF360C',
    lineHeight: 17,
  },
  weatherCard: {
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#C8E6C9',
  },
  weatherTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1B5E20',
  },
  weatherDevice: {
    fontSize: 12,
    color: '#388E3C',
    marginTop: 2,
    marginBottom: 8,
  },
  weatherRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  weatherStat: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2E7D32',
  },
  loadingWrap: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    marginTop: 12,
    color: '#616161',
    fontSize: 14,
  },
  group: {
    marginBottom: 20,
  },
  groupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  groupTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1B5E20',
  },
  groupMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: '#757575',
  },
  footer: {
    textAlign: 'center',
    fontSize: 11,
    color: '#9E9E9E',
    marginTop: 8,
  },
});
