import React, { useMemo } from 'react';
import { Img, staticFile } from 'remotion';
import type { ThemeTokens } from '../types';

interface VinylDiscProps {
  theme: ThemeTokens;
  coverFile: string | null;
  timeInSeconds: number;
  enterProgress: number;
  beatPulse: number;
}

const DISC_SIZE = 990;
const INNER_RING_SIZE = 716;
const COVER_SIZE = 636;
const ROTATION_SECONDS_PER_TURN = 18;

export const VinylDisc: React.FC<VinylDiscProps> = ({
  theme,
  coverFile,
  timeInSeconds,
  enterProgress,
  beatPulse,
}) => {
  const rotationDeg = (timeInSeconds / ROTATION_SECONDS_PER_TURN) * 360;
  const slideOffset = (1 - enterProgress) * 90;
  // Beat 节拍卡点极克制脉冲：每拍瞬间轻微呼吸（最大 +0.8%）+ 外缘微光柔和扩散
  const pulseScale = 1 + beatPulse * 0.008;
  const shadowBlur = 46 + beatPulse * 18;

  // 预生成致密同心唱片沟槽（渲染确定性 100%，不依赖 Canvas 异步绘制）
  const grooves = useMemo(() => {
    const items: Array<{ r: number; stroke: string; width: number }> = [];
    const innerR = 360;
    const outerR = 491;
    for (let r = innerR; r < outerR; r += 2.1) {
      const t = (r - innerR) / (outerR - innerR);
      const wave = Math.sin(r * 0.19) * 0.5 + 0.5;
      const fine = Math.sin(r * 0.73) * 0.5 + 0.5;
      const isTrackGap = Math.abs(r - 406) < 1.8 || Math.abs(r - 454) < 1.8;

      if (isTrackGap) {
        items.push({ r, stroke: 'rgba(255, 232, 238, 0.18)', width: 2.0 });
      } else if (fine > 0.52) {
        const alpha = (0.045 + 0.055 * wave * Math.sin(t * Math.PI)).toFixed(3);
        items.push({ r, stroke: `rgba(255, 224, 232, ${alpha})`, width: 0.95 });
      } else {
        const alpha = (0.045 + 0.055 * wave).toFixed(3);
        items.push({ r, stroke: `rgba(120, 18, 38, ${alpha})`, width: 0.95 });
      }
    }
    return items;
  }, []);

  return (
    <div
      style={{
        position: 'absolute',
        left: 500,
        top: -230,
        width: DISC_SIZE,
        height: DISC_SIZE,
        zIndex: 5,
        opacity: enterProgress,
        transform: `translate(${slideOffset.toFixed(2)}px, ${(-slideOffset * 0.6).toFixed(2)}px) scale(${pulseScale.toFixed(4)})`,
        filter: `drop-shadow(-18px 26px ${shadowBlur.toFixed(1)}px ${theme.vinylShadowRgba})`,
      }}
    >
      <div
        style={{
          position: 'relative',
          width: DISC_SIZE,
          height: DISC_SIZE,
          borderRadius: '50%',
          overflow: 'hidden',
          background: `radial-gradient(circle at 50% 50%, ${theme.vinylDiscInnerRgba} 0%, ${theme.vinylDiscOuterRgba} 64%, ${theme.vinylDiscMidRgba} 84%, ${theme.vinylDiscOuterRgba} 96%, ${theme.vinylDiscInnerRgba} 100%)`,
          boxShadow:
            'inset 0 0 0 2px rgba(255, 255, 255, 0.34), inset 0 0 40px rgba(255, 210, 220, 0.24)',
        }}
      >
        {/* 旋转层：沟槽 + 深色内环 + 圆形专辑封面 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transform: `rotate(${rotationDeg.toFixed(3)}deg)`,
          }}
        >
          <svg
            width={DISC_SIZE}
            height={DISC_SIZE}
            viewBox={`0 0 ${DISC_SIZE} ${DISC_SIZE}`}
            style={{ position: 'absolute', inset: 0, display: 'block' }}
          >
            {grooves.map((g, idx) => (
              <circle
                key={idx}
                cx={DISC_SIZE / 2}
                cy={DISC_SIZE / 2}
                r={g.r}
                fill="none"
                stroke={g.stroke}
                strokeWidth={g.width}
              />
            ))}
          </svg>

          {/* 中圈深色过渡环 */}
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              transform: 'translate(-50%, -50%)',
              width: INNER_RING_SIZE,
              height: INNER_RING_SIZE,
              borderRadius: '50%',
              background: `linear-gradient(135deg, ${theme.vinylRingLight} 0%, ${theme.accentDeep} 55%, ${theme.vinylRingDark} 100%)`,
              boxShadow:
                '0 0 0 1.5px rgba(255, 255, 255, 0.16), inset 0 8px 24px rgba(0, 0, 0, 0.22)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* 正圆形封面 */}
            <div
              style={{
                position: 'relative',
                width: COVER_SIZE,
                height: COVER_SIZE,
                borderRadius: '50%',
                overflow: 'hidden',
                background: '#14080C',
                boxShadow:
                  '0 12px 32px rgba(45, 5, 12, 0.36), inset 0 0 0 1.5px rgba(255, 255, 255, 0.14)',
              }}
            >
              {coverFile ? (
                <Img
                  src={staticFile(coverFile)}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    display: 'block',
                  }}
                />
              ) : (
                <DefaultCoverArtwork theme={theme} />
              )}
            </div>
          </div>
        </div>

        {/* 静止光影层：外盘斜向丝绸反光（不随唱片旋转，制造实体光学立体感） */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            background:
              'conic-gradient(from -27deg at 50% 50%, rgba(255,255,255,0) 0deg, rgba(255,232,238,0.06) 58deg, rgba(255,244,248,0.24) 102deg, rgba(255,220,230,0.06) 132deg, rgba(110,14,32,0.10) 180deg, rgba(255,240,244,0.26) 232deg, rgba(255,220,230,0.08) 268deg, rgba(110,14,32,0.08) 316deg, rgba(255,255,255,0) 360deg)',
            WebkitMaskImage:
              'radial-gradient(circle at 50% 50%, transparent 0px, transparent 358px, black 360px, black 495px)',
            maskImage:
              'radial-gradient(circle at 50% 50%, transparent 0px, transparent 358px, black 360px, black 495px)',
            pointerEvents: 'none',
          }}
        />

        {/* 外缘晶莹折射高光圈 */}
        <div
          style={{
            position: 'absolute',
            inset: 2,
            borderRadius: '50%',
            border: '2.5px solid rgba(255, 238, 242, 0.34)',
            pointerEvents: 'none',
          }}
        />

        {/* 静止封面光泽扫过层 */}
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: COVER_SIZE,
            height: COVER_SIZE,
            borderRadius: '50%',
            background:
              'linear-gradient(128deg, rgba(255, 255, 255, 0.16) 0%, transparent 38%, transparent 72%, rgba(0, 0, 0, 0.22) 100%)',
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
};

