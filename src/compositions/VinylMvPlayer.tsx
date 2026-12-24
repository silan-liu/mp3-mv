import React, { useEffect, useState } from 'react';
import {
  AbsoluteFill,
  Audio,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { useAudioData, type AudioData } from '@remotion/media-utils';
import type { AudioFeaturesPayload, SongManifestItem } from '../types';
import { resolveTheme } from '../themes/presets';
import { sampleAudioLevels } from '../utils/format';
import { MeshBackground } from '../components/MeshBackground';
import { VinylDisc } from '../components/VinylDisc';
import { EqualizerBars } from '../components/EqualizerBars';
import { LyricsStage } from '../components/LyricsStage';
import { ProgressBar } from '../components/ProgressBar';

export type VinylMvPlayerProps = {
  song: SongManifestItem;
};

const featuresCache = new Map<string, AudioFeaturesPayload>();

function useLibrosaFeatures(url: string): AudioFeaturesPayload | null {
  const [data, setData] = useState<AudioFeaturesPayload | null>(
    () => featuresCache.get(url) ?? null,
  );
  const [handle] = useState<number | null>(() =>
    featuresCache.has(url) ? null : delayRender(`Loading librosa features: ${url}`),
  );

  useEffect(() => {
    if (featuresCache.has(url)) {
      if (handle !== null) continueRender(handle);
      return;
    }

    let cancelled = false;
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<AudioFeaturesPayload>;
      })
      .then((json) => {
        featuresCache.set(url, json);
        if (!cancelled) {
          setData(json);
        }
      })
      .catch(() => {
        // 读取失败时静默降级，避免阻塞渲染
      })
      .finally(() => {
        if (handle !== null) continueRender(handle);
      });

    return () => {
      cancelled = true;
    };
  }, [url, handle]);

  return data;
}

/**
 * 二分查找当前时间之前最近一个节拍点，返回快速指数衰减的卡点脉冲 [0, 1]。
 */
