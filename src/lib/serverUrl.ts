import { Capacitor } from '@capacitor/core';

const SERVER_URL_STORAGE_KEY = 'wolf_castle_server_url';
const DEFAULT_NATIVE_SERVER_URL =
  'https://ais-pre-rvsfgtruxorfduybugjd6n-1042027202381.europe-west2.run.app';

export function normalizeServerOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getSavedCustomServerUrl(): string {
  try {
    return normalizeServerOrigin(localStorage.getItem(SERVER_URL_STORAGE_KEY) || '');
  } catch {
    return '';
  }
}

export function setSavedCustomServerUrl(url: string): string {
  const normalized = normalizeServerOrigin(url);
  try {
    if (normalized) {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota issues
  }
  return normalized;
}

export function getApiBaseUrl(): string {
  const savedCustom = getSavedCustomServerUrl();
  if (savedCustom) return savedCustom;

  const envUrl = normalizeServerOrigin(import.meta.env.VITE_SERVER_URL || '');
  if (envUrl) return envUrl;

  if (isNativeAndroidApp()) {
    return DEFAULT_NATIVE_SERVER_URL;
  }

  return '';
}

export function getWebSocketUrl(): string {
  const base = getApiBaseUrl();
  if (base) {
    const parsed = new URL(base);
    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProtocol}//${parsed.host}/ws`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function getShareBaseUrl(): string {
  const base = getApiBaseUrl();
  if (base) return base;
  return window.location.origin;
}
