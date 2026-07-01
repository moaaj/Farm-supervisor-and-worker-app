import { Tabs, useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Alert, Image, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AIChatButton } from '@/components/AIChatButton';
import { HapticTab } from '@/components/haptic-tab';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { BorderRadius, Colors } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useResponsiveWindow } from '@/hooks/use-responsive-window';

export default function TabLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const responsive = useResponsiveWindow();
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme];
  const { logout, user } = useAuth();

  const tabBarMetrics = useMemo(() => {
    const landscape = responsive.isLandscape;
    const baseHeight = Platform.OS === 'ios' ? 86 : 76;
    const height = landscape ? Math.round(baseHeight * 0.82) : baseHeight;
    const bottomLift = Math.max(insets.bottom, landscape ? 4 : 8) + (landscape ? 6 : 14);
    const sidePad = landscape ? 20 : 16;
    return {
      height,
      bottomLift,
      left: sidePad + insets.left,
      right: sidePad + insets.right,
    };
  }, [insets.bottom, insets.left, insets.right, responsive.isLandscape]);

  // Get user initials for fallback
  const getInitials = (name?: string) => {
    if (!name) return 'SU';
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  // Logout logic - works on both web and native
  const handleLogout = async () => {
    // On web, use window.confirm; on native, use Alert
    if (Platform.OS === 'web') {
      const confirmed = window.confirm('Are you sure you want to end your session?');
      if (confirmed) {
        await logout();
        router.replace('/login');
      }
    } else {
      Alert.alert(
        "Confirm Logout",
        "Are you sure you want to end your session?",
        [
          { text: "Cancel", style: "cancel" },
          { 
            text: "Logout", 
            style: "destructive", 
            onPress: async () => {
              await logout();
              router.replace('/login');
            }
          }
        ]
      );
    }
  };

  return (
    <View style={styles.container}>
      <Tabs
        screenOptions={{
          lazy: true,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.tabIconDefault,
          
          // Header settings
          headerShown: true,
          headerStyle: {
            backgroundColor: colors.card,
            height: Platform.OS === 'ios' ? 100 : 70,
            shadowOpacity: 0,
            elevation: 0,
            borderBottomWidth: 1,
            borderBottomColor: colors.borderLight,
          },
          headerTitleStyle: {
            fontWeight: '700',
            color: colors.text,
            fontSize: 18,
          },
          headerRight: () => (
            <View style={styles.headerRightContainer}>
              <TouchableOpacity 
                onPress={handleLogout}
                style={styles.logoutButton}
                activeOpacity={0.8}
              >
                <IconSymbol name="rectangle.portrait.and.arrow.right.fill" size={18} color="#FFFFFF" />
              </TouchableOpacity>
              <TouchableOpacity 
                onPress={() => router.push('/profile')}
                style={styles.profileButton}
                activeOpacity={0.8}
              >
                {user?.profileImage ? (
                  <Image 
                    source={{ uri: user.profileImage }} 
                    style={styles.profileImage}
                  />
                ) : (
                  <View style={styles.profilePlaceholder}>
                    <Text style={styles.profileInitials}>
                      {getInitials(user?.fullName || user?.name)}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          ),

          // Tab bar styling
          tabBarButton: HapticTab,
          tabBarShowLabel: true,
          tabBarItemStyle: {
            paddingTop: 4,
            paddingBottom: 4,
          },
          tabBarLabelStyle: {
            fontSize: 10,
            fontWeight: '600',
            marginBottom: Platform.OS === 'ios' ? 0 : 2,
          },
          tabBarIconStyle: {
            marginTop: 0,
          },
          tabBarStyle: {
            backgroundColor: colors.card,
            position: 'absolute',
            bottom: tabBarMetrics.bottomLift,
            left: tabBarMetrics.left,
            right: tabBarMetrics.right,
            height: tabBarMetrics.height,
            borderRadius: BorderRadius.xl,
            borderWidth: 1,
            borderColor: colors.borderLight,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.15,
            shadowRadius: 12,
            elevation: 8,
            paddingBottom:
              Platform.OS === 'ios'
                ? responsive.isLandscape
                  ? 10
                  : 18
                : responsive.isLandscape
                  ? 6
                  : 10,
            paddingTop: responsive.isLandscape ? 4 : 8,
            overflow: 'visible',
          },
        }}
      >
        {/* Dashboard */}
        <Tabs.Screen
          name="index"
          options={{
            title: 'Dashboard',
            headerShown: false,
            tabBarIcon: ({ color, focused }) => (
              <View
                style={[
                  styles.iconContainer,
                  focused && { backgroundColor: colors.primary, transform: [{ scale: 1.05 }] },
                ]}
              >
                <IconSymbol size={24} name="house.fill" color={focused ? '#FFFFFF' : color} />
              </View>
            ),
          }}
        />

        {/* CanopyNet IoT — second tab for visibility */}
        <Tabs.Screen
          name="canopynet"
          options={{
            title: 'IoT',
            headerShown: false,
            tabBarIcon: ({ color, focused }) => (
              <View
                style={[
                  styles.iconContainer,
                  focused && { backgroundColor: colors.primary, transform: [{ scale: 1.05 }] },
                ]}
              >
                <IconSymbol
                  size={22}
                  name="sensors"
                  color={focused ? '#FFFFFF' : color}
                />
              </View>
            ),
          }}
        />

        {/* Tasks */}
        <Tabs.Screen
          name="tasks"
          options={{
            title: 'Tasks',
            tabBarIcon: ({ color, focused }) => (
              <View
                style={[
                  styles.iconContainer,
                  focused && { backgroundColor: colors.primary, transform: [{ scale: 1.05 }] },
                ]}
              >
                <IconSymbol size={24} name="doc.text.fill" color={focused ? '#FFFFFF' : color} />
              </View>
            ),
          }}
        />

        {/* Workers */}
        <Tabs.Screen
          name="workers"
          options={{
            title: 'Workers',
            tabBarIcon: ({ color, focused }) => (
              <View
                style={[
                  styles.iconContainer,
                  focused && { backgroundColor: colors.primary, transform: [{ scale: 1.05 }] },
                ]}
              >
                <IconSymbol size={24} name="person.2.fill" color={focused ? '#FFFFFF' : color} />
              </View>
            ),
          }}
        />

        {/* Assets */}
        <Tabs.Screen
          name="assets"
          options={{
            title: 'Assets',
            tabBarIcon: ({ color, focused }) => (
              <View
                style={[
                  styles.iconContainer,
                  focused && { backgroundColor: colors.primary, transform: [{ scale: 1.05 }] },
                ]}
              >
                <IconSymbol size={24} name="wrench.and.screwdriver.fill" color={focused ? '#FFFFFF' : color} />
              </View>
            ),
          }}
        />

        {/* Areas */}
        <Tabs.Screen
          name="areas"
          options={{
            title: 'Areas',
            tabBarIcon: ({ color, focused }) => (
              <View
                style={[
                  styles.iconContainer,
                  focused && { backgroundColor: colors.primary, transform: [{ scale: 1.05 }] },
                ]}
              >
                <IconSymbol size={24} name="map.fill" color={focused ? '#FFFFFF' : color} />
              </View>
            ),
          }}
        />

        {/* Profile */}
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ color, focused }) => (
              <View
                style={[
                  styles.iconContainer,
                  focused && { backgroundColor: colors.primary, transform: [{ scale: 1.05 }] },
                ]}
              >
                <IconSymbol size={24} name="person.fill" color={focused ? '#FFFFFF' : color} />
              </View>
            ),
          }}
        />
      </Tabs>
      
      {/* AI Chat Floating Button */}
      <AIChatButton showTooltip={true} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  iconContainer: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  headerRightContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 16,
    gap: 8,
  },
  logoutButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E53935',
    borderRadius: 19,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  profileButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#2E7D32',
  },
  profilePlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#2E7D32',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#1B5E20',
  },
  profileInitials: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
