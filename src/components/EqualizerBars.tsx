import React from 'react';
import type { ThemeTokens } from '../types';

interface EqualizerBarsProps {
  levels: number[];
  theme: ThemeTokens;
  opacity: number;
}

const MIN_BAR_HEIGHT = 10;
const MAX_BAR_HEIGHT = 56;

export const EqualizerBars: React.FC<EqualizerBarsProps> = ({
  levels,
  theme,
  opacity,
}) => {
  return (
    <div
      style={{
        marginTop: 22,
        display: 'flex',
        alignItems: 'flex-end',
        gap: 9,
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
              width: 7.5,
              height: Number(height.toFixed(2)),
              borderRadius: 99,
              background: `linear-gradient(180deg, ${theme.accentMain} 0%, ${theme.accentSoftRgba} 100%)`,
              boxShadow: `0 4px 14px ${theme.accentGlowRgba}`,
              opacity: Number(barOpacity.toFixed(3)),
            }}
          />
        );
      })}
    </div>
  );
};
