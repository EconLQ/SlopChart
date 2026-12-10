import type { ChartColorSettings, ThemeMode } from '../../types';

export interface CanvasToneTokens {
  tone: 'light' | 'dark';
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  pillCacheBg: string;
  pillCacheText: string;
  pillLiveBg: string;
  pillLiveText: string;
  statusBackdrop: string;
  statusCardBg: string;
  statusCardBorder: string;
  gridLine: string;
  axisLine: string;
  axisTickText: string;
  crosshairLine: string;
  crosshairLabelBg: string;
  crosshairLabelText: string;
  overlayText: string;
  overlayTextBg: string;
}

export interface ApplicationTheme {
  id: ThemeMode;
  colorScheme: 'light' | 'dark';
  colors: {
    bgApp: string;
    bgChrome: string;
    bgSurface: string;
    bgSubtle: string;
    bgHover: string;
    bgHoverStrong: string;
    bgActive: string;
    border: string;
    borderSubtle: string;
    borderStrong: string;
    dividerThick: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accent: string;
    accentText: string;
    accentHover: string;
    accentBorder: string;
    up: string;
    down: string;
    neutral: string;
    badgeBg: string;
    onAccent: string;
    successBg: string;
    successText: string;
    backdrop: string;
  };
  errorMessage: {
    bg: string;
    border: string;
    text: string;
  };
  inputs: {
    bg: string;
    border: string;
    focusBorder: string;
    text: string;
    placeholder: string;
  };
  fonts: {
    sans: string;
    mono: string;
    sizeBase: string;
  };
  spacing: {
    xs: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
  };
  radii: {
    sm: string;
    md: string;
    lg: string;
  };
  shadows: {
    popover: string;
    dialog: string;
  };
  layout: {
    topHeight: string;
    leftWidth: string;
    rightWidth: string;
    rightWidthCompact: string;
  };
  badgePalette: readonly string[];
  chart: {
    defaultColors: ChartColorSettings;
    indicatorLines: readonly [string, string, string, string];
    noChangeVolume: string;
    areaLineColor: string;
    areaGradientTop: string;
    areaGradientBottom: string;
    areaPointRipple: string;
    separatorActiveBg: string;
    overlayLineColor: string;
  };
}
