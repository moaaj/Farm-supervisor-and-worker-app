import { CANOPYNET_LOGO } from '@/constants/canopynetBranding';
import { useAuth } from '@/contexts/AuthContext';
import { useResponsiveWindow } from '@/hooks/use-responsive-window';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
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

type LoginRole = 'admin' | 'worker';

export default function LoginScreen() {
  const responsive = useResponsiveWindow();
  const maxForm = Math.min(responsive.width, responsive.contentMaxWidth);
  const cardWidth = maxForm > 480 ? 440 : maxForm * 0.94;

  const [role, setRole] = useState<LoginRole>('admin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [workerCode, setWorkerCode] = useState('');
  const [isFormValid, setIsFormValid] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const { login, isLoading, error, clearError } = useAuth();
  const router = useRouter();

  useEffect(() => {
    setIsFormValid(
      role === 'worker'
        ? workerCode.trim().length > 0
        : username.trim().length > 0 && password.length >= 1,
    );
  }, [role, username, password, workerCode]);

  const displayedError = errorMessage || error || '';

  const clearErrors = () => {
    if (displayedError) {
      setErrorMessage('');
      clearError();
    }
  };

  const handleSelectRole = (nextRole: LoginRole) => {
    if (nextRole === role) return;
    setRole(nextRole);
    clearErrors();
  };

  const handleLogin = async () => {
    if (!isFormValid || isLoading) return;
    clearError();
    setErrorMessage('');

    const result = await login(
      role === 'worker'
        ? { username: workerCode.trim(), password: '', role: 'worker' }
        : { username: username.trim(), password, role: 'supervisor' },
    );

    if (result.success) {
      router.replace('/(tabs)');
    } else {
      const message =
        result.message || (role === 'worker' ? 'Invalid worker code' : 'Invalid username or password');
      setErrorMessage(message);
      if (Platform.OS === 'web') {
        window.alert(message);
      }
    }
  };

  return (
    <LinearGradient
      colors={['#BFE0BC', '#DFF0DC', '#F3F9F1']}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={styles.container}
    >
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.card, { width: cardWidth }]}>
            {/* Logo */}
            <Image source={CANOPYNET_LOGO} style={styles.logo} resizeMode="contain" />

            {/* Heading */}
            <Text style={styles.title}>Welcome Back</Text>
            <Text style={styles.subtitle}>CanopyNet Digital Dashboard</Text>

            {/* Role toggle */}
            <View style={styles.toggle}>
              <TouchableOpacity
                style={[styles.toggleBtn, role === 'admin' && styles.toggleBtnActive]}
                onPress={() => handleSelectRole('admin')}
                activeOpacity={0.9}
              >
                <Text style={[styles.toggleText, role === 'admin' && styles.toggleTextActive]}>
                  Admin / Manager
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.toggleBtn, role === 'worker' && styles.toggleBtnActive]}
                onPress={() => handleSelectRole('worker')}
                activeOpacity={0.9}
              >
                <Text style={[styles.toggleText, role === 'worker' && styles.toggleTextActive]}>
                  Worker
                </Text>
              </TouchableOpacity>
            </View>

            {displayedError ? <Text style={styles.errorText}>{displayedError}</Text> : null}

            {role === 'worker' ? (
              /* Worker Code */
              <>
                <Text style={styles.label}>WORKER CODE</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter your worker code"
                  placeholderTextColor="#9AA3B2"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={workerCode}
                  onChangeText={(t) => {
                    setWorkerCode(t);
                    clearErrors();
                  }}
                  onSubmitEditing={handleLogin}
                  returnKeyType="go"
                />
              </>
            ) : (
              <>
                {/* Username */}
                <Text style={styles.label}>USERNAME</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter your username"
                  placeholderTextColor="#9AA3B2"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={username}
                  onChangeText={(t) => {
                    setUsername(t);
                    clearErrors();
                  }}
                />

                {/* Password */}
                <Text style={styles.label}>PASSWORD</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter your password"
                  placeholderTextColor="#9AA3B2"
                  secureTextEntry
                  value={password}
                  onChangeText={(t) => {
                    setPassword(t);
                    clearErrors();
                  }}
                  onSubmitEditing={handleLogin}
                />
              </>
            )}

            {/* Sign In */}
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={handleLogin}
              disabled={!isFormValid || isLoading}
              style={styles.signInWrap}
            >
              <LinearGradient
                colors={
                  !isFormValid || isLoading ? ['#A9D8B4', '#A9D8B4'] : ['#33C15E', '#129E44']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.signInBtn}
              >
                {isLoading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.signInText}>Sign In  →</Text>
                )}
              </LinearGradient>
            </TouchableOpacity>

            {/* Footer */}
            <Text style={styles.footer}>© 2025 CanopyNet. Smart Plantation System.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    paddingHorizontal: 26,
    paddingVertical: 32,
    alignItems: 'center',
    shadowColor: '#1B5E20',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.15,
    shadowRadius: 28,
    elevation: 10,
  },
  logo: {
    width: 220,
    height: 46,
    marginBottom: 18,
  },
  title: {
    fontSize: 30,
    fontWeight: '800',
    color: '#1A2B1E',
  },
  subtitle: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 6,
    marginBottom: 22,
  },
  toggle: {
    flexDirection: 'row',
    backgroundColor: '#ECEEF6',
    borderRadius: 14,
    padding: 5,
    width: '100%',
    marginBottom: 22,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#8A94A6',
  },
  toggleTextActive: {
    color: '#159B3C',
    fontWeight: '700',
  },
  errorText: {
    alignSelf: 'flex-start',
    color: '#D32F2F',
    fontSize: 13,
    marginBottom: 10,
  },
  label: {
    alignSelf: 'flex-start',
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  input: {
    width: '100%',
    backgroundColor: '#EEF1FC',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
    fontSize: 15,
    color: '#1F2937',
    marginBottom: 18,
  },
  signInWrap: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 2,
  },
  signInBtn: {
    paddingVertical: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signInText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  footer: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 24,
    textAlign: 'center',
  },
});
