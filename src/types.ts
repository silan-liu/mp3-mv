export interface LyricWord {
  text: string;
  start: number;
  end: number;
}

export interface LyricLine {
  time: number;
  end?: number;
  text: string;
  words?: LyricWord[];
}

export type ThemeMode = 'light' | 'dark';

export type ThemePresetName =
  | 'crimson-midnight'
  | 'clear-sea-salt'
  | 'sunset-amber'
  | 'twilight-iris';

export interface ThemeTokens {
  mode: ThemeMode;
  bgBase: string;
  bgCoolMist: string;
  bgWarmBlush: string;
  bgNeutralAir: string;
  bgBottomRight: string;
  bgGradient: string;
  bgCoverOverlay: string;
  accentMain: string;
  accentLyric: string;
  accentDeep: string;
  accentSoftRgba: string;
  accentGlowRgba: string;
  vinylDiscOuterRgba: string;
  vinylDiscMidRgba: string;
  vinylDiscInnerRgba: string;
  vinylShadowRgba: string;
  vinylRingLight: string;
  vinylRingDark: string;
  textPrimary: string;
  textSecondary: string;
  textTime: string;
  lyricDim: string;
  lyricPast: string;
  lyricNext1: string;
  lyricNext2: string;
  lyricNext3: string;
  railBg: string;
}

export interface ThemeConfig extends Partial<ThemeTokens> {
  preset?: 'auto' | ThemePresetName;
}

export interface AudioFeatureFrame {
  time: number;
  bands: number[];
  rms: number;
}

export interface AudioFeaturesPayload {
  source: string;
  fps: number;
  durationInSeconds: number;
  bpm?: number;
  bandCount?: number;
  beats?: number[];
  frames?: AudioFeatureFrame[];
  // 兼容旧版列式字段
  barCount?: number;
  bars?: number[][];
  bass?: number[];
}

export interface SongManifestItem {
  slug: string;
  compositionId: string;
  title: string;
  artist: string;
  badge: string;
  fps: number;
  durationInSeconds: number;
  hasAudio: boolean;
  audioFile: string | null;
  audioFeaturesFile: string | null;
  coverFile: string | null;
  lyrics: LyricLine[];
  theme: ThemeConfig;
}