const DefaultCoverArtwork: React.FC<{ theme: ThemeTokens }> = ({ theme }) => (
  <svg
    viewBox="0 0 640 640"
    xmlns="http://www.w3.org/2000/svg"
    style={{ width: '100%', height: '100%', display: 'block' }}
  >
    <defs>
      <radialGradient id="defaultCoverMain" cx="62%" cy="44%" r="64%">
        <stop offset="0%" stopColor={theme.accentMain} />
        <stop offset="50%" stopColor={theme.accentDeep} />
        <stop offset="100%" stopColor="#12070A" />
      </radialGradient>
      <linearGradient id="defaultCoverSlash" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.48" />
        <stop offset="55%" stopColor={theme.accentMain} stopOpacity="0.72" />
        <stop offset="100%" stopColor="#12070A" stopOpacity="0.15" />
      </linearGradient>
      <filter id="defaultArtBlur" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="20" />
      </filter>
    </defs>
    <rect width="640" height="640" fill="url(#defaultCoverMain)" />
    <circle cx="240" cy="400" r="176" fill="#0B0508" opacity="0.76" />
    <circle
      cx="240"
      cy="400"
      r="176"
      fill="none"
      stroke="rgba(255, 255, 255, 0.24)"
      strokeWidth="2"
    />
    <path
      d="M-20 450 Q180 280 390 360 T660 220 L660 660 L-20 660 Z"
      fill="#0A0407"
      opacity="0.60"
    />
    <path
      d="M40 520 C190 320, 310 470, 520 210"
      fill="none"
      stroke="url(#defaultCoverSlash)"
      strokeWidth="44"
      strokeLinecap="round"
      opacity="0.82"
      filter="url(#defaultArtBlur)"
    />
    <path
      d="M68 518 C210 342, 322 462, 512 224"
      fill="none"
      stroke="rgba(255, 255, 255, 0.45)"
      strokeWidth="2.5"
    />
    <circle cx="206" cy="396" r="56" fill="#FFF2EC" opacity="0.92" />
    <circle cx="222" cy="384" r="50" fill="#180A10" opacity="0.88" />
  </svg>
);
