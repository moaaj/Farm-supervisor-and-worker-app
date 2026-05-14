import { useAuth } from '@/contexts/AuthContext';
import { useResponsiveWindow } from '@/hooks/use-responsive-window';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';

export default function LoginScreen() {
  const responsive = useResponsiveWindow();
  const maxForm = Math.min(responsive.width, responsive.contentMaxWidth);
  const cardWidth = maxForm > 500 ? 420 : maxForm > 400 ? 360 : maxForm * 0.92;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isFormValid, setIsFormValid] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const { login, isLoading, error, clearError } = useAuth(); // no automatic isAuthenticated redirect
  const router = useRouter();

  // Check form validity
  useEffect(() => {
    setIsFormValid(username.trim().length > 0 && password.length >= 1);
  }, [username, password]);

  const displayedError = errorMessage || error || '';

  const handleLogin = async () => {
    if (!isFormValid) return;
    clearError();
    setErrorMessage('');

    // Call login from AuthContext
    const result = await login({ username: username.trim(), password });

    if (result.success) {
      // Only navigate after successful login
      router.replace('/(tabs)');
    } else {
      // Keep user on login and show an inline error message
      const message = result.message || 'Invalid username or password';
      setErrorMessage(message);
      if (Platform.OS === 'web') {
        window.alert(message);
      }
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <StatusBar style="dark" />
      
      <View style={styles.inner}>
        {/* Header */}
        <View style={styles.headerArea}>
          <Text style={styles.title}>Farm Supervisor</Text>
          <Text style={styles.subtitle}>Login to your account</Text>
        </View>

        {/* Login Form */}
        <View style={[styles.card, { width: cardWidth }]}>
          {displayedError ? <Text style={styles.errorText}>{displayedError}</Text> : null}

          <TextInput
            placeholder="Username / Email / Supervisor ID"
            placeholderTextColor="#999"
            style={styles.input}
            autoCapitalize="none"
            value={username}
            onChangeText={(text) => {
              setUsername(text);
              if (displayedError) {
                setErrorMessage('');
                clearError();
              }
            }}
          />

          <TextInput
            placeholder="Password"
            placeholderTextColor="#999"
            secureTextEntry
            style={styles.input}
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              if (displayedError) {
                setErrorMessage('');
                clearError();
              }
            }}
          />

          <TouchableOpacity
            style={[styles.loginBtn, (!isFormValid || isLoading) && styles.loginBtnDisabled]}
            onPress={handleLogin}
            disabled={!isFormValid || isLoading}
          >
            <Text style={styles.loginBtnText}>{isLoading ? 'Logging in...' : 'Login'}</Text>
          </TouchableOpacity>
        </View>

        {/* Footer */}
        <TouchableOpacity
          style={styles.footer}
          onPress={() => router.push('/signup')}
        >
          <Text style={styles.footerText}>
            Don't have an account? <Text style={styles.signupLink}>Sign Up</Text>
          </Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: '#FFFFFF' 
  },
  inner: { 
    flex: 1, 
    justifyContent: 'center', 
    alignItems: 'center', 
    padding: 20,
    width: '100%',
  },
  headerArea: { 
    alignItems: 'center', 
    marginBottom: 40 
  },
  title: { 
    fontSize: 28, 
    color: '#2E7D32', 
    fontWeight: '700',
  },
  subtitle: { 
    fontSize: 16, 
    color: '#666', 
    marginTop: 8,
  },
  card: { 
    maxWidth: '100%',
  },
  input: { 
    backgroundColor: '#F5F5F5', 
    borderRadius: 10, 
    padding: 16, 
    fontSize: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  loginBtn: { 
    backgroundColor: '#2E7D32', 
    padding: 16, 
    borderRadius: 10, 
    alignItems: 'center', 
    marginTop: 8,
  },
  loginBtnDisabled: {
    backgroundColor: '#A5D6A7',
  },
  loginBtnText: { 
    color: '#FFFFFF', 
    fontSize: 16, 
    fontWeight: '600',
  },
  footer: { 
    marginTop: 30 
  },
  footerText: { 
    color: '#666', 
    fontSize: 15 
  },
  signupLink: { 
    color: '#2E7D32', 
    fontWeight: '600',
  },
  errorText: {
    color: '#D32F2F',
    marginBottom: 12,
    fontSize: 14,
  },
});