function computeBeatPulse(beats: number[] | undefined, currentTime: number): number {
  if (!beats || beats.length === 0) return 0;
  let lo = 0;
  let hi = beats.length - 1;
  let lastBeat = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] <= currentTime) {
      lastBeat = beats[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (lastBeat < 0) return 0;
  const dt = currentTime - lastBeat;
  if (dt > 0.45) return 0;
  return Math.exp(-dt * 10.5);
}

/**
 * 将任意长度的纯频段数组（如 librosa 标准的 8 频段）平滑线性重采样为目标柱数，实现数据与展示解耦。
 */
function resampleBands(bands: number[], targetCount: number): number[] {
  if (bands.length === 0) {
    return new Array<number>(targetCount).fill(0.03);
  }
  if (bands.length === targetCount) {
    return bands;
  }
  const out: number[] = [];
  const maxIdx = bands.length - 1;
  for (let i = 0; i < targetCount; i++) {
    const pos = targetCount === 1 ? 0 : (i / (targetCount - 1)) * maxIdx;
    const lo = Math.floor(pos);
    const hi = Math.min(maxIdx, Math.ceil(pos));
    const t = pos - lo;
    out.push(bands[lo] * (1 - t) + bands[hi] * t);
  }
  return out;
}

const DISPLAY_BAR_COUNT = 6;

function sampleFromLibrosa(
  features: AudioFeaturesPayload,
  currentTime: number,
  frame: number,
  fps: number,
  totalFrames: number,
): { bars: number[]; rmsEnergy: number; beatPulse: number } {
  const fadeOutFrames = Math.round(fps * 2.5);
  const tailFactor =
    frame > totalFrames - fadeOutFrames
      ? Math.max(0, (totalFrames - frame) / fadeOutFrames)
      : 1;

  // 新版标准三件套结构：{ frames: [{ time, bands, rms }], beats, bpm }
  if (features.frames && features.frames.length > 0) {
    const idx = Math.max(
      0,
      Math.min(features.frames.length - 1, Math.round(currentTime * features.fps)),
    );
    const entry = features.frames[idx];
    const rawBands = entry?.bands ?? [0, 0, 0, 0, 0, 0, 0, 0];
    const displayBands = resampleBands(rawBands, DISPLAY_BAR_COUNT);
    const rawRms = entry?.rms ?? 0;
    // 静音段门控 beat 脉冲，防止纯静音处误闪
    const rawBeat = computeBeatPulse(features.beats, currentTime) * Math.min(1, rawRms * 2.2);

    return {
      bars: displayBands.map((v) => Math.max(0.03, Math.min(1, v)) * tailFactor),
      rmsEnergy: Math.max(0, Math.min(1, rawRms)) * tailFactor,
      beatPulse: Math.max(0, Math.min(1, rawBeat)) * tailFactor,
    };
  }

  // 兼容旧版列式字段 { bars, bass }
  const oldBars = features.bars ?? [];
  const oldBass = features.bass ?? [];
  const idx = Math.max(
    0,
    Math.min(oldBars.length - 1, Math.round(currentTime * features.fps)),
  );
  const rawBars = oldBars[idx] ?? [0.05, 0.05, 0.05, 0.05, 0.05, 0.05];
  const rawRms = oldBass[idx] ?? 0;

  return {
    bars: rawBars.map((v) => Math.max(0.03, Math.min(1, v)) * tailFactor),
    rmsEnergy: Math.max(0, Math.min(1, rawRms)) * tailFactor,
    beatPulse: 0,
  };
}

const VinylMvPlayerView: React.FC<{
  song: SongManifestItem;
  audioSrc: string | null;
  bars: number[];
  rmsEnergy: number;
  beatPulse: number;
}> = ({ song, audioSrc, bars, rmsEnergy, beatPulse }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const theme = resolveTheme(song.theme);
  const currentTime = frame / fps;
  const totalDuration = durationInFrames / fps;

  // 片头 0–1.8s 轻盈依次入场
  const discEnter = spring({
    frame,
    fps,
    config: { damping: 24, stiffness: 90, mass: 1 },
  });
  const metaEnter = spring({
    frame: Math.max(0, frame - Math.round(fps * 0.14)),
    fps,
    config: { damping: 24, stiffness: 120, mass: 0.9 },
  });
  const eqEnter = spring({
    frame: Math.max(0, frame - Math.round(fps * 0.28)),
    fps,
    config: { damping: 24, stiffness: 120, mass: 0.9 },
  });
  const barEnter = spring({
    frame: Math.max(0, frame - Math.round(fps * 0.42)),
    fps,
    config: { damping: 24, stiffness: 120, mass: 0.9 },
  });

  // 片尾 2.5s 全屏柔和收束
  const fadeOutFrames = Math.round(fps * 2.5);
  const outroOpacity = interpolate(
    frame,
    [Math.max(0, durationInFrames - fadeOutFrames), durationInFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: theme.bgBase,
        fontFamily:
          '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif',
        WebkitFontSmoothing: 'antialiased',
        overflow: 'hidden',
      }}
    >
      {audioSrc ? <Audio src={audioSrc} /> : null}

      <AbsoluteFill style={{ opacity: outroOpacity }}>
        {/* 真实封面氛围柔化背景 + RMS 整体响度呼吸光晕 */}
        <MeshBackground
          theme={theme}
          coverFile={song.coverFile}
          timeInSeconds={currentTime}
          rmsEnergy={rmsEnergy}
        />

        {/* 右上巨幅半切彩胶唱片 + Beat 节拍微脉冲 */}
        <VinylDisc
          theme={theme}
          coverFile={song.coverFile}
          timeInSeconds={currentTime}
          enterProgress={discEnter}
          beatPulse={beatPulse}
        />

        {/* 前景主内容（统一左侧基准线 x = 108px，内容宽 864px） */}
        <div
          style={{
            position: 'relative',
            zIndex: 10,
            width: 864,
            height: 1920,
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* 左上歌名、徽章、歌手与 8 根纯频段精致音浪柱 */}
          <div
            style={{
              marginTop: 264,
              height: 210,
              maxWidth: 420,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              opacity: metaEnter,
              transform: `translateY(${((1 - metaEnter) * 18).toFixed(2)}px)`,
            }}
          >
            {song.title.length > 5 ? (
              <>
                <div
                  style={{
                    fontSize: song.title.length > 8 ? 40 : 44,
                    fontWeight: 600,
                    letterSpacing: '0.01em',
                    color: theme.textPrimary,
                    lineHeight: 1.22,
                  }}
                >
                  {song.title}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      fontSize: 30,
                      fontWeight: 400,
                      letterSpacing: '0.02em',
                      color: theme.textSecondary,
                      lineHeight: 1.3,
                    }}
                  >
                    {song.artist}
                  </div>
                  {song.badge ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: 28,
                        padding: '0 9px',
                        borderRadius: 7,
                        border: `1.6px solid ${theme.accentMain}`,
                        color: theme.accentMain,
                        fontSize: 15,
                        fontWeight: 600,
                        letterSpacing: '0.08em',
                        lineHeight: 1,
                      }}
                    >
                      {song.badge}
                    </span>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div
                    style={{
                      fontSize: 56,
                      fontWeight: 600,
                      letterSpacing: '0.01em',
                      color: theme.textPrimary,
                      lineHeight: 1.18,
                    }}
                  >
                    {song.title}
                  </div>
                  {song.badge ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: 30,
                        padding: '0 10px',
                        borderRadius: 7,
                        border: `1.8px solid ${theme.accentMain}`,
                        color: theme.accentMain,
                        fontSize: 16,
                        fontWeight: 600,
                        letterSpacing: '0.08em',
                        lineHeight: 1,
                        transform: 'translateY(1px)',
                      }}
                    >
                      {song.badge}
                    </span>
                  ) : null}
                </div>
                <div
                  style={{
                    fontSize: 31,
                    fontWeight: 400,
                    letterSpacing: '0.02em',
                    color: theme.textSecondary,
                    lineHeight: 1.3,
                  }}
                >
                  {song.artist}
                </div>
              </>
            )}

            <EqualizerBars levels={bars} theme={theme} opacity={eqEnter} />
          </div>

          {/* 中段大留白左对齐歌词（柔和逐字扫光点亮） */}
          <LyricsStage
            lyrics={song.lyrics}
            currentTime={currentTime}
            theme={theme}
          />

          {/* 底部最纯净「细进度条 + 时间戳」（高于底部 380px 安全区） */}
          <ProgressBar
            currentTime={currentTime}
            totalDuration={totalDuration}
            theme={theme}
            opacity={barEnter}
          />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const LibrosaDrivenPlayer: React.FC<{
  song: SongManifestItem;
  audioSrc: string | null;
  featuresUrl: string;
}> = ({ song, audioSrc, featuresUrl }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const features = useLibrosaFeatures(featuresUrl);

  if (features) {
    const { bars, rmsEnergy, beatPulse } = sampleFromLibrosa(
      features,
      frame / fps,
      frame,
      fps,
      durationInFrames,
    );
    return (
      <VinylMvPlayerView
        song={song}
        audioSrc={audioSrc}
        bars={bars}
        rmsEnergy={rmsEnergy}
        beatPulse={beatPulse}
      />
    );
  }

  const fallback = sampleAudioLevels(null, frame, fps, durationInFrames);
  return (
    <VinylMvPlayerView
      song={song}
      audioSrc={audioSrc}
      bars={fallback.bars}
      rmsEnergy={fallback.bassEnergy}
      beatPulse={0}
    />
  );
};

