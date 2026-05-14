import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { useAuth } from '@/contexts/AuthContext';

const { width } = Dimensions.get('window');

// Theme colors
const THEME = {
  background: '#1a1a2e',
  card: '#16213e',
  primary: '#e94560',
  secondary: '#0f3460',
  accent: '#00d9ff',
  text: '#ffffff',
  textMuted: '#a0a0a0',
  inputBg: '#0f3460',
  error: '#ff4757',
  success: '#2ed573',
};

export default function Login() {
  const router = useRouter();
  const { login, isLoading } = useAuth();
  
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleLogin = async () => {
    setError('');
    
    if (!username.trim()) {
      setError('Please enter your username');
      return;
    }
    if (!password.trim()) {
      setError('Please enter your password');
      return;
    }

    const result = await login(username, password);
    
    if (result.success) {
      router.replace('/(tabs)');
    } else {
      setError(result.error || 'Login failed');
    }
  };

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
      style={styles.container}
    >
      <View style={styles.inner}>
        {/* Header */}
        <View style={styles.headerArea}>
          <Text style={styles.emoji}>🌴</Text>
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
              <Text style={styles.errorText}>⚠️ {error}</Text>
            </View>
          ) : null}

          <View style={styles.inputGroup}>
            <Text style={styles.label}>USERNAME</Text>
            <TextInput 
              placeholder="testuser" 
              placeholderTextColor={THEME.textMuted}
              style={styles.input} 
              autoCapitalize="none"
              keyboardType="default"
              value={username}
              onChangeText={setUsername}
              editable={!isLoading}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>PASSWORD</Text>
            <TextInput 
              placeholder="••••••••" 
              placeholderTextColor={THEME.textMuted}
              secureTextEntry 
              style={styles.input} 
              value={password}
              onChangeText={setPassword}
              editable={!isLoading}
            />
          </View>

          <TouchableOpacity 
            style={[styles.loginBtn, isLoading && styles.loginBtnDisabled]} 
            onPress={handleLogin}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.loginBtnText}>SIGN IN</Text>
            )}
          </TouchableOpacity>

        </View>

        {/* Footer: Links to signup */}
        <TouchableOpacity 
          style={styles.footer} 
          onPress={() => router.push('/(auth)/signup')}
          disabled={isLoading}
        >
          <Text style={styles.footerText}>
            New Worker? <Text style={styles.signupLink}>Create Account</Text>
          </Text>
        </TouchableOpacity>

        {/* Role Selection */}
        <View style={styles.roleInfo}>
          <Text style={styles.roleText}>👷 Field Worker • 👔 Supervisor</Text>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: THEME.background 
  },
  inner: { 
    flex: 1, 
    justifyContent: 'center', 
    alignItems: 'center', 
    padding: 20 
  },
  headerArea: { 
    alignItems: 'center', 
    marginBottom: 30 
  },
  emoji: { 
    fontSize: 60, 
    marginBottom: 10 
  },
  title: { 
    fontSize: 16, 
    color: THEME.accent, 
    letterSpacing: 6, 
    fontWeight: '500' 
  },
  titleBold: { 
    fontSize: 42, 
    fontWeight: '900', 
    color: THEME.primary, 
    marginTop: -5 
  },
  subtitle: { 
    fontSize: 12, 
    color: THEME.textMuted, 
    marginTop: 5,
    letterSpacing: 2,
  },
  card: { 
    width: width * 0.9, 
    maxWidth: 400,
    backgroundColor: THEME.card, 
    borderRadius: 20, 
    padding: 25,
    borderWidth: 1,
    borderColor: THEME.secondary,
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: '700',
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
    marginBottom: 18 
  },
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
    borderColor: THEME.secondary,
  },
  loginBtn: { 
    backgroundColor: THEME.primary, 
    padding: 16, 
    borderRadius: 12, 
    alignItems: 'center', 
    marginTop: 10,
  },
  loginBtnDisabled: {
    opacity: 0.7,
  },
  loginBtnText: { 
    color: '#FFFFFF', 
    fontSize: 16, 
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  demoHint: {
    marginTop: 15,
    alignItems: 'center',
  },
  demoText: {
    color: THEME.textMuted,
    fontSize: 11,
    fontStyle: 'italic',
  },
  footer: { 
    marginTop: 25 
  },
  footerText: { 
    color: THEME.textMuted, 
    fontSize: 14 
  },
  signupLink: { 
    color: THEME.accent, 
    fontWeight: 'bold', 
    textDecorationLine: 'underline' 
  },
  roleInfo: {
    marginTop: 20,
    padding: 10,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    borderRadius: 8,
  },
  roleText: {
    color: THEME.textMuted,
    fontSize: 12,
  },
});
