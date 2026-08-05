import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchAreas } from '@/services/areaService';
import { changePassword, updateProfile } from '@/services/profileService';
import { fetchTasks } from '@/services/taskService';
import { fetchWorkers } from '@/services/workerService';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ProfileScreen() {
  const { user, role, logout, updateUser, getToken, isLoading: authLoading } = useAuth();
  const isWorker = role === 'worker';
  const idLabel = isWorker ? 'Employee ID' : 'Supervisor ID';
  const router = useRouter();
  
  // Edit profile state
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [isPasswordModalVisible, setIsPasswordModalVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Notifications state
  const [notifications, setNotifications] = useState<any[]>([]);
  const [isNotificationModalVisible, setIsNotificationModalVisible] = useState(false);

  // Help, Terms, Privacy
  const [isHelpModalVisible, setIsHelpModalVisible] = useState(false);
  const [isTermsModalVisible, setIsTermsModalVisible] = useState(false);
  const [isPrivacyModalVisible, setIsPrivacyModalVisible] = useState(false);
  
  // Form states
  const [editForm, setEditForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    profileImage: '',
  });
  
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  // Profile stats state
  const [profileStats, setProfileStats] = useState({
    tasksToday: 0,
    workers: 0,
    areas: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);

  // Load profile stats — workers only see their own task count (no roster/area access)
  const loadProfileStats = useCallback(async () => {
    try {
      if (isWorker) {
        const tasksRes = await fetchTasks({});
        const tasksToday = tasksRes.success && tasksRes.data
          ? tasksRes.data.filter((t) => t.status === 'Pending' || t.status === 'In Progress').length
          : 0;
        setProfileStats({ tasksToday, workers: 0, areas: 0 });
        return;
      }

      const [tasksRes, workersRes, areasRes] = await Promise.all([
        fetchTasks({}),
        fetchWorkers(),
        fetchAreas(),
      ]);

      // Count tasks for today (Pending + In Progress)
      const tasksToday = tasksRes.success && tasksRes.data 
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

      setProfileStats({
        tasksToday,
        workers: totalWorkers,
        areas: totalAreas,
      });
    } catch (error) {
      console.error('Error loading profile stats:', error);
    } finally {
      setStatsLoading(false);
    }
  }, [isWorker]);

  // Load stats on mount
  useEffect(() => {
    loadProfileStats();
  }, [loadProfileStats]);

  // Convert blob/file URI to base64 data URL for backend persistence
  const uriToBase64DataUrl = async (uri: string): Promise<string> => {
    if (!uri || uri.startsWith('data:')) return uri;
    try {
      if (Platform.OS === 'web' && uri.startsWith('blob:')) {
        const res = await fetch(uri);
        const blob = await res.blob();
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      }
      if (uri.startsWith('file://')) {
        const base64 = await FileSystem.readAsStringAsync(uri, {
          encoding: 'base64',
        });
        return `data:image/jpeg;base64,${base64}`;
      }
    } catch (e) {
      console.warn('Could not convert URI to base64:', e);
    }
    return uri;
  };

  // Request permission for image picker
  const requestPermission = async () => {
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        showAlert('Permission Required', 'Please allow access to your photo library to change profile picture.');
        return false;
      }
    }
    return true;
  };

  // Pick image from gallery
  const pickImage = async () => {
    const hasPermission = await requestPermission();
    if (!hasPermission) return;

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: true,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        let imageUri: string;
        if (asset.base64) {
          imageUri = `data:image/jpeg;base64,${asset.base64}`;
        } else {
          imageUri = await uriToBase64DataUrl(asset.uri);
        }
        setEditForm((prev) => ({ ...prev, profileImage: imageUri }));
      }
    } catch (error) {
      console.error('Error picking image:', error);
      showAlert('Error', 'Failed to pick image. Please try again.');
    }
  };

  // Take photo with camera
  const takePhoto = async () => {
    if (Platform.OS === 'web') {
      showAlert('Not Available', 'Camera is not available on web. Please choose from gallery.');
      return;
    }

    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      showAlert('Permission Required', 'Please allow access to your camera to take a photo.');
      return;
    }

    try {
      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: true,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        let imageUri: string;
        if (asset.base64) {
          imageUri = `data:image/jpeg;base64,${asset.base64}`;
        } else {
          imageUri = await uriToBase64DataUrl(asset.uri);
        }
        setEditForm((prev) => ({ ...prev, profileImage: imageUri }));
      }
    } catch (error) {
      console.error('Error taking photo:', error);
      showAlert('Error', 'Failed to take photo. Please try again.');
    }
  };

  // Show image picker options
  const showImagePickerOptions = () => {
    if (Platform.OS === 'web') {
      pickImage();
    } else {
      Alert.alert(
        'Change Profile Picture',
        'Choose an option',
        [
          { text: 'Take Photo', onPress: takePhoto },
          { text: 'Choose from Gallery', onPress: pickImage },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
    }
  };

  //Notifications Part
  useEffect(() => {
  // Example: Fetch notifications from API
  const fetchNotifications = async () => {
    // Mock data
    const data = [
      { id: 1, message: 'Task A is due today', date: '2026-01-21' },
      { id: 2, message: 'New worker assigned to Area 5', date: '2026-01-20' },
    ];
    setNotifications(data);
  };

  fetchNotifications();
}, []);

//Notification Modal
const renderNotificationModal = () => (
  <Modal
    visible={isNotificationModalVisible}
    animationType="slide"
    presentationStyle="pageSheet"
    onRequestClose={() => setIsNotificationModalVisible(false)}
  >
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFE' }}>
      <View style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#E0E0E0',
      }}>
        <Text style={{ fontSize: 18, fontWeight: '700', color: '#1A237E' }}>Notifications</Text>
        <TouchableOpacity onPress={() => setIsNotificationModalVisible(false)}>
          <Text style={{ fontSize: 16, color: '#666' }}>Close</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={{ flex: 1, padding: 16 }}>
        {notifications.length === 0 ? (
          <Text style={{ textAlign: 'center', color: '#999', marginTop: 20 }}>
            No notifications
          </Text>
        ) : (
          notifications.map((notif) => (
            <View key={notif.id} style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 12,
              padding: 16,
              marginBottom: 12,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.05,
              shadowRadius: 4,
              elevation: 2,
            }}>
              <Text style={{ fontSize: 14, color: '#333', marginBottom: 4 }}>
                {notif.message}
              </Text>
              <Text style={{ fontSize: 12, color: '#999' }}>
                {notif.date}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  </Modal>
);

//Help Modal
const renderHelpModal = () => (
  <Modal
    visible={isHelpModalVisible}
    animationType="slide"
    presentationStyle="pageSheet"
    onRequestClose={() => setIsHelpModalVisible(false)}
  >
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFE' }}>
      <View style={styles.modalHeader}>
        <Text style={styles.modalTitle}>Help & Support</Text>
        <TouchableOpacity onPress={() => setIsHelpModalVisible(false)}>
          <Text style={{ fontSize: 16, color: '#666' }}>Close</Text>
        </TouchableOpacity>
      </View>
      <ScrollView style={{ flex: 1, padding: 16 }}>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          Welcome to the app! Here’s how to use it:
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 8 }}>
          1. View tasks by clicking the "Tasks" section in the bottom navigation.
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 8 }}>
          2. Manage workers and areas from your dashboard.
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 8 }}>
          3. Update your profile by clicking "Edit Profile" under Account Settings.
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 8 }}>
          4. Change your password for security in "Change Password".
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 8 }}>
          5. Check notifications regularly to stay updated with tasks and assignments.
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginTop: 12 }}>
          If you encounter any issues, contact support at support@example.com.
        </Text>
      </ScrollView>
    </SafeAreaView>
  </Modal>
);

