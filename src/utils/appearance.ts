import { DEFAULT_CHART_COLORS } from '../styles/themes/defaultLight';
import type { ChartColorSettings, ThemeMode } from '../types';
import { isRecord } from './validation';

export const THEME_STORAGE_KEY = 'slopchart:themeMode';
export const CHART_COLORS_STORAGE_KEY = 'slopchart:chartColors';

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  const raw = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;

  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    return `#${raw.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    const expanded = raw
      .split('')
      .map((ch) => ch + ch)
      .join('');
    return `#${expanded.toLowerCase()}`;
  }
  return fallback;
}

export function isValidHexInput(value: string): boolean {
  const trimmed = value.trim();
  const raw = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  return /^[0-9a-fA-F]{3}$/.test(raw) || /^[0-9a-fA-F]{6}$/.test(raw);
}

export function hexToRgba(hex: string, alpha: number): string {
  const normalized = normalizeHexColor(hex, '#000000');
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function isDarkColor(hex: string): boolean {
  const normalized = normalizeHexColor(hex, '#ffffff');
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.5;
}

export function sanitizeThemeMode(raw: unknown): ThemeMode {
  return raw === 'dark' ? 'dark' : 'light';
}

export function sanitizeChartColors(raw: unknown): ChartColorSettings {
  if (!isRecord(raw)) {
    return { ...DEFAULT_CHART_COLORS };
  }
  return {
    canvasBg: normalizeHexColor(raw.canvasBg, DEFAULT_CHART_COLORS.canvasBg),
    upBody: normalizeHexColor(raw.upBody, DEFAULT_CHART_COLORS.upBody),
    downBody: normalizeHexColor(raw.downBody, DEFAULT_CHART_COLORS.downBody),
    upBorder: normalizeHexColor(raw.upBorder, DEFAULT_CHART_COLORS.upBorder),
    downBorder: normalizeHexColor(raw.downBorder, DEFAULT_CHART_COLORS.downBorder),
    upWick: normalizeHexColor(raw.upWick, DEFAULT_CHART_COLORS.upWick),
    downWick: normalizeHexColor(raw.downWick, DEFAULT_CHART_COLORS.downWick),
  };
}

export function loadStoredThemeMode(): ThemeMode | null {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'dark' || raw === 'light') return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveStoredThemeMode(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function loadStoredChartColors(): ChartColorSettings | null {
  try {
    const raw = window.localStorage.getItem(CHART_COLORS_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeChartColors(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveStoredChartColors(colors: ChartColorSettings): void {
  try {
    window.localStorage.setItem(CHART_COLORS_STORAGE_KEY, JSON.stringify(colors));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}
