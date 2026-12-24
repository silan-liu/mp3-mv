# ai-mv

竖屏 9:16（1080×1920）极简彩胶风单曲 MV 离线生产工程，支持一歌一目录管理多首 MP3，基于 Remotion 渲染输出高画质 MP4。

## 核心特性

- **封面驱动动态主题**：`theme.preset = "auto"` 时自动采样封面像素、判定亮／暗氛围模式，并将真实封面柔化铺底与五点主色（彩胶、徽章、音浪柱、逐字歌词、进度条）联动；同时内置 4 套手动预设且支持单字段覆写。
- **柔和羽化逐字点亮**：通过 `faster-whisper` 离线生成行级 `lyrics.lrc` 与逐字 `lyrics-words.json`（自动过滤 `[Verse]`/`[Chorus]` 标签），配合 68% 宽羽化渐变扫光与高阻尼无跳动滚动。
- **`librosa` 三件套真实音浪**：离线提取 8 根纯梅尔频段（`bands`）、整体响度（`rms`）与节拍卡点（`bpm` / `beats`），输出帧级 `audio-features.json` 分别驱动 6 根精致音浪柱（数据与柱数解耦重采样）、背景光晕呼吸与彩胶微光脉冲。

## 目录结构

- `songs/<slug>/`：单曲独立目录（`track.json`、`song.mp3`、`lyrics.txt`、可选 `cover.*`，以及生成的 `lyrics.lrc`、`lyrics-words.json`、`audio-features.json`）
- `out/`：导出的成片 MP4（如 `out/01-pocket-of-sunshine.mp4`）
- `src/`：Remotion 共用播放器模板源码与主题预设
- `scripts/`：曲目同步、封面取色、歌词打轴、音频分析、单帧预览与 MP4 渲染脚本
- `workflows/`：端到端单曲 MV 制作工作流（见 [workflows/single-mv-production.md](workflows/single-mv-production.md)）
- `docs/`：架构技术方案（[docs/architecture/mv-production-tech-spec.md](docs/architecture/mv-production-tech-spec.md)）与视觉设计规范（[docs/plans/2026-12-24-mv-player-style-design.md](docs/plans/2026-12-24-mv-player-style-design.md)）

## 常用命令

```bash
# 1. 纯文本歌词自动打轴（生成 lyrics.lrc 与 lyrics-words.json）
npm run align -- 01-pocket-of-sunshine

# 2. librosa 离线提取真实音浪数值（生成 audio-features.json）
npm run analyze -- 01-pocket-of-sunshine

# 3. 导出单帧高清静态预览图（输出到 .tmp/preview/）
npm run still -- 01-pocket-of-sunshine 1630

# 4. 启动 Remotion 本地可视化预览（左侧可切换所有歌曲）
npm run dev

# 5. 渲染导出完整 1080x1920 MP4 成片（输出到 out/）
npm run render -- 01-pocket-of-sunshine
```

## 新增一首歌

在 `songs/` 下新建目录（如 `songs/02-your-song/`），放入 `track.json`、`song.mp3`、`lyrics.txt` 和可选 `cover.jpg`，按顺序执行 `align` -> `analyze` -> `still` -> `render` 即可自动识别并出片，无需修改代码。完整流程与验收清单请查看 [workflows/single-mv-production.md](workflows/single-mv-production.md)。
