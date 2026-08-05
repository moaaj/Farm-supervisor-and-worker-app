import { CANOPYNET_ICON, CANOPYNET_LOGO } from '@/constants/canopynetBranding';
import { useAuth } from '@/contexts/AuthContext';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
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
  View
} from 'react-native';

// Theme colors
const THEME = {
  background: '#0F1B2D',
  card: '#16213E',
  primary: '#2E7D32',
  secondary: '#22405F',
  accent: '#4CAF50',
  text: '#FFFFFF',
  textMuted: '#9FB0C3',
  inputBg: '#0F2A44',
  error: '#FF6B6B',
  success: '#2ed573',
};

export default function Signup() {
  const router = useRouter();
  const { signup, isLoading } = useAuth();
  
  // Form state
  const [name, setName] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState<'field_worker' | 'supervisor'>('field_worker');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const validateForm = (): boolean => {
    if (!name.trim()) {
      setError('Please enter your full name');
      return false;
    }
    if (!employeeId.trim()) {
      setError('Please enter your employee ID');
      return false;
    }
    if (!email.trim()) {
      setError('Please enter your email');
      return false;
    }
    if (!email.includes('@')) {
      setError('Please enter a valid email address');
      return false;
    }
    if (!password.trim()) {
      setError('Please enter a password');
      return false;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return false;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return false;
    }
    return true;
  };

  const handleSignup = async () => {
    setError('');
    
    if (!validateForm()) return;

    const result = await signup({
      employee_id: employeeId,
      name: name,
      email: email,
      password: password,
      phone: phone || undefined,
      role: selectedRole,
    });

    if (result.success) {
      setSuccess(true);
      // Navigate to login page after showing success message
      // User must login manually after creating account
      setTimeout(() => {
        router.replace('/(auth)');
      }, 2000);
    } else {
      setError(result.error || 'Registration failed');
    }
  };

  if (success) {
    return (
      <View style={[styles.container, styles.successContainer]}>
        <Text style={styles.successEmoji}>✅</Text>
        <Text style={styles.successTitle}>Account Created!</Text>
        <Text style={styles.successText}>Your account has been created successfully.</Text>
        <Text style={styles.successSubtext}>Redirecting to login page...</Text>
        <ActivityIndicator color={THEME.accent} style={{ marginTop: 20 }} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
      style={styles.container}
    >
      <StatusBar style="light" />
      <ScrollView 
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.logoBadge}>
            <Image source={CANOPYNET_ICON} style={styles.logoImg} resizeMode="contain" />
          </View>
          <Text style={styles.title}>Create Account</Text>
          <Text style={styles.subtitle}>Join the Palm Oil Worker System</Text>
        </View>


        {/* Registration Form */}
        <View style={styles.card}>
          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>⚠️ {error}</Text>
            </View>
          ) : null}

          <View style={styles.inputGroup}>
            <Text style={styles.label}>ACCOUNT ROLE *</Text>
            <View style={styles.roleToggleRow}>
              <TouchableOpacity
                style={[
                  styles.roleToggleBtn,
                  selectedRole === 'field_worker' && styles.roleToggleBtnActive,
                ]}
                onPress={() => setSelectedRole('field_worker')}
                disabled={isLoading}
              >
                <Text
                  style={[
                    styles.roleToggleText,
                    selectedRole === 'field_worker' && styles.roleToggleTextActive,
                  ]}
                >
                  Field Worker
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.roleToggleBtn,
                  selectedRole === 'supervisor' && styles.roleToggleBtnActive,
                ]}
                onPress={() => setSelectedRole('supervisor')}
                disabled={isLoading}
              >
                <Text
                  style={[
                    styles.roleToggleText,
                    selectedRole === 'supervisor' && styles.roleToggleTextActive,
                  ]}
                >
                  Supervisor
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>FULL NAME *</Text>
            <TextInput 
              placeholder="Ahmad bin Hassan" 
              placeholderTextColor={THEME.textMuted}
              style={styles.input} 
              value={name}
              onChangeText={setName}
              editable={!isLoading}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>EMPLOYEE ID *</Text>
            <TextInput 
              placeholder="EMP001" 
              placeholderTextColor={THEME.textMuted}
              style={styles.input}
              autoCapitalize="characters"
              value={employeeId}
              onChangeText={setEmployeeId}
              editable={!isLoading}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>EMAIL ADDRESS *</Text>
            <TextInput 
              placeholder="worker@plantation.com" 
              placeholderTextColor={THEME.textMuted}
              style={styles.input} 
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              editable={!isLoading}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>PHONE NUMBER</Text>
            <TextInput 
              placeholder="+60123456789" 
              placeholderTextColor={THEME.textMuted}
              style={styles.input} 
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              editable={!isLoading}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>PASSWORD *</Text>
            <TextInput 
              placeholder="Min. 6 characters" 
              placeholderTextColor={THEME.textMuted}
              secureTextEntry 
              style={styles.input} 
              value={password}
              onChangeText={setPassword}
              editable={!isLoading}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>CONFIRM PASSWORD *</Text>
            <TextInput 
              placeholder="••••••••" 
              placeholderTextColor={THEME.textMuted}
              secureTextEntry 
              style={styles.input} 
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              editable={!isLoading}
            />
          </View>

          <TouchableOpacity 
            style={[styles.signupBtn, isLoading && styles.signupBtnDisabled]} 
            onPress={handleSignup}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.signupBtnText}>CREATE ACCOUNT</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Back to Login */}
        <TouchableOpacity 
          onPress={() => router.back()} 
          style={styles.backLink}
          disabled={isLoading}
        >
          <Text style={styles.backLinkText}>← Back to Login</Text>
        </TouchableOpacity>

        {/* Powered by CanopyNet */}
        <View style={styles.poweredBy}>
          <Text style={styles.poweredText}>Powered by</Text>
          <Image source={CANOPYNET_LOGO} style={styles.poweredLogo} resizeMode="contain" />
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  scrollContainer: {
    padding: 25,
    alignItems: 'center',
    paddingTop: 50,
  },
  header: {
    alignItems: 'center',
    marginBottom: 25,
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
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  logoImg: { width: 56, height: 56 },
  poweredBy: { alignItems: 'center', marginTop: 20 },
  poweredText: {
    fontSize: 11,
    color: THEME.textMuted,
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  poweredLogo: { width: 140, height: 24 },
  title: {
    fontSize: 30,
    fontWeight: '900',
    color: THEME.text,
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 14,
    color: THEME.textMuted,
    marginTop: 5,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: THEME.card,
    borderRadius: 20,
    padding: 25,
    borderWidth: 1,
    borderColor: THEME.secondary,
  },
  errorBox: {
    backgroundColor: 'rgba(255, 71, 87, 0.15)',
    borderRadius: 8,
    padding: 12,
    marginBottom: 15,
    borderLeftWidth: 3,
    borderLeftColor: THEME.error,
  },
  errorText: {
    color: THEME.error,
    fontSize: 13,
  },
  inputGroup: {
    marginBottom: 15,
  },
  roleToggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  roleToggleBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: THEME.secondary,
    backgroundColor: THEME.inputBg,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  roleToggleBtnActive: {
    borderColor: THEME.accent,
    backgroundColor: '#1d4566',
  },
  roleToggleText: {
    color: THEME.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  roleToggleTextActive: {
    color: THEME.text,
  },
  label: {
    fontSize: 10,
    fontWeight: 'bold',
    color: THEME.accent,
    marginBottom: 6,
    letterSpacing: 1,
  },
  input: {
    backgroundColor: THEME.inputBg,
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: THEME.text,
    borderWidth: 1,
    borderColor: THEME.secondary,
  },
  signupBtn: {
    backgroundColor: THEME.primary,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  signupBtnDisabled: {
    opacity: 0.7,
  },
  signupBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  backLink: {
    marginTop: 25,
    marginBottom: 30,
  },
  backLinkText: {
    color: THEME.accent,
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  // Success Screen
  successContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  successEmoji: {
    fontSize: 80,
    marginBottom: 20,
  },
  successTitle: {
    fontSize: 28,
    fontWeight: '900',
    color: THEME.success,
  },
  successText: {
    fontSize: 16,
    color: THEME.textMuted,
    marginTop: 10,
    textAlign: 'center',
  },
  successSubtext: {
    fontSize: 14,
    color: THEME.accent,
    marginTop: 15,
    textAlign: 'center',
    fontStyle: 'italic',
  },
});
