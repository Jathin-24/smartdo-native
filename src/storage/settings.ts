import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_REMIND_BEFORE, DEFAULT_SERVER_URL } from '../config.ts';
import { normalizeBaseUrl } from '../api/client.ts';
import type { AppSettings } from '../types.ts';

const SETTINGS_KEY = 'smartdo.settings.v1';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  aiMode: 'phone',
  serverUrl: DEFAULT_SERVER_URL,
  groqApiKey: '',
  geminiApiKey: '',
  openrouterApiKey: '',
  ollamaApiKey: '',
  remindBeforeMinutes: DEFAULT_REMIND_BEFORE,
  notificationsEnabled: true,
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function key(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizeSettings(value: unknown): AppSettings {
  const obj =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    aiMode: obj.aiMode === 'phone' ? 'phone' : 'server',
    serverUrl: normalizeBaseUrl(
      typeof obj.serverUrl === 'string' ? obj.serverUrl : DEFAULT_APP_SETTINGS.serverUrl,
    ),
    groqApiKey: key(obj.groqApiKey),
    geminiApiKey: key(obj.geminiApiKey),
    openrouterApiKey: key(obj.openrouterApiKey),
    ollamaApiKey: key(obj.ollamaApiKey),
    remindBeforeMinutes: clampInt(
      obj.remindBeforeMinutes,
      0,
      1440,
      DEFAULT_APP_SETTINGS.remindBeforeMinutes,
    ),
    notificationsEnabled:
      typeof obj.notificationsEnabled === 'boolean'
        ? obj.notificationsEnabled
        : DEFAULT_APP_SETTINGS.notificationsEnabled,
  };
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed: unknown = JSON.parse(raw);
    return normalizeSettings(parsed);
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export async function saveSettings(
  patchOrFull: Partial<AppSettings>,
): Promise<AppSettings> {
  const current = await loadSettings();
  const merged = normalizeSettings({ ...current, ...patchOrFull });
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
  return merged;
}

export async function resetSettings(): Promise<AppSettings> {
  const defaults = { ...DEFAULT_APP_SETTINGS };
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(defaults));
  return defaults;
}
