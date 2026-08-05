import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const TOKEN_KEY = 'auth_token';

export async function saveToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    localStorage.setItem(TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return localStorage.getItem(TOKEN_KEY);
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function clearToken(): Promise<void> {
  if (Platform.OS === 'web') {
    localStorage.removeItem(TOKEN_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export async function clearAuthStorage(): Promise<void> {
  await clearToken();
  if (Platform.OS === 'web') {
    localStorage.removeItem('auth_user');
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('avatar_')) localStorage.removeItem(key);
    });
    return;
  }

  await AsyncStorage.removeItem('auth_user');
  const allKeys = await AsyncStorage.getAllKeys();
  const avatarKeys = allKeys.filter((key) => key.startsWith('avatar_'));
  if (avatarKeys.length) {
    await AsyncStorage.multiRemove(avatarKeys);
  }
}
