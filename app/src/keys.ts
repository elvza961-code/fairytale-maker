import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * The parent's own AI keys. Kept only in the phone's secure storage (Android Keystore /
 * iOS Keychain via expo-secure-store), never in AsyncStorage, never logged, never synced.
 * On the website there is no secure storage, so keys live in memory until the page closes.
 */
const memory = new Map<string, string>();
const web = Platform.OS === "web";
const slot = (provider: string) => `fm_key_${provider.replace(/[^a-z0-9]/gi, "")}`;

/** True when keys survive an app restart (iPhone/Android). */
export const keysPersist = !web;

export async function saveKey(provider: string, key: string): Promise<void> {
  const k = key.trim();
  if (web) memory.set(slot(provider), k);
  else await SecureStore.setItemAsync(slot(provider), k);
}

export async function getKey(provider: string): Promise<string | null> {
  if (web) return memory.get(slot(provider)) ?? null;
  try {
    return await SecureStore.getItemAsync(slot(provider));
  } catch {
    return null;
  }
}

export async function deleteKey(provider: string): Promise<void> {
  if (web) memory.delete(slot(provider));
  else await SecureStore.deleteItemAsync(slot(provider));
}

/** "••••••••3f9c": only the last 4 characters, for showing which key is saved. */
export function maskKey(key: string): string {
  const k = key.trim();
  return k.length <= 8 ? "••••" : `••••••••${k.slice(-4)}`;
}
