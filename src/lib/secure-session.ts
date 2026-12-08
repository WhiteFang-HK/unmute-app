// Where the sign-in session lives (US-SEC-05).
// Phones: the device's secure storage (iOS Keychain / Android Keystore), split into chunks
// because secure storage is meant for small values. Web: the browser's localStorage.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const CHUNK = 1800;
const safeKey = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

async function readChunks(key: string): Promise<string | null> {
  const count = await SecureStore.getItemAsync(`${key}.n`);
  if (!count) return null;
  const parts: string[] = [];
  for (let i = 0; i < Number(count); i++) {
    const part = await SecureStore.getItemAsync(`${key}.${i}`);
    if (part === null) return null;
    parts.push(part);
  }
  return parts.join('');
}

async function removeChunks(key: string) {
  const count = Number((await SecureStore.getItemAsync(`${key}.n`)) ?? 0);
  for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
  await SecureStore.deleteItemAsync(`${key}.n`);
}

export const secureSessionStorage = {
  async getItem(name: string): Promise<string | null> {
    if (Platform.OS === 'web') return localStorage.getItem(name);
    const key = safeKey(name);
    const value = await readChunks(key);
    if (value !== null) return value;
    // One-time move from the old, unencrypted storage so nobody is signed out by the update.
    const legacy = localStorage.getItem(name);
    if (legacy !== null) {
      await this.setItem(name, legacy);
      localStorage.removeItem(name);
    }
    return legacy;
  },
  async setItem(name: string, value: string): Promise<void> {
    if (Platform.OS === 'web') return localStorage.setItem(name, value);
    const key = safeKey(name);
    await removeChunks(key);
    const count = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < count; i++) await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
    await SecureStore.setItemAsync(`${key}.n`, String(count));
  },
  async removeItem(name: string): Promise<void> {
    if (Platform.OS === 'web') return localStorage.removeItem(name);
    await removeChunks(safeKey(name));
    localStorage.removeItem(name);
  },
};
