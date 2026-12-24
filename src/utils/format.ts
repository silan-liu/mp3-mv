import { visualizeAudio, type AudioData } from '@remotion/media-utils';
import type { LyricLine } from '../types';

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function findActiveLyricIndex(lyrics: LyricLine[], currentTime: number): number {
  if (lyrics.length === 0) {
    return -1;
  }
  let active = -1;
  for (let i = 0; i < lyrics.length; i++) {
    if (currentTime >= lyrics[i].time) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

interface BandSpec {
  from: number;
  to: number;
  minDb: number;
  maxDb: number;
}

// 6 个对数划分频段（按视觉山峰轮廓排布：中间承接鼓点与人声主能量，两侧承接吉他与清脆高频）
const DISPLAY_BANDS: BandSpec[] = [
  { from: 18, to: 28, minDb: -56, maxDb: -26 }, // 左侧：清脆中高音
  { from: 3, to: 5, minDb: -44, maxDb: -18 },   // 中左：低中频贝斯
  { from: 1, to: 2, minDb: -42, maxDb: -15 },   // 核心左：低频鼓点
  { from: 6, to: 10, minDb: -48, maxDb: -20 },  // 核心右：人声主体
  { from: 11, to: 17, minDb: -52, maxDb: -23 }, // 中右：人声泛音
  { from: 29, to: 44, minDb: -60, maxDb: -31 }, // 右侧：高频空气感
];

function avgRange(arr: number[], from: number, to: number): number {
  let sum = 0;
  let count = 0;
  const end = Math.min(to, arr.length - 1);
  for (let i = from; i <= end; i++) {
    sum += arr[i] ?? 0;
    count++;
  }
  return count > 0 ? sum / count : 0;
}

function toNormalizedDb(amplitude: number, minDb: number, maxDb: number): number {
  if (amplitude <= 1e-6) return 0;
  const db = 20 * Math.log10(amplitude);
  const norm = (db - minDb) / (maxDb - minDb);
  return Math.max(0, Math.min(1, norm));
}

/**
 * 专业电平表风格频谱采样：
 * - 用 dB 对数刻度均衡低/中/高频数量级差异，适配绝大多数 MP3 响度
 * - 采用「快起慢落（Attack / Release）」包络，鼓点瞬间干脆弹起、回落柔和顺滑
 */
export function sampleAudioLevels(
  audioData: AudioData | null,
  frame: number,
  fps: number,
  totalFrames: number,
): { bars: number[]; bassEnergy: number } {
  const barCount = DISPLAY_BANDS.length;

  const fadeOutFrames = Math.round(fps * 2.5);
  const tailFactor =
    frame > totalFrames - fadeOutFrames
      ? Math.max(0, (totalFrames - frame) / fadeOutFrames)
      : 1;

  if (!audioData) {
    const t = frame / fps;
    const phases = [0.2, 1.4, 2.5, 0.8, 3.1, 1.9];
    const speeds = [2.6, 3.4, 3.0, 3.8, 2.8, 2.3];
    const weights = [0.62, 0.88, 1.0, 0.94, 0.78, 0.56];
    const bars = phases.map((p, i) => {
      const wave =
        0.48 +
        0.34 * Math.sin(t * speeds[i] + p) +
        0.18 * Math.sin(t * (speeds[i] * 1.65) + p * 2.1);
      return Math.max(0.08, Math.min(1, wave * weights[i])) * tailFactor;
    });
    const bassEnergy = (0.5 + 0.5 * Math.sin(t * 1.8)) * tailFactor;
    return { bars, bassEnergy };
  }

  // 快起慢落衰减包络：当前帧立刻响应，前 4 帧按指数衰减托住回落
  const decayFactors = [1.0, 0.82, 0.66, 0.50, 0.34];
  const peakBars = new Array<number>(barCount).fill(0);
  let peakBass = 0;

  for (let k = 0; k < decayFactors.length; k++) {
    const sampleFrame = Math.max(0, frame - k);
    const spectrum = visualizeAudio({
      fps,
      frame: sampleFrame,
      audioData,
      numberOfSamples: 64,
      smoothing: false,
    });

    const decay = decayFactors[k];
    for (let i = 0; i < barCount; i++) {
      const spec = DISPLAY_BANDS[i];
      const mag = avgRange(spectrum, spec.from, spec.to);
      const norm = toNormalizedDb(mag, spec.minDb, spec.maxDb);
      // 轻度拉伸对比度，让强拍与弱拍层次鲜明
      const dynamic = Math.pow(norm, 1.18) * decay;
      if (dynamic > peakBars[i]) {
        peakBars[i] = dynamic;
      }
    }

    const bassMag = avgRange(spectrum, 1, 3);
    const bassNorm = toNormalizedDb(bassMag, -42, -16) * decay;
    if (bassNorm > peakBass) {
      peakBass = bassNorm;
    }
  }

  return {
    bars: peakBars.map((v) => Math.max(0.04, Math.min(1, v)) * tailFactor),
    bassEnergy: Math.max(0, Math.min(1, peakBass)) * tailFactor,
  };
}
