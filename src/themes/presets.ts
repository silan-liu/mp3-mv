import type { ThemeConfig, ThemePresetName, ThemeTokens } from '../types';

export const THEME_PRESETS: Record<ThemePresetName, ThemeTokens> = {
  'crimson-midnight': {
    mode: 'light',
    bgBase: '#EBE7E8',
    bgCoolMist: 'rgba(178, 238, 232, 0.92)',
    bgWarmBlush: 'rgba(243, 192, 202, 0.88)',
    bgNeutralAir: 'rgba(235, 234, 236, 0.92)',
    bgBottomRight: 'rgba(238, 214, 220, 0.68)',
    bgGradient: 'linear-gradient(155deg, #E7E7EA 0%, #EFE4E6 46%, #DCF0EE 100%)',
    bgCoverOverlay:
      'linear-gradient(160deg, rgba(248, 245, 246, 0.54) 0%, rgba(244, 234, 237, 0.42) 52%, rgba(236, 244, 244, 0.56) 100%)',
    accentMain: '#E5465D',
    accentLyric: '#D9354E',
    accentDeep: '#B3253D',
    accentSoftRgba: 'rgba(235, 112, 130, 0.62)',
    accentGlowRgba: 'rgba(229, 70, 93, 0.24)',
    vinylDiscOuterRgba: 'rgba(229, 72, 96, 0.80)',
    vinylDiscMidRgba: 'rgba(241, 108, 128, 0.68)',
    vinylDiscInnerRgba: 'rgba(218, 48, 74, 0.92)',
    vinylShadowRgba: 'rgba(196, 56, 80, 0.20)',
    vinylRingLight: '#C93850',
    vinylRingDark: '#9E1E34',
    textPrimary: '#1D1D1F',
    textSecondary: '#6B6B70',
    textTime: '#5E5E63',
    lyricDim: 'rgba(29, 29, 31, 0.28)',
    lyricPast: 'rgba(29, 29, 31, 0.34)',
    lyricNext1: 'rgba(29, 29, 31, 0.48)',
    lyricNext2: 'rgba(29, 29, 31, 0.24)',
    lyricNext3: 'rgba(29, 29, 31, 0.12)',
    railBg: 'rgba(29, 29, 31, 0.14)',
  },
  'clear-sea-salt': {
    mode: 'light',
    bgBase: '#E9EEF2',
    bgCoolMist: 'rgba(182, 222, 250, 0.92)',
    bgWarmBlush: 'rgba(248, 226, 206, 0.84)',
    bgNeutralAir: 'rgba(238, 243, 247, 0.92)',
    bgBottomRight: 'rgba(214, 234, 248, 0.72)',
    bgGradient: 'linear-gradient(155deg, #ECF1F5 0%, #E9EFF6 48%, #EBF3F0 100%)',
    bgCoverOverlay:
      'linear-gradient(160deg, rgba(244, 248, 252, 0.56) 0%, rgba(235, 244, 252, 0.44) 55%, rgba(242, 248, 250, 0.58) 100%)',
    accentMain: '#2D7FF9',
    accentLyric: '#1E6AE0',
    accentDeep: '#1A4FA8',
    accentSoftRgba: 'rgba(98, 160, 252, 0.62)',
    accentGlowRgba: 'rgba(45, 127, 249, 0.22)',
    vinylDiscOuterRgba: 'rgba(45, 127, 249, 0.78)',
    vinylDiscMidRgba: 'rgba(96, 162, 252, 0.66)',
    vinylDiscInnerRgba: 'rgba(34, 106, 224, 0.90)',
    vinylShadowRgba: 'rgba(36, 98, 198, 0.18)',
    vinylRingLight: '#286BD4',
    vinylRingDark: '#174392',
    textPrimary: '#1B2028',
    textSecondary: '#636B76',
    textTime: '#5A626D',
    lyricDim: 'rgba(27, 32, 40, 0.28)',
    lyricPast: 'rgba(27, 32, 40, 0.34)',
    lyricNext1: 'rgba(27, 32, 40, 0.48)',
    lyricNext2: 'rgba(27, 32, 40, 0.24)',
    lyricNext3: 'rgba(27, 32, 40, 0.12)',
    railBg: 'rgba(27, 32, 40, 0.14)',
  },
  'sunset-amber': {
    mode: 'light',
    bgBase: '#EFEBE6',
    bgCoolMist: 'rgba(216, 226, 244, 0.84)',
    bgWarmBlush: 'rgba(250, 212, 180, 0.90)',
    bgNeutralAir: 'rgba(244, 240, 234, 0.92)',
    bgBottomRight: 'rgba(244, 222, 202, 0.74)',
    bgGradient: 'linear-gradient(155deg, #F0ECE8 0%, #F4E9DF 48%, #E6ECF2 100%)',
    bgCoverOverlay:
      'linear-gradient(160deg, rgba(252, 247, 238, 0.46) 0%, rgba(250, 236, 216, 0.34) 54%, rgba(246, 234, 214, 0.50) 100%)',
    accentMain: '#D96B27',
    accentLyric: '#C45818',
    accentDeep: '#993E0D',
    accentSoftRgba: 'rgba(234, 142, 82, 0.62)',
    accentGlowRgba: 'rgba(217, 107, 39, 0.22)',
    vinylDiscOuterRgba: 'rgba(217, 107, 39, 0.78)',
    vinylDiscMidRgba: 'rgba(238, 144, 84, 0.66)',
    vinylDiscInnerRgba: 'rgba(196, 86, 22, 0.90)',
    vinylShadowRgba: 'rgba(176, 78, 22, 0.18)',
    vinylRingLight: '#BC5418',
    vinylRingDark: '#87360A',
    textPrimary: '#221E1B',
    textSecondary: '#6E6660',
    textTime: '#635C56',
    lyricDim: 'rgba(34, 30, 27, 0.28)',
    lyricPast: 'rgba(34, 30, 27, 0.34)',
    lyricNext1: 'rgba(34, 30, 27, 0.48)',
    lyricNext2: 'rgba(34, 30, 27, 0.24)',
    lyricNext3: 'rgba(34, 30, 27, 0.12)',
    railBg: 'rgba(34, 30, 27, 0.14)',
  },
  'twilight-iris': {
    mode: 'dark',
    bgBase: '#12101C',
    bgCoolMist: 'rgba(92, 142, 236, 0.36)',
    bgWarmBlush: 'rgba(148, 104, 255, 0.42)',
    bgNeutralAir: 'rgba(24, 20, 42, 0.72)',
    bgBottomRight: 'rgba(84, 58, 152, 0.42)',
    bgGradient: 'linear-gradient(155deg, #131120 0%, #1C1632 48%, #101A28 100%)',
    bgCoverOverlay:
      'linear-gradient(160deg, rgba(14, 12, 24, 0.56) 0%, rgba(16, 14, 30, 0.52) 55%, rgba(10, 10, 20, 0.72) 100%)',
    accentMain: '#A882FF',
    accentLyric: '#C4A8FF',
    accentDeep: '#5C32C8',
    accentSoftRgba: 'rgba(168, 130, 255, 0.62)',
    accentGlowRgba: 'rgba(168, 130, 255, 0.36)',
    vinylDiscOuterRgba: 'rgba(140, 98, 255, 0.78)',
    vinylDiscMidRgba: 'rgba(176, 144, 255, 0.66)',
    vinylDiscInnerRgba: 'rgba(108, 62, 232, 0.90)',
    vinylShadowRgba: 'rgba(10, 6, 26, 0.48)',
    vinylRingLight: '#7A4EE8',
    vinylRingDark: '#441CA8',
    textPrimary: 'rgba(255, 255, 255, 0.95)',
    textSecondary: 'rgba(255, 255, 255, 0.62)',
    textTime: 'rgba(255, 255, 255, 0.58)',
    lyricDim: 'rgba(255, 255, 255, 0.32)',
    lyricPast: 'rgba(255, 255, 255, 0.36)',
    lyricNext1: 'rgba(255, 255, 255, 0.52)',
    lyricNext2: 'rgba(255, 255, 255, 0.26)',
    lyricNext3: 'rgba(255, 255, 255, 0.14)',
    railBg: 'rgba(255, 255, 255, 0.18)',
  },
};

export function resolveTheme(config?: ThemeConfig): ThemeTokens {
  const presetName =
    config?.preset && config.preset !== 'auto'
      ? config.preset
      : 'crimson-midnight';
  const base = THEME_PRESETS[presetName] ?? THEME_PRESETS['crimson-midnight'];
  if (!config) {
    return base;
  }

  const overrides: Partial<ThemeTokens> = {};
  for (const key of Object.keys(base) as (keyof ThemeTokens)[]) {
    const val = config[key];
    if (typeof val === 'string' && val.length > 0) {
      overrides[key] = val as never;
    }
  }

  return {
    ...base,
    ...overrides,
  };
}
