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
      console.error(`[still] 未找到歌曲目录：songs/${arg}`);
      process.exit(1);
    }
    return arg;
  }

  if (dirs.length === 1) {
    return dirs[0];
  }

  console.error('[still] 请指定歌曲目录名，例如：npm run still -- 01-pocket-of-sunshine 360');
  process.exit(1);
}

const slug = resolveTargetSlug(process.argv[2]);
const frame = process.argv[3] ?? '360';

const sync = spawnSync(process.execPath, [path.join(__dirname, 'sync-songs.mjs')], {
  cwd: rootDir,
  stdio: 'inherit',
});
if (sync.status !== 0) process.exit(sync.status ?? 1);

const outDir = path.join(rootDir, '.tmp', 'preview');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, `${slug}-still.png`);

console.log(`[still] 导出第 ${frame} 帧预览图：${slug} -> .tmp/preview/${slug}-still.png`);
const res = spawnSync(
  'npx',
  ['remotion', 'still', 'src/index.ts', slug, outPath, '--frame', frame],
  { cwd: rootDir, stdio: 'inherit' },
);
process.exit(res.status ?? 1);
