import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const songsDir = path.join(rootDir, 'songs');

const slug = process.argv[2];
if (!slug) {
  console.error('[analyze] 请指定歌曲目录名，例如：npm run analyze -- 01-pocket-of-sunshine');
  process.exit(1);
}

const songDir = path.join(songsDir, slug);
if (!fs.existsSync(songDir)) {
  console.error(`[analyze] 未找到歌曲目录：songs/${slug}`);
  process.exit(1);
}

const venvPython = path.join(rootDir, '.venv', 'bin', 'python3');
const pythonBin = fs.existsSync(venvPython) ? venvPython : 'python3';

const res = spawnSync(
  pythonBin,
  [path.join(__dirname, 'analyze-audio.py'), songDir, ...process.argv.slice(3)],
  { cwd: rootDir, stdio: 'inherit' },
);
process.exit(res.status ?? 1);
