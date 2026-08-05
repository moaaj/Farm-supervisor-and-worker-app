import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { CANOPYNET_LOGO } from '@/features/worker/constants/canopynetBranding';
import { useCanopyNetAuth } from '@/features/worker/hooks/useCanopyNetAuth';

type Props = {
  auth: ReturnType<typeof useCanopyNetAuth>;
  onAuthChange?: () => void;
};

export function CanopyNetLoginCard({ auth, onAuthChange }: Props) {
  const { authenticated, user, loading, submitting, error, signIn, signOut } = auth;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  if (loading) {
    return (
      <View style={styles.card}>
        <ActivityIndicator color="#2E7D32" />
      </View>
    );
  }

  if (authenticated) {
    return (
      <View style={[styles.card, styles.signedInCard]}>
        <View style={styles.signedInRow}>
          <View style={styles.signedInText}>
            <Text style={styles.signedInTitle}>Signed in to CanopyNet</Text>
            <Text style={styles.signedInSubtitle}>
              {user?.username || user?.email || 'Authenticated'}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={async () => {
              await signOut();
              onAuthChange?.();
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.logoutBtnText}>Sign out</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const canSubmit = username.trim().length > 0 && password.length > 0 && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    const ok = await signIn(username, password);
    if (ok) {
      setPassword('');
      onAuthChange?.();
    }
  };

  return (
    <View style={styles.card}>
      <Image source={CANOPYNET_LOGO} style={styles.brandLogo} resizeMode="contain" />
      <Text style={styles.title}>Sign in to CanopyNet</Text>
      <Text style={styles.subtitle}>
        Sign in to load your assigned work, attendance and protected field data.
      </Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TextInput
        style={styles.input}
        placeholder="CanopyNet username"
        placeholderTextColor="#9E9E9E"
        autoCapitalize="none"
        autoCorrect={false}
        value={username}
        onChangeText={setUsername}
      />
      <TextInput
        style={styles.input}
        placeholder="Password"
        placeholderTextColor="#9E9E9E"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={handleSubmit}
      />

      <TouchableOpacity
        style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
        onPress={handleSubmit}
        disabled={!canSubmit}
        activeOpacity={0.85}
      >
        {submitting ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.submitBtnText}>Sign in</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginTop: 12,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  brandLogo: {
    width: 150,
    height: 28,
    marginBottom: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1B5E20',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 12,
    color: '#616161',
    lineHeight: 17,
    marginBottom: 12,
  },
  error: {
    fontSize: 12,
    color: '#C62828',
    marginBottom: 10,
  },
  input: {
    backgroundColor: '#F5F5F5',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    color: '#212121',
  },
  submitBtn: {
    backgroundColor: '#2E7D32',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 2,
  },
  submitBtnDisabled: {
    backgroundColor: '#A5D6A7',
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  signedInCard: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8E6C9',
  },
  signedInRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  signedInText: {
    flex: 1,
  },
  signedInTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1B5E20',
  },
  signedInSubtitle: {
    fontSize: 12,
    color: '#388E3C',
    marginTop: 2,
  },
  logoutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C8E6C9',
  },
  logoutBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2E7D32',
  },
});
