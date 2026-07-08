/**
 * CanopyNet client-side auth: stores the user's CanopyNet JWT (valid ~12h)
 * and injects it on CanopyNet proxy requests via the X-CanopyNet-Token header.
 * Falls back to the backend's server credentials when no user token is present.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'canopynet_token';
const EXP_KEY = 'canopynet_token_exp';
const USER_KEY = 'canopynet_user';

// CanopyNet tokens are valid for 12 hours; refresh a little early.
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
    return isSecure ? await SecureStore.getItemAsync(key) : await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

async function writeSecure(key: string, value: string): Promise<void> {
  if (isSecure) await SecureStore.setItemAsync(key, value);
  else await AsyncStorage.setItem(key, value);
}

async function deleteSecure(key: string): Promise<void> {
  try {
    if (isSecure) await SecureStore.deleteItemAsync(key);
    else await AsyncStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Pull a JWT out of the various shapes CanopyNet may return. */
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

/** Load persisted token into memory once. Safe to call repeatedly. */
export function hydrateCanopyAuth(): Promise<void> {
  if (!hydration) {
    hydration = (async () => {
      const [token, expRaw, userRaw] = await Promise.all([
        readSecure(TOKEN_KEY),
        readSecure(EXP_KEY),
        AsyncStorage.getItem(USER_KEY),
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

/** Current token, or null if missing/expired. */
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
    AsyncStorage.setItem(USER_KEY, JSON.stringify(user ?? {})),
  ]);
}

export async function clearCanopyAuth(): Promise<void> {
  memoryToken = null;
  memoryUser = null;
  memoryExp = 0;
  await Promise.all([
    deleteSecure(TOKEN_KEY),
    deleteSecure(EXP_KEY),
    AsyncStorage.removeItem(USER_KEY),
  ]);
}
