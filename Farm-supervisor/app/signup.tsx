import { IconSymbol } from '@/components/ui/icon-symbol';
import { CANOPYNET_ICON, CANOPYNET_LOGO } from '@/constants/canopynetBranding';
import { useResponsiveWindow } from '@/hooks/use-responsive-window';
import { signup } from '@/services/authService';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

type FieldKey =
  | 'fullName'
  | 'email'
  | 'username'
  | 'password'
  | 'confirmPassword'
  | 'supervisorId';

type SignupRole = 'admin' | 'worker';

export default function SignupScreen() {
  const responsive = useResponsiveWindow();
  const maxForm = Math.min(responsive.width, responsive.contentMaxWidth);
  const cardWidth = maxForm > 500 ? 420 : maxForm > 400 ? 380 : maxForm * 0.92;

  const [role, setRole] = useState<SignupRole>('admin');
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    username: '',
    password: '',
    confirmPassword: '',
    supervisorId: '',
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isFormValid, setIsFormValid] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const submitLockRef = useRef(false);

  const router = useRouter();

  useEffect(() => {
    const { fullName, email, username, password, confirmPassword, supervisorId } = formData;
    const hasIdentifier = username.trim().length >= 1 || supervisorId.trim().length >= 1;
    setIsFormValid(
      fullName.trim().length >= 1 &&
        email.trim().length >= 1 &&
        hasIdentifier &&
        password.length >= 1 &&
        confirmPassword.length >= 1 &&
        password === confirmPassword,
    );
  }, [formData]);

  const handleInputChange = (field: FieldKey, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errorMessage) setErrorMessage('');
  };

  const passwordsMismatch =
    formData.confirmPassword.length > 0 && formData.password !== formData.confirmPassword;

  const handleSignup = async () => {
    if (submitLockRef.current || isLoading) return;
    setErrorMessage('');
    setSuccessMessage('');

    if (!formData.fullName.trim()) return setErrorMessage('Full name is required.');
    if (!formData.email.trim()) return setErrorMessage('Email is required.');
    if (!formData.username.trim() && !formData.supervisorId.trim())
      return setErrorMessage('Enter a username or supervisor ID.');
    if (!formData.password) return setErrorMessage('Password is required.');
    if (formData.password !== formData.confirmPassword)
      return setErrorMessage('Passwords do not match.');

    submitLockRef.current = true;
    setIsLoading(true);
    try {
      const normalizedSupervisorId = formData.supervisorId.trim();
      const normalizedUsername = formData.username.trim() || normalizedSupervisorId;
      const response = await signup({
        fullName: formData.fullName.trim(),
        email: formData.email.trim(),
        username: normalizedUsername,
        password: formData.password,
        supervisorId: normalizedSupervisorId,
        role: role === 'admin' ? 'supervisor' : 'worker',
      });

      if (response.success) {
        setSuccessMessage('Account created! Redirecting to login…');
        setTimeout(() => router.replace('/login'), 900);
      } else {
        setErrorMessage(response.message || 'Failed to create account.');
      }
    } catch {
      // Service already handles network errors, but guard anyway.
      setErrorMessage('Failed to create account. Please try again.');
    } finally {
      setIsLoading(false);
      submitLockRef.current = false;
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style="light" />

      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <LinearGradient
          colors={['#2E7D32', '#1B5E20']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.logoBadge}>
            <Image source={CANOPYNET_ICON} style={styles.logoImg} resizeMode="contain" />
          </View>
          <Text style={styles.heroTitle}>Create Account</Text>
          <Text style={styles.heroSubtitle}>Join Farm Supervisor with CanopyNet</Text>
        </LinearGradient>

        {/* Card */}
        <View style={[styles.card, { width: cardWidth }]}>
          <Text style={styles.cardTitle}>Get started</Text>
          <Text style={styles.cardSubtitle}>Fill in your details</Text>

          {/* Role toggle */}
          <View style={styles.roleToggle}>
            <TouchableOpacity
              style={[styles.roleToggleBtn, role === 'admin' && styles.roleToggleBtnActive]}
              onPress={() => setRole('admin')}
              activeOpacity={0.9}
            >
              <Text
                style={[styles.roleToggleText, role === 'admin' && styles.roleToggleTextActive]}
              >
                Admin / Manager
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.roleToggleBtn, role === 'worker' && styles.roleToggleBtnActive]}
              onPress={() => setRole('worker')}
              activeOpacity={0.9}
            >
              <Text
                style={[styles.roleToggleText, role === 'worker' && styles.roleToggleTextActive]}
              >
                Worker
              </Text>
            </TouchableOpacity>
          </View>

          {errorMessage ? (
            <View style={styles.errorBox}>
              <IconSymbol name="exclamationmark.triangle.fill" size={16} color="#C62828" />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}
          {successMessage ? (
            <View style={styles.successBox}>
              <IconSymbol name="checkmark.circle.fill" size={16} color="#2E7D32" />
              <Text style={styles.successText}>{successMessage}</Text>
            </View>
          ) : null}

          <View style={styles.inputRow}>
            <IconSymbol name="person.fill" size={18} color="#2E7D32" />
            <TextInput
              style={styles.input}
              value={formData.fullName}
              onChangeText={(t) => handleInputChange('fullName', t)}
              placeholder="Full Name"
              placeholderTextColor="#9E9E9E"
              autoCapitalize="words"
              editable={!isLoading}
            />
          </View>

          <View style={styles.inputRow}>
            <IconSymbol name="envelope.fill" size={18} color="#2E7D32" />
            <TextInput
              style={styles.input}
              value={formData.email}
              onChangeText={(t) => handleInputChange('email', t)}
              placeholder="Email"
              placeholderTextColor="#9E9E9E"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!isLoading}
            />
          </View>

          <View style={styles.inputRow}>
            <IconSymbol name="person.fill" size={18} color="#2E7D32" />
            <TextInput
              style={styles.input}
              value={formData.username}
              onChangeText={(t) => handleInputChange('username', t)}
              placeholder="Username (optional if ID given)"
              placeholderTextColor="#9E9E9E"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!isLoading}
            />
          </View>

          <View style={styles.inputRow}>
            <IconSymbol name="lock.fill" size={18} color="#2E7D32" />
            <TextInput
              style={styles.input}
              value={formData.password}
              onChangeText={(t) => handleInputChange('password', t)}
              placeholder="Password"
              placeholderTextColor="#9E9E9E"
              secureTextEntry={!showPassword}
              editable={!isLoading}
            />
            <TouchableOpacity onPress={() => setShowPassword((s) => !s)} hitSlop={8}>
              <IconSymbol
                name={showPassword ? 'eye.slash.fill' : 'eye.fill'}
                size={18}
                color="#9E9E9E"
              />
            </TouchableOpacity>
          </View>

          <View
            style={[
              styles.inputRow,
              passwordsMismatch && styles.inputRowError,
            ]}
          >
            <IconSymbol name="lock.fill" size={18} color="#2E7D32" />
            <TextInput
              style={styles.input}
              value={formData.confirmPassword}
              onChangeText={(t) => handleInputChange('confirmPassword', t)}
              placeholder="Confirm Password"
              placeholderTextColor="#9E9E9E"
              secureTextEntry={!showConfirm}
              editable={!isLoading}
            />
            <TouchableOpacity onPress={() => setShowConfirm((s) => !s)} hitSlop={8}>
              <IconSymbol
                name={showConfirm ? 'eye.slash.fill' : 'eye.fill'}
                size={18}
                color="#9E9E9E"
              />
            </TouchableOpacity>
          </View>
          {passwordsMismatch ? (
            <Text style={styles.hintError}>Passwords do not match</Text>
          ) : null}

          <View style={styles.inputRow}>
            <IconSymbol name="number" size={18} color="#2E7D32" />
            <TextInput
              style={styles.input}
              value={formData.supervisorId}
              onChangeText={(t) => handleInputChange('supervisorId', t)}
              placeholder={
                role === 'admin' ? 'Supervisor ID (e.g. ash123)' : 'Employee ID (e.g. wrk123)'
              }
              placeholderTextColor="#9E9E9E"
              autoCapitalize="characters"
              editable={!isLoading}
            />
          </View>

          <TouchableOpacity
            activeOpacity={0.9}
            onPress={handleSignup}
            disabled={!isFormValid || isLoading}
            style={styles.submitWrap}
          >
            <LinearGradient
              colors={
                !isFormValid || isLoading ? ['#A5D6A7', '#A5D6A7'] : ['#2E7D32', '#1B5E20']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.submitBtn}
            >
              {isLoading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>Create Account</Text>
              )}
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => router.push('/login')} style={styles.footer}>
            <Text style={styles.footerText}>
              Already have an account? <Text style={styles.loginLink}>Login</Text>
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.poweredBy}>
          <Text style={styles.poweredText}>Powered by</Text>
          <Image source={CANOPYNET_LOGO} style={styles.poweredLogo} resizeMode="contain" />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7F5',
  },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    paddingBottom: 32,
  },
  hero: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 60,
    paddingBottom: 56,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  logoBadge: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  logoImg: {
    width: 56,
    height: 56,
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  heroSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 6,
  },
  card: {
    maxWidth: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    marginTop: -32,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1B5E20',
  },
  cardSubtitle: {
    fontSize: 14,
    color: '#757575',
    marginTop: 4,
    marginBottom: 18,
  },
  roleToggle: {
    flexDirection: 'row',
    backgroundColor: '#F0F2F0',
    borderRadius: 14,
    padding: 5,
    marginBottom: 16,
  },
  roleToggleBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleToggleBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  roleToggleText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#8A94A6',
  },
  roleToggleTextActive: {
    color: '#159B3C',
    fontWeight: '700',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFEBEE',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#C62828',
    fontSize: 13,
    flex: 1,
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E8F5E9',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  successText: {
    color: '#1B5E20',
    fontSize: 13,
    flex: 1,
    fontWeight: '600',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F5F5F5',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  inputRowError: {
    borderColor: '#EF9A9A',
    backgroundColor: '#FFF5F5',
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 15,
    color: '#212121',
  },
  hintError: {
    color: '#C62828',
    fontSize: 12,
    marginTop: -8,
    marginBottom: 12,
    marginLeft: 4,
  },
  submitWrap: {
    marginTop: 6,
    borderRadius: 12,
    overflow: 'hidden',
  },
  submitBtn: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  footer: {
    marginTop: 18,
    alignItems: 'center',
  },
  footerText: {
    color: '#666',
    fontSize: 14,
  },
  loginLink: {
    color: '#2E7D32',
    fontWeight: '700',
  },
  poweredBy: {
    alignItems: 'center',
    marginTop: 24,
  },
  poweredText: {
    fontSize: 11,
    color: '#9E9E9E',
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  poweredLogo: {
    width: 130,
    height: 22,
  },
});
