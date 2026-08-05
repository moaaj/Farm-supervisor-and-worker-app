/**
 * CanopyNet client-side auth for the worker app: stores the user's CanopyNet
 * JWT (~12h) and injects it via the X-CanopyNet-Token header. Falls back to the
 * backend's server credentials when no user token is present.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'canopynet_token';
const EXP_KEY = 'canopynet_token_exp';
const USER_KEY = 'canopynet_user';

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const isSecure = Platform.OS !== 'web';

export interface CanopyUser {
  id?: number;
  username?: string;
  email?: string;
  role?: string;
}

let memoryToken: string | null = null;
let memoryUser: CanopyUser | null = null;
let memoryExp = 0;
let hydration: Promise<void> | null = null;

async function readSecure(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return localStorage.getItem(key);
    return isSecure ? await SecureStore.getItemAsync(key) : await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

async function writeSecure(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    localStorage.setItem(key, value);
    return;
  }
  if (isSecure) await SecureStore.setItemAsync(key, value);
  else await AsyncStorage.setItem(key, value);
}

async function deleteSecure(key: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      localStorage.removeItem(key);
      return;
    }
    if (isSecure) await SecureStore.deleteItemAsync(key);
    else await AsyncStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function extractCanopyToken(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, any>;
  return (
    p.token ||
    p.accessToken ||
    p.access_token ||
    p.jwt ||
    (p.data && (p.data.token || p.data.accessToken || p.data.access_token)) ||
    null
  );
}

export function hydrateCanopyAuth(): Promise<void> {
  if (!hydration) {
    hydration = (async () => {
      const [token, expRaw, userRaw] = await Promise.all([
        readSecure(TOKEN_KEY),
        readSecure(EXP_KEY),
        Platform.OS === 'web'
          ? Promise.resolve(localStorage.getItem(USER_KEY))
          : AsyncStorage.getItem(USER_KEY),
      ]);
      const exp = expRaw ? Number(expRaw) : 0;
      if (token && exp && Date.now() < exp) {
        memoryToken = token;
        memoryExp = exp;
        try {
          memoryUser = userRaw ? (JSON.parse(userRaw) as CanopyUser) : null;
        } catch {
          memoryUser = null;
        }
      } else if (token) {
        await clearCanopyAuth();
      }
    })();
  }
  return hydration;
}

export function getCanopyTokenSync(): string | null {
  if (memoryToken && memoryExp && Date.now() >= memoryExp) {
    memoryToken = null;
    memoryUser = null;
    memoryExp = 0;
    void clearCanopyAuth();
  }
  return memoryToken;
}

export function getCanopyUser(): CanopyUser | null {
  return memoryUser;
}

export async function setCanopyAuth(token: string, user: CanopyUser | null): Promise<void> {
  memoryToken = token;
  memoryUser = user;
  memoryExp = Date.now() + TOKEN_TTL_MS;
  await Promise.all([
    writeSecure(TOKEN_KEY, token),
    writeSecure(EXP_KEY, String(memoryExp)),
    Platform.OS === 'web'
      ? Promise.resolve(localStorage.setItem(USER_KEY, JSON.stringify(user ?? {})))
      : AsyncStorage.setItem(USER_KEY, JSON.stringify(user ?? {})),
  ]);
}

export async function clearCanopyAuth(): Promise<void> {
  memoryToken = null;
  memoryUser = null;
  memoryExp = 0;
  await Promise.all([
    deleteSecure(TOKEN_KEY),
    deleteSecure(EXP_KEY),
    Platform.OS === 'web'
      ? Promise.resolve(localStorage.removeItem(USER_KEY))
      : AsyncStorage.removeItem(USER_KEY),
  ]);
}