const RealtimeAudioDrivenPlayer: React.FC<{
  song: SongManifestItem;
  audioSrc: string;
}> = ({ song, audioSrc }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const audioData: AudioData | null = useAudioData(audioSrc);
  const { bars, bassEnergy } = sampleAudioLevels(
    audioData,
    frame,
    fps,
    durationInFrames,
  );

  return (
    <VinylMvPlayerView
      song={song}
      audioSrc={audioSrc}
      bars={bars}
      rmsEnergy={bassEnergy}
      beatPulse={0}
    />
  );
};

const FallbackPlayer: React.FC<{ song: SongManifestItem }> = ({ song }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { bars, bassEnergy } = sampleAudioLevels(null, frame, fps, durationInFrames);
  return (
    <VinylMvPlayerView
      song={song}
      audioSrc={null}
      bars={bars}
      rmsEnergy={bassEnergy}
      beatPulse={0}
    />
  );
};

export const VinylMvPlayer: React.FC<VinylMvPlayerProps> = ({ song }) => {
  const audioSrc = song.hasAudio && song.audioFile ? staticFile(song.audioFile) : null;

  if (song.audioFeaturesFile) {
    return (
      <LibrosaDrivenPlayer
        song={song}
        audioSrc={audioSrc}
        featuresUrl={staticFile(song.audioFeaturesFile)}
      />
    );
  }

  if (audioSrc) {
    return <RealtimeAudioDrivenPlayer song={song} audioSrc={audioSrc} />;
  }

  return <FallbackPlayer song={song} />;
};
