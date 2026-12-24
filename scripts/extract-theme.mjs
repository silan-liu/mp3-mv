import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;

  if (d === 0) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return { h: (h * 60 + 360) % 360, s, l };
}

function hslToRgb(h, s, l) {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

function hslToHex(h, s, l) {
  const [r, g, b] = hslToRgb(h, s, l);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function hslToRgba(h, s, l, alpha) {
  const [r, g, b] = hslToRgb(h, s, l);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function hueDistance(a, b) {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function sampleCoverPixels(imagePath) {
  const tmpBmp = path.join(
    os.tmpdir(),
    `ai-mv-cover-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.bmp`,
  );
  try {
    const res = spawnSync(
      'sips',
      ['-z', '48', '48', '-s', 'format', 'bmp', imagePath, '--out', tmpBmp],
      { stdio: 'ignore' },
    );
    if (res.status !== 0 || !fs.existsSync(tmpBmp)) {
      return null;
    }

    const buf = fs.readFileSync(tmpBmp);
    if (buf.length < 54 || buf[0] !== 0x42 || buf[1] !== 0x4d) {
      return null;
    }

    const pixelOffset = buf.readUInt32LE(10);
    const width = buf.readInt32LE(18);
    const height = Math.abs(buf.readInt32LE(22));
    const bpp = buf.readUInt16LE(28);
    if (bpp !== 24 && bpp !== 32) {
      return null;
    }

    const bytesPerPixel = bpp / 8;
    const rowStride = Math.floor((bpp * width + 31) / 32) * 4;
    const pixels = [];

    for (let y = 0; y < height; y++) {
      const rowStart = pixelOffset + y * rowStride;
      for (let x = 0; x < width; x++) {
        const idx = rowStart + x * bytesPerPixel;
        if (idx + 2 >= buf.length) continue;
        pixels.push([buf[idx + 2], buf[idx + 1], buf[idx]]);
      }
    }
    return pixels;
  } finally {
    if (fs.existsSync(tmpBmp)) {
      fs.rmSync(tmpBmp, { force: true });
    }
  }
}

/**
 * 从封面像素提取：
 * 1. 封面明暗气质（avgLum < 0.34 自动切暗底模式，>= 0.34 走温暖／通透亮底模式）
 * 2. 主色相 H1 与封面真实次色相 H2（不再强行补固定浅蓝，让背景忠实呈现每张封面独有的温度与色彩氛围）
 */
export function extractThemeFromCover(imagePath) {
  const pixels = sampleCoverPixels(imagePath);
  if (!pixels || pixels.length === 0) {
    return null;
  }

  const BUCKET_COUNT = 24;
  const buckets = Array.from({ length: BUCKET_COUNT }, () => ({
    weight: 0,
    sinSum: 0,
    cosSum: 0,
    satSum: 0,
  }));

  let colorfulPixels = 0;
  let lumSum = 0;

  for (const [r, g, b] of pixels) {
    lumSum += (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    const { h, s, l } = rgbToHsl(r, g, b);
    if (s < 0.16 || l < 0.08 || l > 0.93) {
      continue;
    }
    colorfulPixels++;

    const lumScore = Math.max(0.2, 1 - Math.abs(l - 0.50) * 1.25);
    const weight = Math.pow(s, 1.65) * lumScore;

    const bucketIdx = Math.floor((h / 360) * BUCKET_COUNT) % BUCKET_COUNT;
    const rad = (h * Math.PI) / 180;
    buckets[bucketIdx].weight += weight;
    buckets[bucketIdx].sinSum += Math.sin(rad) * weight;
    buckets[bucketIdx].cosSum += Math.cos(rad) * weight;
    buckets[bucketIdx].satSum += s * weight;
  }

  if (colorfulPixels / pixels.length < 0.025) {
    return null;
  }

  const avgLum = lumSum / pixels.length;
  const mode = avgLum < 0.34 ? 'dark' : 'light';

  const ranked = buckets
    .map((b, idx) => ({
      idx,
      weight: b.weight,
      hue:
        b.weight > 0
          ? ((Math.atan2(b.sinSum, b.cosSum) * 180) / Math.PI + 360) % 360
          : (idx + 0.5) * (360 / BUCKET_COUNT),
      avgSat: b.weight > 0 ? b.satSum / b.weight : 0,
    }))
    .filter((b) => b.weight > 0)
    .sort((a, b) => b.weight - a.weight);

  if (ranked.length === 0) {
    return null;
  }

  const primary = ranked[0];
  const h1 = primary.hue;

  // 优先取封面里真实存在的相邻或次要色相；单色封面则取邻近温暖／冷调色相（+28°），强化封面独特氛围而非千篇一律补浅蓝
  const secondaryCandidate = ranked.find(
    (b) => hueDistance(b.hue, h1) >= 40 && b.weight >= primary.weight * 0.08,
  );
  const h2 = secondaryCandidate ? secondaryCandidate.hue : (h1 + 26) % 360;

  const isPerceptuallyBright = h1 >= 24 && h1 <= 178;
  const mainS = Math.min(0.84, Math.max(0.66, primary.avgSat * 0.96));

  let tokens;

  if (mode === 'dark') {
    const mainL = isPerceptuallyBright ? 0.62 : 0.66;
    const lyricL = Math.min(0.78, mainL + 0.10);
    const deepL = 0.32;

    tokens = {
      mode: 'dark',
      bgBase: hslToHex(h1, 0.24, 0.09),
      bgCoolMist: hslToRgba(h2, 0.60, 0.42, 0.36),
      bgWarmBlush: hslToRgba(h1, 0.68, 0.46, 0.44),
      bgNeutralAir: hslToRgba(h1, 0.22, 0.14, 0.62),
      bgBottomRight: hslToRgba(h1, 0.46, 0.28, 0.42),
      bgGradient: `linear-gradient(155deg, ${hslToHex(h1, 0.24, 0.10)} 0%, ${hslToHex(h1, 0.32, 0.14)} 52%, ${hslToHex(h2, 0.28, 0.10)} 100%)`,
      bgCoverOverlay: `linear-gradient(160deg, ${hslToRgba(h1, 0.26, 0.08, 0.48)} 0%, ${hslToRgba(h1, 0.22, 0.10, 0.44)} 52%, ${hslToRgba(h2, 0.26, 0.06, 0.68)} 100%)`,
      accentMain: hslToHex(h1, mainS, mainL),
      accentLyric: hslToHex(h1, Math.min(0.90, mainS + 0.06), lyricL),
      accentDeep: hslToHex(h1, Math.min(0.76, mainS), deepL),
      accentSoftRgba: hslToRgba(h1, mainS, Math.min(0.74, mainL + 0.08), 0.62),
      accentGlowRgba: hslToRgba(h1, mainS, lyricL, 0.42),
      vinylDiscOuterRgba: hslToRgba(h1, mainS, mainL - 0.08, 0.80),
      vinylDiscMidRgba: hslToRgba(h1, mainS, mainL + 0.02, 0.68),
      vinylDiscInnerRgba: hslToRgba(h1, mainS, mainL - 0.14, 0.92),
      vinylShadowRgba: 'rgba(4, 6, 12, 0.52)',
      vinylRingLight: hslToHex(h1, Math.min(0.76, mainS), 0.42),
      vinylRingDark: hslToHex(h1, Math.min(0.78, mainS), 0.24),
      textPrimary: 'rgba(255, 255, 255, 0.95)',
      textSecondary: 'rgba(255, 255, 255, 0.64)',
      textTime: 'rgba(255, 255, 255, 0.58)',
      lyricDim: 'rgba(255, 255, 255, 0.34)',
      lyricPast: 'rgba(255, 255, 255, 0.36)',
      lyricNext1: 'rgba(255, 255, 255, 0.54)',
      lyricNext2: 'rgba(255, 255, 255, 0.26)',
      lyricNext3: 'rgba(255, 255, 255, 0.14)',
      railBg: 'rgba(255, 255, 255, 0.20)',
    };
  } else {
    // 亮底模式：提高真实色彩温度与浓度（明度 82%~88%，饱和度 46%~66%），让背景真正染出封面的独特情绪
    const mainL = isPerceptuallyBright ? 0.46 : 0.53;
    const lyricL = isPerceptuallyBright ? 0.40 : 0.47;
    const deepL = Math.max(0.27, mainL - 0.14);
    const ringLightL = Math.max(0.33, mainL - 0.07);
    const ringDarkL = Math.max(0.22, mainL - 0.19);

    tokens = {
      mode: 'light',
      bgBase: hslToHex(h1, 0.28, 0.88),
      bgCoolMist: hslToRgba(h2, 0.58, 0.80, 0.78),
      bgWarmBlush: hslToRgba(h1, 0.72, 0.78, 0.78),
      bgNeutralAir: hslToRgba(h1, 0.32, 0.92, 0.72),
      bgBottomRight: hslToRgba(h1, 0.56, 0.80, 0.74),
      bgGradient: `linear-gradient(155deg, ${hslToHex(h1, 0.26, 0.91)} 0%, ${hslToHex(h1, 0.48, 0.86)} 50%, ${hslToHex(h2, 0.44, 0.86)} 100%)`,
      bgCoverOverlay: `linear-gradient(162deg, ${hslToRgba(h1, 0.30, 0.94, 0.52)} 0%, ${hslToRgba(h1, 0.44, 0.88, 0.36)} 50%, ${hslToRgba(h2, 0.38, 0.88, 0.48)} 100%)`,
      accentMain: hslToHex(h1, mainS, mainL),
      accentLyric: hslToHex(h1, Math.min(0.88, mainS + 0.06), lyricL),
      accentDeep: hslToHex(h1, Math.min(0.80, mainS), deepL),
      accentSoftRgba: hslToRgba(h1, Math.min(0.80, mainS), Math.min(0.64, mainL + 0.12), 0.64),
      accentGlowRgba: hslToRgba(h1, mainS, mainL, 0.28),
      vinylDiscOuterRgba: hslToRgba(h1, mainS, mainL, 0.82),
      vinylDiscMidRgba: hslToRgba(h1, Math.min(0.82, mainS), Math.min(0.62, mainL + 0.10), 0.68),
      vinylDiscInnerRgba: hslToRgba(h1, Math.min(0.86, mainS + 0.04), Math.max(0.34, mainL - 0.06), 0.92),
      vinylShadowRgba: hslToRgba(h1, Math.min(0.76, mainS), Math.max(0.28, mainL - 0.12), 0.24),
      vinylRingLight: hslToHex(h1, Math.min(0.78, mainS), ringLightL),
      vinylRingDark: hslToHex(h1, Math.min(0.80, mainS), ringDarkL),
      textPrimary: hslToHex(h1, 0.18, 0.13),
      textSecondary: hslToHex(h1, 0.12, 0.36),
      textTime: hslToHex(h1, 0.12, 0.34),
      lyricDim: hslToRgba(h1, 0.20, 0.18, 0.34),
      lyricPast: hslToRgba(h1, 0.18, 0.18, 0.36),
      lyricNext1: hslToRgba(h1, 0.18, 0.18, 0.50),
      lyricNext2: hslToRgba(h1, 0.16, 0.18, 0.26),
      lyricNext3: hslToRgba(h1, 0.16, 0.18, 0.13),
      railBg: hslToRgba(h1, 0.18, 0.18, 0.16),
    };
  }

  return {
    tokens,
    meta: {
      mode,
      avgLum: Number(avgLum.toFixed(2)),
      primaryHue: Math.round(h1),
      secondaryHue: Math.round(h2),
      secondaryFromCover: Boolean(secondaryCandidate),
      accentMain: tokens.accentMain,
      accentLyric: tokens.accentLyric,
    },
  };
}
