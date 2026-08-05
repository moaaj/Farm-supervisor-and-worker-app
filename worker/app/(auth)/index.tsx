import { CANOPYNET_ICON, CANOPYNET_LOGO } from '@/constants/canopynetBranding';
import { useAuth } from '@/contexts/AuthContext';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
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
  View,
} from 'react-native';

// Theme colors
const THEME = {
  background: '#0F1B2D',
  gradientA: '#16324F',
  gradientB: '#0B1524',
  card: '#16213E',
  primary: '#2E7D32',
  primaryDark: '#1B5E20',
  accent: '#4CAF50',
  text: '#FFFFFF',
  textMuted: '#9FB0C3',
  inputBg: '#0F2A44',
  border: '#22405F',
  error: '#FF6B6B',
};

export default function Login() {
  const router = useRouter();
  const { login, isLoading } = useAuth();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    setError('');
    if (!username.trim()) return setError('Please enter your username');
    if (!password.trim()) return setError('Please enter your password');

    const result = await login(username, password);
    if (result.success) {
      router.replace('/(tabs)');
    } else {
      setError(result.error || 'Login failed');
    }
  };

  return (
    <LinearGradient
      colors={[THEME.gradientA, THEME.gradientB]}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={styles.container}
    >
      <StatusBar style="light" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={styles.headerArea}>
            <View style={styles.logoBadge}>
              <Image source={CANOPYNET_ICON} style={styles.logoImg} resizeMode="contain" />
            </View>
            <Text style={styles.title}>PALM OIL</Text>
            <Text style={styles.titleBold}>WORKER</Text>
            <Text style={styles.subtitle}>Field Management System</Text>
          </View>

          {/* Login Card */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Welcome Back</Text>
            <Text style={styles.cardSubtitle}>Sign in to continue</Text>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>⚠️  {error}</Text>
              </View>
            ) : null}

            <View style={styles.inputGroup}>
              <Text style={styles.label}>USERNAME</Text>
              <TextInput
                placeholder="Enter your username"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
                autoCapitalize="none"
                value={username}
                onChangeText={setUsername}
                editable={!isLoading}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>PASSWORD</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  placeholder="••••••••"
                  placeholderTextColor={THEME.textMuted}
                  secureTextEntry={!showPassword}
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={setPassword}
                  editable={!isLoading}
                  onSubmitEditing={handleLogin}
                />
                <TouchableOpacity onPress={() => setShowPassword((s) => !s)} hitSlop={8}>
                  <Text style={styles.showText}>{showPassword ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              activeOpacity={0.9}
              onPress={handleLogin}
              disabled={isLoading}
              style={styles.loginBtnWrap}
            >
              <LinearGradient
                colors={[THEME.primary, THEME.primaryDark]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.loginBtn}
              >
                {isLoading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.loginBtnText}>SIGN IN</Text>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* Footer */}
          <TouchableOpacity
            style={styles.footer}
            onPress={() => router.push('/(auth)/signup')}
            disabled={isLoading}
          >
            <Text style={styles.footerText}>
              New Worker? <Text style={styles.signupLink}>Create Account</Text>
            </Text>
          </TouchableOpacity>

          {/* Powered by CanopyNet */}
          <View style={styles.poweredBy}>
            <Text style={styles.poweredText}>Powered by</Text>
            <Image source={CANOPYNET_LOGO} style={styles.poweredLogo} resizeMode="contain" />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    paddingVertical: 40,
  },
  headerArea: { alignItems: 'center', marginBottom: 28 },
  logoBadge: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  logoImg: { width: 64, height: 64 },
  title: {
    fontSize: 15,
    color: THEME.accent,
    letterSpacing: 6,
    fontWeight: '600',
  },
  titleBold: {
    fontSize: 40,
    fontWeight: '900',
    color: THEME.text,
    marginTop: -2,
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 12,
    color: THEME.textMuted,
    marginTop: 6,
    letterSpacing: 2,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: THEME.card,
    borderRadius: 22,
    padding: 24,
    borderWidth: 1,
    borderColor: THEME.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 8,
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: THEME.text,
    textAlign: 'center',
  },
  cardSubtitle: {
    fontSize: 14,
    color: THEME.textMuted,
    textAlign: 'center',
    marginBottom: 20,
  },
  errorBox: {
    backgroundColor: 'rgba(255, 107, 107, 0.15)',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
    borderLeftWidth: 3,
    borderLeftColor: THEME.error,
  },
  errorText: { color: THEME.error, fontSize: 13 },
  inputGroup: { marginBottom: 18 },
  label: {
    fontSize: 11,
    fontWeight: 'bold',
    color: THEME.accent,
    marginBottom: 8,
    letterSpacing: 1,
  },
  input: {
    backgroundColor: THEME.inputBg,
    borderRadius: 12,
    padding: 15,
    fontSize: 16,
    color: THEME.text,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.inputBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    paddingRight: 14,
  },
  passwordInput: {
    flex: 1,
    padding: 15,
    fontSize: 16,
    color: THEME.text,
  },
  showText: {
    color: THEME.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  loginBtnWrap: {
    marginTop: 8,
    borderRadius: 12,
    overflow: 'hidden',
  },
  loginBtn: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  footer: { marginTop: 24 },
  footerText: { color: THEME.textMuted, fontSize: 14 },
  signupLink: {
    color: THEME.accent,
    fontWeight: 'bold',
  },
  poweredBy: { alignItems: 'center', marginTop: 28 },
  poweredText: {
    fontSize: 11,
    color: THEME.textMuted,
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  poweredLogo: { width: 140, height: 24 },
});
