import { Tabs, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useState } from 'react';
import { Alert, Image, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { HapticTab } from '@/components/HapticTab';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { BorderRadius, Colors } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function TabLayout() {
  const router = useRouter();
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme];
  const { user, logout, updateAvatar } = useAuth();
  const [profileModalVisible, setProfileModalVisible] = useState(false);

  // Logout confirmation logic
  const handleLogout = () => {
    if (Platform.OS === 'web') {
      if (confirm('Are you sure you want to logout?')) {
        logout();
        router.replace('/(auth)');
      }
    } else {
      Alert.alert(
        "Confirm Logout",
        "Are you sure you want to logout?",
        [
          { text: "Cancel", style: "cancel" },
          { 
            text: "Logout", 
            style: "destructive", 
            onPress: async () => {
              await logout();
              router.replace('/(auth)');
            }
          }
        ]
      );
    }
  };

  // Change Profile Picture from Gallery
  const handleChangeProfilePicture = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Please allow access to your photo library to change your profile picture.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      await updateAvatar(result.assets[0].uri);
      setProfileModalVisible(false);
      
      if (Platform.OS !== 'web') {
        Alert.alert('Success', 'Profile picture updated!');
      }
    }
  };

  // Take Photo for Profile
  const handleTakePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Please allow access to your camera to take a profile picture.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      await updateAvatar(result.assets[0].uri);
      setProfileModalVisible(false);
      
      if (Platform.OS !== 'web') {
        Alert.alert('Success', 'Profile picture updated!');
      }
    }
  };

  const renderTabIcon = useCallback(
    (name: React.ComponentProps<typeof IconSymbol>['name']) =>
      // eslint-disable-next-line react/display-name
      ({ color, focused }: { color: string; focused: boolean }) => (
        <View style={[styles.iconContainer, focused && styles.activeIconContainer]}>
          <IconSymbol size={20} name={name} color={focused ? '#FFFFFF' : color} />
        </View>
      ),
    [],
  );

  // Profile Picture Component for Header
  const ProfilePicture = () => (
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
        <View style={[styles.avatarPlaceholder, { backgroundColor: colors.primary }]}>
          <Text style={styles.avatarInitial}>
            {user?.name?.charAt(0)?.toUpperCase() || 'U'}
          </Text>
        </View>
      )}
      <View style={styles.editBadge}>
        <IconSymbol name="pencil" size={8} color="#FFF" />
      </View>
    </TouchableOpacity>
  );

  // Profile Modal Component
  const ProfileModal = () => (
    <Modal
      animationType="slide"
      transparent={true}
      visible={profileModalVisible}
      onRequestClose={() => setProfileModalVisible(false)}
    >
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
          <Text style={[styles.modalTitle, { color: colors.text }]}>Change Profile Picture</Text>
          
          {/* Current Avatar Preview */}
          <View style={styles.avatarPreview}>
            {user?.avatar_url ? (
              <Image 
                source={{ uri: user.avatar_url }} 
                style={styles.previewImage}
              />
            ) : (
              <View style={[styles.previewPlaceholder, { backgroundColor: colors.primary }]}>
                <Text style={styles.previewInitial}>
                  {user?.name?.charAt(0)?.toUpperCase() || 'U'}
                </Text>
              </View>
            )}
            <Text style={[styles.previewName, { color: colors.text }]}>{user?.name}</Text>
            <Text style={[styles.previewEmail, { color: colors.textMuted }]}>{user?.email}</Text>
          </View>

          {/* Options */}
          <TouchableOpacity 
            style={[styles.modalOption, { backgroundColor: colors.primary }]}
            onPress={handleChangeProfilePicture}
          >
            <IconSymbol name="photo.fill" size={20} color="#FFF" />
            <Text style={styles.modalOptionText}>Choose from Gallery</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.modalOption, { backgroundColor: '#00C853' }]}
            onPress={handleTakePhoto}
          >
            <IconSymbol name="camera.fill" size={20} color="#FFF" />
            <Text style={styles.modalOptionText}>Take a Photo</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.modalCancel, { borderColor: colors.textMuted }]}
            onPress={() => setProfileModalVisible(false)}
          >
            <Text style={[styles.modalCancelText, { color: colors.textMuted }]}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  return (
    <>
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: colors.primary, 
          tabBarInactiveTintColor: colors.tabIconDefault,
          
          // Header settings
          headerShown: true, 
          headerStyle: {
            backgroundColor: colors.card,
            height: Platform.OS === 'ios' ? 92 : 64,
            shadowOpacity: 0,
            elevation: 0,
            borderBottomWidth: 1,
            borderBottomColor: '#E0E0E0',
          },
          headerTitleStyle: {
            fontWeight: '900',
            color: colors.text,
          },
          // User info with profile picture and logout button
          headerRight: () => (
            <View style={styles.headerRight}>
              {user && (
                <View style={styles.userInfo}>
                  <Text style={[styles.userName, { color: colors.text }]} numberOfLines={1}>
                    {user.name}
                  </Text>
                  <Text style={[styles.userRole, { color: colors.textMuted }]}>
                    {user.role === 'supervisor' ? '👔 Supervisor' : '👷 Worker'}
                  </Text>
                </View>
              )}
              <ProfilePicture />
              <TouchableOpacity 
                onPress={handleLogout}
                style={styles.logoutButton}
                activeOpacity={0.85}
              >
                <IconSymbol name="rectangle.portrait.and.arrow.right" size={16} color="#FFF" />
              </TouchableOpacity>
            </View>
          ),

          // Tab bar styling
          tabBarButton: HapticTab,
          tabBarShowLabel: true,
          tabBarLabelStyle: {
              fontSize: 9,
              fontWeight: '700',
              marginBottom: Platform.OS === 'ios' ? 5 : 3,
              marginTop: 1,
          },
          tabBarItemStyle: {
            flex: 1,
            minWidth: 0, 
            paddingHorizontal: 1,
            paddingVertical: 4,
          },
          
          tabBarStyle: {
            backgroundColor: colors.card,
            position: 'absolute',
            bottom: Platform.OS === 'ios' ? 16 : 12,
            left: 10,
            right: 10,
            height: Platform.OS === 'ios' ? 82 : 68,
            borderRadius: BorderRadius.xl,
            borderWidth: 1.5,
            borderColor: '#000000',
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.2,
            shadowRadius: 8,
            elevation: 6,
            paddingTop: 4,
            paddingBottom: Platform.OS === 'ios' ? 12 : 8,
            overflow: 'hidden',
          },
        }}
      >
        {/* 1. HOME SCREEN */}
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            headerShown: false, 
            headerRight: () => null,
            tabBarIcon: renderTabIcon('house.fill'),
          }}
        />

        {/* 2. TASKS SCREEN */}
        <Tabs.Screen
          name="tasks"
          options={{
            title: 'Tasks',
            tabBarIcon: renderTabIcon('checklist'),
          }}
        />

        {/* 3. UPLOAD SCREEN */}
        <Tabs.Screen
          name="upload"
          options={{
            title: 'Upload',
            tabBarIcon: renderTabIcon('camera.fill'),
          }}
        />

        {/* 4. MAP SCREEN */}
        <Tabs.Screen
          name="map"
          options={{
            title: 'Map',
            tabBarIcon: renderTabIcon('map.fill'),
          }}
        />

        {/* 5. AI CHAT SCREEN */}
        <Tabs.Screen
          name="chat"
          options={{
            title: 'AI Chat',
            tabBarIcon: renderTabIcon('brain.head.profile'),
          }}
        />
      </Tabs>

      {/* Profile Picture Change Modal - Available on all screens */}
      <ProfileModal />
    </>
  );
}

