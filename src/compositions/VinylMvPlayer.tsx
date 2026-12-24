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
        // 读取失败时回退静默，避免卡死渲染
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

function sampleFromLibrosa(
  features: AudioFeaturesPayload,
  currentTime: number,
  frame: number,
  fps: number,
  totalFrames: number,
): { bars: number[]; bassEnergy: number } {
  const fadeOutFrames = Math.round(fps * 2.5);
  const tailFactor =
    frame > totalFrames - fadeOutFrames
      ? Math.max(0, (totalFrames - frame) / fadeOutFrames)
      : 1;

  const idx = Math.max(
    0,
    Math.min(features.bars.length - 1, Math.round(currentTime * features.fps)),
  );
  const rawBars = features.bars[idx] ?? [0.05, 0.05, 0.05, 0.05, 0.05, 0.05];
  const rawBass = features.bass[idx] ?? 0;

  return {
    bars: rawBars.map((v) => Math.max(0.03, Math.min(1, v)) * tailFactor),
    bassEnergy: Math.max(0, Math.min(1, rawBass)) * tailFactor,
  };
}

const VinylMvPlayerView: React.FC<{
  song: SongManifestItem;
  audioSrc: string | null;
  bars: number[];
  bassEnergy: number;
}> = ({ song, audioSrc, bars, bassEnergy }) => {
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
        {/* 真实封面氛围柔化背景 + 明暗自适应遮罩 */}
        <MeshBackground
          theme={theme}
          coverFile={song.coverFile}
          timeInSeconds={currentTime}
          bassEnergy={bassEnergy}
        />

        {/* 右上巨幅半切彩胶唱片 */}
        <VinylDisc
          theme={theme}
          coverFile={song.coverFile}
          timeInSeconds={currentTime}
          enterProgress={discEnter}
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
          {/* 左上歌名、徽章、歌手与 6 根 librosa 真实音浪柱 */}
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

  const { bars, bassEnergy } = features
    ? sampleFromLibrosa(features, frame / fps, frame, fps, durationInFrames)
    : sampleAudioLevels(null, frame, fps, durationInFrames);

  return (
    <VinylMvPlayerView
      song={song}
      audioSrc={audioSrc}
      bars={bars}
      bassEnergy={bassEnergy}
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
      bassEnergy={bassEnergy}
    />
  );
};

export const VinylMvPlayer: React.FC<VinylMvPlayerProps> = ({ song }) => {
  const audioSrc = song.hasAudio && song.audioFile ? staticFile(song.audioFile) : null;

  // 优先读取 librosa 离线提取的真实音频特征 JSON，零重复 FFT 计算且全曲动态更稳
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

  return (
    <FallbackPlayer song={song} />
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
      bassEnergy={bassEnergy}
    />
  );
};
