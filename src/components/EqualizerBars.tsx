import React from 'react';
import type { ThemeTokens } from '../types';

interface EqualizerBarsProps {
  levels: number[];
  theme: ThemeTokens;
  opacity: number;
}

const MIN_BAR_HEIGHT = 10;
const MAX_BAR_HEIGHT = 54;

export const EqualizerBars: React.FC<EqualizerBarsProps> = ({
  levels,
  theme,
  opacity,
}) => {
  // 8 根时自动微调宽度与间距，保持精致紧凑体量（约 97px 宽）
  const isDense = levels.length >= 8;
  const barWidth = isDense ? 6 : 7.5;
  const gap = isDense ? 7 : 9;

  return (
    <div
      style={{
        marginTop: 22,
        display: 'flex',
        alignItems: 'flex-end',
        gap,
        height: MAX_BAR_HEIGHT,
        opacity,
      }}
    >
      {levels.map((level, idx) => {
        const clamped = Math.max(0, Math.min(1, level));
        const height = MIN_BAR_HEIGHT + clamped * (MAX_BAR_HEIGHT - MIN_BAR_HEIGHT);
        const barOpacity = 0.62 + clamped * 0.38;

        return (
          <div
            key={idx}
            style={{
              width: barWidth,
              height: Number(height.toFixed(2)),
              borderRadius: 99,
              background: `linear-gradient(180deg, ${theme.accentMain} 0%, ${theme.accentSoftRgba} 100%)`,
              boxShadow: `0 4px 12px ${theme.accentGlowRgba}`,
              opacity: Number(barOpacity.toFixed(3)),
            }}
          />
        );
      })}
    </div>
  );
};