const styles = StyleSheet.create({
  iconContainer: {
    width: 26,
    height: 26,
    padding: 2,
    borderRadius: BorderRadius.md, 
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeIconContainer: {
    backgroundColor: Colors.light.primary, 
    transform: [{ scale: 1.02 }],
    borderWidth: 1,
    borderColor: '#000',
    borderRadius: BorderRadius.md, 
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 10,
    gap: 8,
  },
  userInfo: {
    alignItems: 'flex-end',
    maxWidth: 86,
  },
  userName: {
    fontSize: 11,
    fontWeight: '700',
  },
  userRole: {
    fontSize: 9,
  },
  logoutButton: {
    backgroundColor: '#e94560',
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#000',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Avatar styles
  avatarContainer: {
    position: 'relative',
  },
  avatarImage: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#00D9FF',
  },
  avatarPlaceholder: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#000',
  },
  avatarInitial: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFF',
  },
  editBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#e94560',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FFF',
  },

  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 20,
  },
  avatarPreview: {
    alignItems: 'center',
    marginBottom: 24,
  },
  previewImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 3,
    borderColor: '#00D9FF',
    marginBottom: 12,
  },
  previewPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  previewInitial: {
    fontSize: 40,
    fontWeight: '700',
    color: '#FFF',
  },
  previewName: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 4,
  },
  previewEmail: {
    fontSize: 14,
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    gap: 10,
  },
  modalOptionText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
  },
  modalCancel: {
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
  },
  modalCancelText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
