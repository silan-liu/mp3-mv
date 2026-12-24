import React from 'react';
import type { ThemeTokens } from '../types';
import { formatTime } from '../utils/format';

interface ProgressBarProps {
  currentTime: number;
  totalDuration: number;
  theme: ThemeTokens;
  opacity: number;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  currentTime,
  totalDuration,
  theme,
  opacity,
}) => {
  const ratio =
    totalDuration > 0 ? Math.max(0, Math.min(1, currentTime / totalDuration)) : 0;

  return (
    <div
      style={{
        marginTop: 118,
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 24,
        opacity,
      }}
    >
      <span
        style={{
          fontSize: 24,
          fontWeight: 500,
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: '0.03em',
          color: theme.textTime,
          flexShrink: 0,
          minWidth: 68,
        }}
      >
        {formatTime(currentTime)}
      </span>

      <div
        style={{
          position: 'relative',
          flex: 1,
          height: 5,
          borderRadius: 99,
          background: theme.railBg,
        }}
      >
        <div
          style={{
            position: 'relative',
            width: `${(ratio * 100).toFixed(3)}%`,
            height: '100%',
            borderRadius: 99,
            background: theme.accentMain,
          }}
        >
          <div
            style={{
              position: 'absolute',
              right: -5,
              top: '50%',
              transform: 'translateY(-50%)',
              width: 11,
              height: 11,
              borderRadius: '50%',
              background: theme.accentMain,
              boxShadow: `0 0 0 3px ${theme.accentGlowRgba}`,
            }}
          />
        </div>
      </div>

      <span
        style={{
          fontSize: 24,
          fontWeight: 500,
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: '0.03em',
          color: theme.textTime,
          flexShrink: 0,
          minWidth: 68,
          textAlign: 'right',
        }}
      >
        {formatTime(totalDuration)}
      </span>
    </div>
  );
};