//Terms Modal
const renderTermsModal = () => (
  <Modal
    visible={isTermsModalVisible}
    animationType="slide"
    presentationStyle="pageSheet"
    onRequestClose={() => setIsTermsModalVisible(false)}
  >
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFE' }}>
      <View style={styles.modalHeader}>
        <Text style={styles.modalTitle}>Terms of Service</Text>
        <TouchableOpacity onPress={() => setIsTermsModalVisible(false)}>
          <Text style={{ fontSize: 16, color: '#666' }}>Close</Text>
        </TouchableOpacity>
      </View>
      <ScrollView style={{ flex: 1, padding: 16 }}>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 8 }}>
          By using this app, you agree to the following terms:
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 8 }}>
          1. You will use the app only for its intended purpose and not misuse it.
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 8 }}>
          2. Your account is personal and you must keep your login credentials confidential.
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 8 }}>
          3. Supervisors are responsible for updating task status and worker assignments accurately.
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 8 }}>
          4. We reserve the right to suspend accounts for violating the terms.
        </Text>
        <Text style={{ fontSize: 14, color: '#333', marginTop: 12 }}>
          For more information, contact support@example.com.
        </Text>
      </ScrollView>
    </SafeAreaView>
  </Modal>
);

//Privacy Modal
const renderPrivacyModal = () => (
  <Modal
    visible={isPrivacyModalVisible}
    animationType="slide"
    presentationStyle="pageSheet"
    onRequestClose={() => setIsPrivacyModalVisible(false)}
  >
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFE' }}>
      <View style={styles.modalHeader}>
        <Text style={styles.modalTitle}>Privacy Policy</Text>
        <TouchableOpacity onPress={() => setIsPrivacyModalVisible(false)}>
          <Text style={{ fontSize: 16, color: '#666' }}>Close</Text>
        </TouchableOpacity>
      </View>
      <ScrollView style={{ flex: 1, padding: 16 }}>
        
        {/* Introduction */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>Introduction</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          We value your privacy and are committed to protecting your personal information. This Privacy Policy explains how we collect, use, and safeguard your data when you use our app.
        </Text>

        {/* Information Collected */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>Information Collected</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          We collect personal information such as your name, email, phone number, and address to provide a personalized experience. We also gather non-personal information including device type, browser type, IP address, and usage data to improve app performance. Additionally, cookies and other tracking technologies may be used to enhance your experience and understand usage patterns.
        </Text>

        {/* How Information is Used */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>How Information is Used</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          Your information helps us provide and improve our services. We may use your data to communicate important updates, respond to support requests, or send notifications. In some cases, information may also be used for marketing or analytics purposes. We also use data as necessary to comply with legal obligations.
        </Text>

        {/* How Information is Shared */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>How Information is Shared</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          We do not sell your personal information. However, we may share data with trusted third-party service providers such as payment processors or analytics platforms to help operate the app. Your information may also be disclosed when required by law or in connection with business transfers like mergers or acquisitions.
        </Text>

        {/* Data Security */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>Data Security</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          We implement appropriate technical and organizational measures to protect your information, including encryption and secure servers. While we strive to protect your data, no system is completely secure, and we cannot guarantee absolute security.
        </Text>

        {/* User Rights */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>User Rights</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          You have the right to access, correct, or request deletion of your personal information. You can also opt out of marketing communications. Additionally, you may exercise rights provided under applicable data protection laws such as GDPR or PDPA.
        </Text>

        {/* Retention Period */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>Data Retention</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          We retain your personal data only for as long as necessary to fulfill the purposes outlined in this Privacy Policy. Outdated or unnecessary data is securely deleted or anonymized.
        </Text>

        {/* Cookies / Tracking */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>Cookies & Tracking</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          Cookies and similar technologies are used to improve your experience and understand app usage. You can choose to disable cookies in your browser or device settings, though some features may not function properly without them.
        </Text>

        {/* Children’s Privacy */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>Children’s Privacy</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          Our app is not intended for children under 13. We do not knowingly collect personal information from minors. If we learn that we have collected data from a child without consent, we will delete it promptly.
        </Text>

        {/* Changes to Policy */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>Changes to Privacy Policy</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          We may update this Privacy Policy from time to time. Users will be notified of any significant changes, and the effective date will be updated accordingly.
        </Text>

        {/* Contact Information */}
        <Text style={{ fontWeight: '600', fontSize: 16, marginBottom: 6 }}>Contact Us</Text>
        <Text style={{ fontSize: 14, color: '#333', marginBottom: 12 }}>
          If you have any questions or concerns about your privacy or this policy, please contact us at privacy@example.com.
        </Text>

      </ScrollView>
    </SafeAreaView>
  </Modal>
);


  // Initialize form with user data
  useEffect(() => {
    if (user) {
      setEditForm({
        fullName: user.fullName || user.name || '',
        email: user.email || '',
        phone: user.phone || '',
        profileImage: user.profileImage || '',
      });
    }
  }, [user]);

  const handleLogout = () => {
    const performLogout = async () => {
      try {
        await logout();
        router.replace('/login');
      } catch (error) {
        showAlert('Error', 'Failed to logout. Please try again.');
      }
    };

    if (Platform.OS === 'web') {
      if (window.confirm('Are you sure you want to logout?')) {
        performLogout();
      }
    } else {
      Alert.alert(
        'Logout',
        'Are you sure you want to logout?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Logout', style: 'destructive', onPress: performLogout },
        ]
      );
    }
  };

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}: ${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handleSaveProfile = async () => {
    if (!editForm.fullName.trim()) {
      showAlert('Error', 'Full name is required');
      return;
    }

    if (!editForm.email.trim() || !editForm.email.includes('@')) {
      showAlert('Error', 'Please enter a valid email');
      return;
    }

    setIsLoading(true);
    try {
      const token = await getToken();
      const userId = user?.id || 1;
      
      // Update locally first for immediate feedback
      const updatedUserData = {
        id: userId,
        fullName: editForm.fullName.trim(),
        name: editForm.fullName.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim(),
        profileImage: editForm.profileImage,
        username: user?.username,
        supervisorId: user?.supervisorId,
        status: user?.status,
      };


      // Try API update
      if (token) {
        try {
          const response = await updateProfile({
            id: userId,
            fullName: editForm.fullName.trim(),
            email: editForm.email.trim(),
            phone: editForm.phone.trim(),
            profileImage: editForm.profileImage,
          }, token);

          if (response.success && response.user) {
            await updateUser({
              ...response.user,
              name: response.user.fullName,
              profileImage: editForm.profileImage,
            });
            setIsEditModalVisible(false);
            showAlert('Success', 'Profile updated successfully');
            return;
          }
        } catch (apiError) {
          // Fall through to local save below.
        }
      }

      // Fallback: Save locally even if API fails
      await updateUser(updatedUserData);
      setIsEditModalVisible(false);
      showAlert('Success', 'Profile updated locally');
    } catch (error) {
      console.error('Profile update error:', error);
      showAlert('Error', 'Failed to update profile');
    } finally {
      setIsLoading(false);
    }
  };

  const handleChangePassword = async () => {
    if (!passwordForm.currentPassword) {
      showAlert('Error', 'Current password is required');
      return;
    }

    if (passwordForm.newPassword.length < 6) {
      showAlert('Error', 'New password must be at least 6 characters');
      return;
    }

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      showAlert('Error', 'Passwords do not match');
      return;
    }

    setIsLoading(true);
    try {
      const token = await getToken();
      const userId = user?.id;
      
      if (!token) {
        showAlert('Error', 'Please login again');
        return;
      }

      const response = await changePassword({
        id: userId || 1,
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      }, token);

      if (response.success) {
        setIsPasswordModalVisible(false);
        setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        showAlert('Success', 'Password changed successfully');
      } else {
        showAlert('Error', response.message || 'Failed to change password');
      }
    } catch (error) {
      showAlert('Error', 'Failed to change password');
    } finally {
      setIsLoading(false);
    }
  };

  const ProfileItem = ({ 
    icon, 
    title, 
    value, 
    onPress, 
    showArrow = false,
    isDestructive = false 
  }: {
    icon: any;
    title: string;
    value?: string;
    onPress?: () => void;
    showArrow?: boolean;
    isDestructive?: boolean;
  }) => (
    <TouchableOpacity 
      style={styles.profileItem} 
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={onPress ? 0.7 : 1}
    >
      <View style={styles.profileItemLeft}>
        <View style={[styles.iconContainer, isDestructive && styles.iconContainerDestructive]}>
          <IconSymbol 
            name={icon} 
            size={20} 
            color={isDestructive ? '#FFFFFF' : '#2E7D32'} 
          />
        </View>
        <View style={styles.profileItemText}>
          <Text style={[styles.profileItemTitle, isDestructive && styles.profileItemTitleDestructive]}>
            {title}
          </Text>
          {value && (
            <Text style={styles.profileItemValue} numberOfLines={1}>{value}</Text>
          )}
        </View>
      </View>
      {showArrow && (
        <IconSymbol 
          name="chevron.right" 
          size={16} 
          color={Colors.light.tabIconDefault} 
        />
      )}
    </TouchableOpacity>
  );

  const renderEditModal = () => (
    <Modal
      visible={isEditModalVisible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setIsEditModalVisible(false)}
    >
      <SafeAreaView style={styles.modalContainer}>
        <View style={styles.modalHeader}>
          <TouchableOpacity onPress={() => setIsEditModalVisible(false)}>
            <Text style={styles.modalCancel}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.modalTitle}>Edit Profile</Text>
          <TouchableOpacity onPress={handleSaveProfile} disabled={isLoading}>
            {isLoading ? (
              <ActivityIndicator size="small" color="#2E7D32" />
            ) : (
              <Text style={styles.modalSave}>Save</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.modalContent}>
          {/* Profile Picture Section */}
          <View style={styles.avatarEditSection}>
            <TouchableOpacity 
              style={styles.avatarEditContainer}
              onPress={showImagePickerOptions}
              activeOpacity={0.8}
            >
              {editForm.profileImage ? (
                <Image source={{ uri: editForm.profileImage }} style={styles.avatarImage} />
              ) : (
                <IconSymbol name="person.fill" size={60} color="#2E7D32" />
              )}
              <View style={styles.cameraOverlay}>
                <IconSymbol name="camera.fill" size={24} color="#FFFFFF" />
              </View>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.changePhotoButton}
              onPress={showImagePickerOptions}
            >
              <IconSymbol name="photo.fill" size={16} color="#2E7D32" />
              <Text style={styles.changePhotoText}>Change Photo</Text>
            </TouchableOpacity>
            {editForm.profileImage && (
              <TouchableOpacity 
                style={styles.removePhotoButton}
                onPress={() => setEditForm({ ...editForm, profileImage: '' })}
              >
                <Text style={styles.removePhotoText}>Remove Photo</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Full Name *</Text>
            <TextInput
              style={styles.formInput}
              value={editForm.fullName}
              onChangeText={(text) => setEditForm({ ...editForm, fullName: text })}
              placeholder="Enter your full name"
              placeholderTextColor="#999"
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Email *</Text>
            <TextInput
              style={styles.formInput}
              value={editForm.email}
              onChangeText={(text) => setEditForm({ ...editForm, email: text })}
              placeholder="Enter your email"
              placeholderTextColor="#999"
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Phone Number</Text>
            <TextInput
              style={styles.formInput}
              value={editForm.phone}
              onChangeText={(text) => setEditForm({ ...editForm, phone: text })}
              placeholder="Enter your phone number"
              placeholderTextColor="#999"
              keyboardType="phone-pad"
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Username</Text>
            <TextInput
              style={[styles.formInput, styles.formInputDisabled]}
              value={user?.username || ''}
              editable={false}
            />
            <Text style={styles.formHint}>Username cannot be changed</Text>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>{idLabel}</Text>
            <TextInput
              style={[styles.formInput, styles.formInputDisabled]}
              value={user?.supervisorId || ''}
              editable={false}
            />
            <Text style={styles.formHint}>{idLabel} cannot be changed</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );

  const renderPasswordModal = () => (
    <Modal
      visible={isPasswordModalVisible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setIsPasswordModalVisible(false)}
    >
      <SafeAreaView style={styles.modalContainer}>
        <View style={styles.modalHeader}>
          <TouchableOpacity onPress={() => {
            setIsPasswordModalVisible(false);
            setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
          }}>
            <Text style={styles.modalCancel}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.modalTitle}>Change Password</Text>
          <TouchableOpacity onPress={handleChangePassword} disabled={isLoading}>
            {isLoading ? (
              <ActivityIndicator size="small" color="#2E7D32" />
            ) : (
              <Text style={styles.modalSave}>Save</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.modalContent}>
          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Current Password *</Text>
            <TextInput
              style={styles.formInput}
              value={passwordForm.currentPassword}
              onChangeText={(text) => setPasswordForm({ ...passwordForm, currentPassword: text })}
              placeholder="Enter current password"
              placeholderTextColor="#999"
              secureTextEntry
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>New Password *</Text>
            <TextInput
              style={styles.formInput}
              value={passwordForm.newPassword}
              onChangeText={(text) => setPasswordForm({ ...passwordForm, newPassword: text })}
              placeholder="Enter new password (min 6 characters)"
              placeholderTextColor="#999"
              secureTextEntry
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Confirm New Password *</Text>
            <TextInput
              style={styles.formInput}
              value={passwordForm.confirmPassword}
              onChangeText={(text) => setPasswordForm({ ...passwordForm, confirmPassword: text })}
              placeholder="Confirm new password"
              placeholderTextColor="#999"
              secureTextEntry
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Header with Profile Card */}
        <View style={styles.header}>
          <View style={styles.headerBackground} />

          <View style={styles.profileCard}>
            <TouchableOpacity 
              style={styles.avatarContainer}
              onPress={() => setIsEditModalVisible(true)}
              activeOpacity={0.8}
            >
              {user?.profileImage ? (
                <Image source={{ uri: user.profileImage }} style={styles.headerAvatar} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Text style={styles.avatarEmoji}>👨‍🌾</Text>
                </View>
              )}
              <View style={styles.editBadge}>
                <IconSymbol name="pencil" size={12} color="#FFFFFF" />
              </View>
            </TouchableOpacity>

              <View style={styles.profileTextContainer}>
  <Text style={styles.userName}>
    {user?.fullName || user?.name || 'Supervisor'}
  </Text>

  <Text style={styles.supervisorIdTextClean}>
    {idLabel}: {user?.supervisorId || (isWorker ? 'WRK-001' : 'SUP-001')}
  </Text>
</View>

          </View>
        </View>

        {/* Quick Stats */}
        <View style={styles.statsContainer}>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>
              {statsLoading ? '-' : profileStats.tasksToday}
            </Text>
            <Text style={styles.statLabel}>{isWorker ? 'My Tasks' : 'Tasks Today'}</Text>
          </View>
          {!isWorker && (
            <>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statValue}>
                  {statsLoading ? '-' : profileStats.workers}
                </Text>
                <Text style={styles.statLabel}>Workers</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statValue}>
                  {statsLoading ? '-' : profileStats.areas}
                </Text>
                <Text style={styles.statLabel}>Areas</Text>
              </View>
            </>
          )}
        </View>

        {/* Profile Information */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Profile Information</Text>
          <View style={styles.card}>
            <ProfileItem
              icon="person.fill"
              title="Full Name"
              value={user?.fullName || user?.name || 'Not available'}
            />
            <ProfileItem
              icon="envelope.fill"
              title="Email"
              value={user?.email || 'Not available'}
            />
            <ProfileItem
              icon="number"
              title={idLabel}
              value={user?.supervisorId || (isWorker ? 'WRK-001' : 'SUP-001')}
            />
            <ProfileItem
              icon="phone.fill"
              title="Phone"
              value={user?.phone || 'Not set'}
            />
            <ProfileItem
              icon="at"
              title="Username"
              value={user?.username || 'Not available'}
            />
          </View>
        </View>

        {/* Account Settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account Settings</Text>
          <View style={styles.card}>
            <ProfileItem
              icon="pencil"
              title="Edit Profile"
              onPress={() => setIsEditModalVisible(true)}
              showArrow
            />
            <ProfileItem
              icon="lock.fill"
              title="Change Password"
              onPress={() => setIsPasswordModalVisible(true)}
              showArrow
            />
            <ProfileItem
              icon="bell.fill"
              title="Notifications"
              onPress={() => setIsNotificationModalVisible(true)} // open the modal
              showArrow
            />
          </View>
        </View>

        {/* App Information */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>App Information</Text>
          <View style={styles.card}>
            <ProfileItem
              icon="info.circle.fill"
              title="Version"
              value="1.0.0"
            />
            <ProfileItem
            icon="questionmark.circle.fill"
            title="Help & Support"
            onPress={() => setIsHelpModalVisible(true)}
            showArrow
            />
            <ProfileItem
              icon="doc.text.fill"
              title="Terms of Service"
              onPress={() => setIsTermsModalVisible(true)}
              showArrow
            />
            <ProfileItem
              icon="hand.raised.fill"
              title="Privacy Policy"
              onPress={() => setIsPrivacyModalVisible(true)}
              showArrow
            />
          </View>
        </View>

        {/* Logout */}
        <View style={styles.section}>
          <View style={styles.card}>
            <ProfileItem
              icon="rectangle.portrait.and.arrow.right.fill"
              title="Logout"
              onPress={handleLogout}
              isDestructive
            />
          </View>
        </View>

        {/* Bottom Spacing */}
        <View style={styles.bottomSpacing} />
      </ScrollView>

      {/* Modals */}
      {renderEditModal()}
      {renderPasswordModal()}
      {renderNotificationModal()}
      {renderHelpModal()}
      {renderTermsModal()}
      {renderPrivacyModal()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFE',
  },
  scrollView: {
    flex: 1,
  },
  header: {
    position: 'relative',
    paddingBottom: 20,
  },
  headerBackground: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 180,
    backgroundColor: '#2E7D32',
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  profileCard: {
    alignItems: 'center',
    paddingTop: 40,
    paddingHorizontal: 24,
  },
  avatarContainer: {
    marginBottom: 16,
    position: 'relative',
  },
  headerAvatar: {
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 4,
    borderColor: '#FFFFFF',
  },
  avatarPlaceholder: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
  },
  avatarEmoji: {
    fontSize: 50,
  },
  editBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FF9800',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  userName: {
  fontSize: 26,
  fontWeight: 'bold',
  color: '#000000',   // black
  marginBottom: 4,
  textAlign: 'center' // center text
  },
  userRole: {
    fontSize: 16,
    color: 'rgba(255,255,255,0.9)',
    marginBottom: 12,
  },
  supervisorIdBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 6,
    marginBottom: 16,
  },
  supervisorIdText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  editProfileButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#FF9800',
    borderRadius: 25,
    gap: 8,
    shadowColor: '#FF9800',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  editProfileText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  statsContainer: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 24,
    marginTop: 8,
    borderRadius: 16,
    paddingVertical: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#2E7D32',
  },
  statLabel: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
  statDivider: {
    width: 1,
    height: 40,
    backgroundColor: '#E0E0E0',
  },
  section: {
    marginTop: 24,
    paddingHorizontal: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1A237E',
    marginBottom: 12,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  profileItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  profileItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  iconContainer: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#E8F5E9',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  iconContainerDestructive: {
    backgroundColor: '#F44336',
  },
  profileItemText: {
    flex: 1,
  },
  profileItemTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333333',
  },
  profileItemTitleDestructive: {
    color: '#F44336',
  },
  profileItemValue: {
    fontSize: 14,
    color: '#666666',
    marginTop: 3,
  },
  bottomSpacing: {
    height: 100,
  },
  // Modal styles
  modalContainer: {
    flex: 1,
    backgroundColor: '#F8FAFE',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1A237E',
  },
  modalCancel: {
    fontSize: 16,
    color: '#666666',
  },
  modalSave: {
    fontSize: 16,
    fontWeight: '700',
    color: '#2E7D32',
  },
  modalContent: {
    flex: 1,
    padding: 24,
  },
  avatarEditSection: {
    alignItems: 'center',
    marginBottom: 24,
  },
  avatarEditContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#E8F5E9',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  avatarImage: {
    width: 120,
    height: 120,
    borderRadius: 60,
  },
  cameraOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 40,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  changePhotoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#E8F5E9',
    borderRadius: 20,
    gap: 6,
  },
  changePhotoText: {
    color: '#2E7D32',
    fontSize: 14,
    fontWeight: '600',
  },
  removePhotoButton: {
    marginTop: 8,
    paddingVertical: 4,
  },
  removePhotoText: {
    color: '#F44336',
    fontSize: 14,
  },
  formGroup: {
    marginBottom: 20,
  },
  formLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333333',
    marginBottom: 8,
  },
  formInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#333333',
    borderWidth: 2,
    borderColor: '#E0E0E0',
  },
  formInputDisabled: {
    backgroundColor: '#F5F5F5',
    color: '#999999',
  },
  formHint: {
    fontSize: 12,
    color: '#999999',
    marginTop: 4,
  },
  profileTextContainer: {
  alignItems: 'center',
  justifyContent: 'center',
  marginTop: 38,
},

supervisorIdTextClean: {
  fontSize: 14,
  color: '#555555',
  marginTop: 6,
  textAlign: 'center',
},
profileImageContainer: {
  marginBottom: 6, // was probably 8 or more
},
});
