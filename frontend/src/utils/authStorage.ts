import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const ACCESS_TOKEN_KEY = 'vybe_auth_access_token';
const REFRESH_TOKEN_KEY = 'vybe_auth_refresh_token';
const USER_KEY = 'vybe_auth_user';

export interface StoredAuthUser {
  id: string;
  email: string;
  name: string;
}

export interface StoredAuthSession {
  accessToken: string;
  refreshToken: string;
  user: StoredAuthUser;
}

// In-memory fallback used only on web or Node unit-test environments
let memoryStore: Record<string, string> = {};

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    memoryStore[key] = value;
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return memoryStore[key] ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    delete memoryStore[key];
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function saveAuthSession(session: StoredAuthSession): Promise<void> {
  await Promise.all([
    setItem(ACCESS_TOKEN_KEY, session.accessToken),
    setItem(REFRESH_TOKEN_KEY, session.refreshToken),
    setItem(USER_KEY, JSON.stringify(session.user)),
  ]);
}

export async function loadAuthSession(): Promise<StoredAuthSession | null> {
  try {
    const [accessToken, refreshToken, userRaw] = await Promise.all([
      getItem(ACCESS_TOKEN_KEY),
      getItem(REFRESH_TOKEN_KEY),
      getItem(USER_KEY),
    ]);
    if (!accessToken || !refreshToken || !userRaw) return null;
    const user = JSON.parse(userRaw) as StoredAuthUser;
    if (!user?.id || !user?.email) return null;
    return { accessToken, refreshToken, user };
  } catch {
    return null;
  }
}

export async function clearAuthSession(): Promise<void> {
  await Promise.all([
    deleteItem(ACCESS_TOKEN_KEY).catch(() => {}),
    deleteItem(REFRESH_TOKEN_KEY).catch(() => {}),
    deleteItem(USER_KEY).catch(() => {}),
  ]);
}
