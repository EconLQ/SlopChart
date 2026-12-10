import type { ThemeMode } from '../types';
import { isDarkColor } from '../utils/appearance';
import { DARK_CANVAS_TONE, DEFAULT_DARK_THEME } from './themes/defaultDark';
import {
  DEFAULT_CHART_COLORS,
  DEFAULT_LIGHT_THEME,
  LIGHT_CANVAS_TONE,
} from './themes/defaultLight';
import type { ApplicationTheme, CanvasToneTokens } from './themes/types';

export { DEFAULT_CHART_COLORS };
export type { ApplicationTheme, CanvasToneTokens };

export const APPLICATION_THEMES: Record<ThemeMode, ApplicationTheme> = {
  light: DEFAULT_LIGHT_THEME,
  dark: DEFAULT_DARK_THEME,
};

let activeThemeMode: ThemeMode = 'light';

export function getTheme(mode: ThemeMode = activeThemeMode): ApplicationTheme {
  return APPLICATION_THEMES[mode];
}

export function getCanvasTone(canvasBg: string): CanvasToneTokens {
  return isDarkColor(canvasBg) ? DARK_CANVAS_TONE : LIGHT_CANVAS_TONE;
}

function buildRootCssVars(theme: ApplicationTheme): Record<string, string> {
  return {
    '--bg-app': theme.colors.bgApp,
    '--bg-chrome': theme.colors.bgChrome,
    '--bg-surface': theme.colors.bgSurface,
    '--bg-subtle': theme.colors.bgSubtle,
    '--bg-hover': theme.colors.bgHover,
    '--bg-hover-strong': theme.colors.bgHoverStrong,
    '--bg-active': theme.colors.bgActive,
    '--border-color': theme.colors.border,
    '--border-subtle': theme.colors.borderSubtle,
    '--border-strong': theme.colors.borderStrong,
    '--divider-thick': theme.colors.dividerThick,
    '--text-primary': theme.colors.textPrimary,
    '--text-secondary': theme.colors.textSecondary,
    '--text-muted': theme.colors.textMuted,
    '--accent': theme.colors.accent,
    '--accent-text': theme.colors.accentText,
    '--accent-hover': theme.colors.accentHover,
    '--accent-border': theme.colors.accentBorder,
    '--up': theme.colors.up,
    '--down': theme.colors.down,
    '--badge-bg': theme.colors.badgeBg,
    '--on-accent': theme.colors.onAccent,
    '--success-bg': theme.colors.successBg,
    '--success-text': theme.colors.successText,
    '--backdrop': theme.colors.backdrop,
    '--danger-bg': theme.errorMessage.bg,
    '--danger-border': theme.errorMessage.border,
    '--danger-text': theme.errorMessage.text,
    '--input-bg': theme.inputs.bg,
    '--input-border': theme.inputs.border,
    '--input-focus-border': theme.inputs.focusBorder,
    '--input-text': theme.inputs.text,
    '--input-placeholder': theme.inputs.placeholder,
    '--font-sans': theme.fonts.sans,
    '--font-mono': theme.fonts.mono,
    '--font-size-base': theme.fonts.sizeBase,
    '--space-xs': theme.spacing.xs,
    '--space-sm': theme.spacing.sm,
    '--space-md': theme.spacing.md,
    '--space-lg': theme.spacing.lg,
    '--space-xl': theme.spacing.xl,
    '--radius-sm': theme.radii.sm,
    '--radius-md': theme.radii.md,
    '--radius-lg': theme.radii.lg,
    '--shadow-popover': theme.shadows.popover,
    '--shadow-dialog': theme.shadows.dialog,
    '--top-h': theme.layout.topHeight,
    '--left-w': theme.layout.leftWidth,
    '--right-w': theme.layout.rightWidth,
    '--right-w-compact': theme.layout.rightWidthCompact,
  };
}

export function applyTheme(mode: ThemeMode): ApplicationTheme {
  activeThemeMode = mode;
  const theme = APPLICATION_THEMES[mode];
  const root = document.documentElement;
  root.dataset.theme = theme.id;
  root.style.colorScheme = theme.colorScheme;

  const vars = buildRootCssVars(theme);
  for (const [name, value] of Object.entries(vars)) {
    root.style.setProperty(name, value);
  }
  return theme;
}

export function applyCanvasTheme(stageEl: HTMLElement, canvasBg: string): CanvasToneTokens {
  const tone = getCanvasTone(canvasBg);
  document.documentElement.style.setProperty('--chart-canvas-bg', canvasBg);
  if (stageEl.dataset.canvasTone === tone.tone) {
    return tone;
  }
  stageEl.dataset.canvasTone = tone.tone;
  stageEl.style.setProperty('--canvas-text-primary', tone.textPrimary);
  stageEl.style.setProperty('--canvas-text-secondary', tone.textSecondary);
  stageEl.style.setProperty('--canvas-text-muted', tone.textMuted);
  stageEl.style.setProperty('--canvas-pill-cache-bg', tone.pillCacheBg);
  stageEl.style.setProperty('--canvas-pill-cache-text', tone.pillCacheText);
  stageEl.style.setProperty('--canvas-pill-live-bg', tone.pillLiveBg);
  stageEl.style.setProperty('--canvas-pill-live-text', tone.pillLiveText);
  stageEl.style.setProperty('--canvas-status-backdrop', tone.statusBackdrop);
  stageEl.style.setProperty('--canvas-status-card-bg', tone.statusCardBg);
  stageEl.style.setProperty('--canvas-status-card-border', tone.statusCardBorder);
  return tone;
}

export default getTheme;
