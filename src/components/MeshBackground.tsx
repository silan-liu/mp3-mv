import React from 'react';
import { Img, staticFile } from 'remotion';
import type { ThemeTokens } from '../types';

interface MeshBackgroundProps {
  theme: ThemeTokens;
  coverFile: string | null;
  timeInSeconds: number;
  rmsEnergy: number;
}

export const MeshBackground: React.FC<MeshBackgroundProps> = ({
  theme,
  coverFile,
  timeInSeconds,
  rmsEnergy,
}) => {
  // 16~18 秒缓慢呼吸漂移，并由 RMS 整体响度驱动光晕亮度与微缩放
  const driftX = Math.sin((timeInSeconds / 16) * Math.PI * 2) * 38;
  const driftY = Math.cos((timeInSeconds / 18) * Math.PI * 2) * 32;
  const energyBoost = 1 + rmsEnergy * 0.075;
  const glowOpacity = (coverSrc => (coverSrc ? 0.60 + rmsEnergy * 0.16 : 0.90 + rmsEnergy * 0.08))(
    coverFile,
  );
  const coverSrc = coverFile ? staticFile(coverFile) : null;

  return (
    <>
      {/* 1. 基底渐层 */}
      <div
        style={{
          position: 'absolute',
          inset: -60,
          background: theme.bgGradient,
        }}
      />

      {/* 2. 真实封面强高斯模糊色彩空气层：让封面本身的光线与色彩自然染满背景 */}
      {coverSrc ? (
        <div
          style={{
            position: 'absolute',
            inset: -140,
            transform: `translate(${(driftX * 0.65).toFixed(2)}px, ${(driftY * 0.65).toFixed(2)}px) scale(${(1.36 * energyBoost).toFixed(4)})`,
            filter:
              theme.mode === 'dark'
                ? 'blur(110px) saturate(1.55) brightness(0.68)'
                : 'blur(105px) saturate(1.48) brightness(1.06)',
            opacity: theme.mode === 'dark' ? 0.88 : 0.78,
          }}
        >
          <Img
            src={coverSrc}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        </div>
      ) : null}

      {/* 3. 主题派生多点柔和弥散光斑 */}
      <div
        style={{
          position: 'absolute',
          inset: -80,
          transform: `translate(${driftX.toFixed(2)}px, ${driftY.toFixed(2)}px) scale(${energyBoost.toFixed(4)})`,
          background: [
            `radial-gradient(ellipse 88% 58% at 86% 18%, ${theme.bgWarmBlush} 0%, transparent 74%)`,
            `radial-gradient(ellipse 74% 52% at 62% 52%, ${theme.bgWarmBlush} 0%, transparent 78%)`,
            `radial-gradient(ellipse 92% 62% at 10% 82%, ${theme.bgCoolMist} 0%, transparent 76%)`,
            `radial-gradient(ellipse 78% 48% at 16% 12%, ${theme.bgNeutralAir} 0%, transparent 70%)`,
            `radial-gradient(ellipse 75% 44% at 92% 94%, ${theme.bgBottomRight} 0%, transparent 74%)`,
          ].join(', '),
          opacity: Number(glowOpacity.toFixed(3)),
        }}
      />

      {/* 4. 明暗自适应玻璃柔雾层：稳住前景文字对比度 */}
      {coverSrc ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: theme.bgCoverOverlay,
          }}
        />
      ) : null}

      {/* 5. 极细胶片／纸质噪点，消除视频编码渐变色带 */}
      <svg
        viewBox="0 0 1080 1920"
        preserveAspectRatio="none"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: theme.mode === 'dark' ? 0.032 : 0.024,
          mixBlendMode: theme.mode === 'dark' ? 'overlay' : 'multiply',
          pointerEvents: 'none',
        }}
      >
        <filter id="mvPaperNoise">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.82"
            numOctaves={3}
            stitchTiles="stitch"
          />
        </filter>
        <rect width="1080" height="1920" filter="url(#mvPaperNoise)" />
      </svg>
    </>
  );
};
