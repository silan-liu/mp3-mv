import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const songsDir = path.join(rootDir, 'songs');

function resolveTargetSlug(arg) {
  const dirs = fs.existsSync(songsDir)
    ? fs
        .readdirSync(songsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .map((d) => d.name)
        .sort()
    : [];

  if (arg) {
    if (!dirs.includes(arg)) {
      console.error(`[render] 未找到歌曲目录：songs/${arg}`);
      console.error(`[render] 当前可用曲目：${dirs.join(', ') || '(无)'}`);
      process.exit(1);
    }
    return arg;
  }

  if (dirs.length === 1) {
    return dirs[0];
  }

  console.error('[render] 请指定要导出的歌曲目录名，例如：npm run render -- 01-pocket-of-sunshine');
  console.error(`[render] 当前可用曲目：${dirs.join(', ') || '(无)'}`);
  process.exit(1);
}

const slug = resolveTargetSlug(process.argv[2]);

const sync = spawnSync(process.execPath, [path.join(__dirname, 'sync-songs.mjs')], {
  cwd: rootDir,
  stdio: 'inherit',
});
if (sync.status !== 0) process.exit(sync.status ?? 1);

const outDir = path.join(rootDir, 'out');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, `${slug}.mp4`);

console.log(`[render] 开始渲染：${slug} -> out/${slug}.mp4`);
const res = spawnSync(
  'npx',
  ['remotion', 'render', 'src/index.ts', slug, outPath, ...process.argv.slice(3)],
  { cwd: rootDir, stdio: 'inherit' },
);
process.exit(res.status ?? 1);
