import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractThemeFromCover } from './extract-theme.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const songsDir = path.join(rootDir, 'songs');
const outFile = path.join(rootDir, 'src', 'generated', 'songs.ts');

const COVER_CANDIDATES = ['cover.png', 'cover.jpg', 'cover.jpeg', 'cover.webp'];

function parseLrc(content) {
  const lines = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const timestamps = [];
    let match;
    while ((match = timeRegex.exec(trimmed)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] ?? '0';
      const frac = Number(fracRaw.padEnd(3, '0')) / 1000;
      timestamps.push(mins * 60 + secs + frac);
    }

    const text = trimmed.replace(timeRegex, '').trim();
    if (!text || timestamps.length === 0) continue;

    for (const time of timestamps) {
      lines.push({ time: Number(time.toFixed(3)), text });
    }
  }

  lines.sort((a, b) => a.time - b.time);
  return lines;
}

function parsePlainLyrics(content, durationInSeconds) {
  const rawLines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^\[[^\[\]]+\]$/.test(l));

  if (rawLines.length === 0) return [];
  const usable = Math.max(8, durationInSeconds - 4);
  const step = usable / rawLines.length;

  return rawLines.map((text, idx) => ({
    time: Number((1.5 + idx * step).toFixed(2)),
    text,
  }));
}

function toCompositionId(slug) {
  const clean = slug.replace(/[^a-zA-Z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return clean || 'song';
}

function scanSongs() {
  if (!fs.existsSync(songsDir)) {
    return [];
  }

  const entries = fs
    .readdirSync(songsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name));

  const songs = [];

  for (const entry of entries) {
    const slug = entry.name;
    const dir = path.join(songsDir, slug);
    const trackPath = path.join(dir, 'track.json');

    let meta = {};
    if (fs.existsSync(trackPath)) {
      meta = JSON.parse(fs.readFileSync(trackPath, 'utf8'));
    }

    const durationInSeconds =
      typeof meta.durationInSeconds === 'number' && meta.durationInSeconds > 0
        ? meta.durationInSeconds
        : 30;
    const fps = typeof meta.fps === 'number' && meta.fps > 0 ? meta.fps : 30;

    const hasAudio = fs.existsSync(path.join(dir, 'song.mp3'));
    const hasAudioFeatures = fs.existsSync(path.join(dir, 'audio-features.json'));
    const coverName = COVER_CANDIDATES.find((name) => fs.existsSync(path.join(dir, name))) ?? null;

    const wordsJsonPath = path.join(dir, 'lyrics-words.json');
    const lrcPath = path.join(dir, 'lyrics.lrc');
    const txtPath = path.join(dir, 'lyrics.txt');

    let lyrics = [];
    if (fs.existsSync(wordsJsonPath)) {
      const parsed = JSON.parse(fs.readFileSync(wordsJsonPath, 'utf8'));
      if (Array.isArray(parsed)) {
        lyrics = parsed;
      }
    }
    if (lyrics.length === 0 && fs.existsSync(lrcPath)) {
      lyrics = parseLrc(fs.readFileSync(lrcPath, 'utf8'));
    }
    if (lyrics.length === 0 && fs.existsSync(txtPath)) {
      lyrics = parsePlainLyrics(fs.readFileSync(txtPath, 'utf8'), durationInSeconds);
    }

    const rawTheme =
      meta.theme && typeof meta.theme === 'object' ? { ...meta.theme } : { preset: 'auto' };
    const shouldAutoExtract = (!rawTheme.preset || rawTheme.preset === 'auto') && coverName;

    let resolvedTheme = rawTheme;
    if (shouldAutoExtract) {
      const coverAbsPath = path.join(dir, coverName);
      const extracted = extractThemeFromCover(coverAbsPath);
      if (extracted) {
        // 自动派生的封面色板作为底层，track.json 里手写的单字段覆盖拥有最高优先级
        resolvedTheme = {
          ...extracted.tokens,
          ...rawTheme,
          preset: 'auto',
        };
        const { mode, avgLum, primaryHue, secondaryHue, secondaryFromCover, accentMain, accentLyric } =
          extracted.meta;
        console.log(
          `[sync-songs] ${slug}: 封面自动取色 [${mode} 亮度=${avgLum}] H1=${primaryHue}° / H2=${secondaryHue}°(${secondaryFromCover ? '封面次色' : '邻近延伸'}) -> 主色 ${accentMain} / 歌词 ${accentLyric}`,
        );
      }
    }

    songs.push({
      slug,
      compositionId: toCompositionId(slug),
      title: typeof meta.title === 'string' && meta.title ? meta.title : slug,
      artist: typeof meta.artist === 'string' ? meta.artist : '',
      badge: typeof meta.badge === 'string' ? meta.badge : 'SINGLE',
      fps,
      durationInSeconds,
      hasAudio,
      audioFile: hasAudio ? `${slug}/song.mp3` : null,
      audioFeaturesFile: hasAudioFeatures ? `${slug}/audio-features.json` : null,
      coverFile: coverName ? `${slug}/${coverName}` : null,
      lyrics,
      theme: resolvedTheme,
    });
  }

  return songs;
}

const songs = scanSongs();
fs.mkdirSync(path.dirname(outFile), { recursive: true });

const content = `// 自动生成文件：由 scripts/sync-songs.mjs 扫描 songs/ 目录生成，请勿手动编辑
import type { SongManifestItem } from '../types';

export const SONGS: SongManifestItem[] = ${JSON.stringify(songs, null, 2)};
`;

fs.writeFileSync(outFile, content, 'utf8');
console.log(`[sync-songs] 已同步 ${songs.length} 首曲目：${songs.map((s) => s.slug).join(', ') || '(无)'}`);
