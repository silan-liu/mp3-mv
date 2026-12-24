import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { LyricLine, LyricWord, ThemeTokens } from '../types';
import { findActiveLyricIndex } from '../utils/format';

interface LyricsStageProps {
  lyrics: LyricLine[];
  currentTime: number;
  theme: ThemeTokens;
}

const ROW_STEP = 104;
const FOCUS_Y = 176;
const BASE_FONT_SIZE = 50;

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function resolveLineWords(
  line: LyricLine,
  nextLine: LyricLine | undefined,
): LyricWord[] {
  if (line.words && line.words.length > 0) {
    return line.words;
  }
  const chars = Array.from(line.text);
  if (chars.length === 0) return [];
  const start = line.time;
  const fallbackEnd = nextLine
    ? Math.max(start + 0.8, nextLine.time - 0.15)
    : start + Math.max(2.0, chars.length * 0.28);
  const end = line.end && line.end > start ? line.end : fallbackEnd;
  const step = (end - start) / chars.length;

  return chars.map((ch, idx) => ({
    text: ch,
    start: start + idx * step,
    end: start + (idx + 1) * step,
  }));
}

const KaraokeWord: React.FC<{
  word: LyricWord;
  currentTime: number;
  theme: ThemeTokens;
}> = ({ word, currentTime, theme }) => {
  if (!word.text.trim()) {
    return <span style={{ whiteSpace: 'pre' }}>{word.text}</span>;
  }

  // 前后各延展柔和缓冲时间并用 smoothstep 缓动，让光带漫过字面如水彩般温润，彻底取消单字上下跳动
  const softLead = 0.06;
  const softTail = 0.10;
  const start = word.start - softLead;
  const duration = Math.max(0.22, word.end - word.start + softLead + softTail);
  const progress = smoothstep((currentTime - start) / duration);

  if (progress <= 0) {
    return (
      <span
        style={{
          display: 'inline-block',
          color: theme.lyricDim,
        }}
      >
        {word.text}
      </span>
    );
  }

  if (progress >= 1) {
    return (
      <span
        style={{
          display: 'inline-block',
          color: theme.accentLyric,
          textShadow: `0 2px 14px ${theme.accentGlowRgba}`,
        }}
      >
        {word.text}
      </span>
    );
  }

  // 68% 宽羽化渐变扫光，字与字之间衔接柔和自然
  const feather = 68;
  const sweepCenter = progress * (100 + feather) - feather / 2;
  const stopLit = Math.max(0, Math.min(100, sweepCenter - feather / 2));
  const stopDim = Math.max(0, Math.min(100, sweepCenter + feather / 2));

  return (
    <span
      style={{
        display: 'inline-block',
        backgroundImage: `linear-gradient(90deg, ${theme.accentLyric} 0%, ${theme.accentLyric} ${stopLit.toFixed(1)}%, ${theme.lyricDim} ${stopDim.toFixed(1)}%, ${theme.lyricDim} 100%)`,
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        filter: `drop-shadow(0 2px 10px ${theme.accentGlowRgba})`,
      }}
    >
      {word.text}
    </span>
  );
};

export const LyricsStage: React.FC<LyricsStageProps> = ({
  lyrics,
  currentTime,
  theme,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const activeIndex = findActiveLyricIndex(lyrics, currentTime);

  const firstLyricTime = lyrics[0]?.time ?? 0;
  const stageReveal =
    lyrics.length === 0
      ? 0
      : smoothstep((currentTime - (firstLyricTime - 1.5)) / 0.9);

  const effectiveIndex = Math.max(0, activeIndex);
  const currentStartFrame =
    activeIndex >= 0 ? Math.round(lyrics[activeIndex].time * fps) : 0;

  // 高阻尼柔和弹簧（无回弹过冲），同时驱动列表滚动与当前行平滑缩放
  const transitionProgress =
    activeIndex > 0
      ? spring({
          frame: Math.max(0, frame - currentStartFrame),
          fps,
          config: { damping: 32, stiffness: 110, mass: 1.05 },
        })
      : 1;

  const animatedIndex =
    activeIndex > 0 ? activeIndex - 1 + transitionProgress : effectiveIndex;

  const listTranslateY = FOCUS_Y - animatedIndex * ROW_STEP;

  return (
    <div
      style={{
        position: 'relative',
        marginTop: 296,
        height: 556,
        width: '100%',
        overflow: 'hidden',
        opacity: stageReveal,
        WebkitMaskImage:
          'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 14%, #000000 28%, #000000 76%, rgba(0,0,0,0.55) 90%, transparent 100%)',
        maskImage:
          'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.85) 14%, #000000 28%, #000000 76%, rgba(0,0,0,0.55) 90%, transparent 100%)',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          transform: `translateY(${listTranslateY.toFixed(2)}px)`,
        }}
      >
        {lyrics.map((line, index) => {
          const offset = index - activeIndex;
          const isActive = index === activeIndex;

          if (Math.abs(offset) > 5) {
            return null;
          }

          // 所有行统一基准字号 + 基于连续滚动距离的平滑微缩放（0.82 ~ 1.0），彻底消除切行时的字号硬跳
          const dist = Math.abs(index - animatedIndex);
          const scale =
            dist <= 1
              ? 1 - dist * 0.14
              : Math.max(0.78, 0.86 - (dist - 1) * 0.04);

          if (isActive) {
            const words = resolveLineWords(line, lyrics[index + 1]);
            return (
              <div
                key={`${line.time}-${index}`}
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: index * ROW_STEP,
                  height: ROW_STEP,
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  fontSize: BASE_FONT_SIZE,
                  fontWeight: 600,
                  lineHeight: 1.3,
                  letterSpacing: '0.015em',
                  transformOrigin: 'left center',
                  transform: `scale(${scale.toFixed(4)})`,
                }}
              >
                {words.map((word, wIdx) => (
                  <KaraokeWord
                    key={wIdx}
                    word={word}
                    currentTime={currentTime}
                    theme={theme}
                  />
                ))}
              </div>
            );
          }

          let fontWeight: 400 | 500 = 400;
          let color = theme.lyricNext3;

          if (offset === -1) {
            fontWeight = 500;
            color = theme.lyricPast;
          } else if (offset === 1) {
            fontWeight = 500;
            color = theme.lyricNext1;
          } else if (offset === 2) {
            fontWeight = 400;
            color = theme.lyricNext2;
          } else if (offset === -2 || offset === 3) {
            fontWeight = 400;
            color = theme.lyricNext3;
          } else {
            color = 'transparent';
          }

          return (
            <div
              key={`${line.time}-${index}`}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: index * ROW_STEP,
                height: ROW_STEP,
                display: 'flex',
                alignItems: 'center',
                fontSize: BASE_FONT_SIZE,
                fontWeight,
                color,
                lineHeight: 1.3,
                letterSpacing: '0.015em',
                transformOrigin: 'left center',
                transform: `scale(${scale.toFixed(4)})`,
                whiteSpace: 'normal',
                wordBreak: 'break-word',
              }}
            >
              {line.text}
            </div>
          );
        })}
      </div>
    </div>
  );
};
