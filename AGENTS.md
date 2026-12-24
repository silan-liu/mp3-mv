# ai-mv 项目指南

## 项目定位

多首单曲竖屏 9:16（1080×1920）亮／暗自适应极简彩胶风 MV 离线生产工程。基于 Remotion 渲染 MP4，结合 `faster-whisper` 逐字对齐、`librosa` 离线音浪特征提取与封面动态取色，实现素材与视觉模板分离的批量单曲出片。

## 核心顶层目录职责

- `songs/`：多首单曲素材库，每首歌独立一个 `songs/<slug>/` 目录（固定文件名：`song.mp3`、`lyrics.txt`、`track.json`、可选 `cover.*`，以及自动生成的 `lyrics.lrc`、`lyrics-words.json`、`audio-features.json`）；同时作为 Remotion 静态素材源（`publicDir`）。
- `src/`：Remotion 共用播放器组件、主题预设与工具逻辑；`src/generated/` 为自动扫描清单（不入 Git）。
- `scripts/`：曲目同步、歌词打轴、音频分析、封面取色与渲染封装脚本。
- `workflows/`：项目专属端到端制作 SOP。
- `docs/`：正式技术架构文档（`architecture/`）与阶段设计方案（`plans/`）。
- `out/`：导出的完整成片 MP4（不入 Git）。
- `.venv/`：项目内隔离 Python 虚拟环境（安装 `faster-whisper` 与 `librosa`，不入 Git）。
- `.tmp/`：单帧预览图、10 秒样片与一次性临时产物（不入 Git）。

## 入口索引

- 单曲制作全流程 SOP：[workflows/single-mv-production.md](workflows/single-mv-production.md)
- 完整架构与技术方案：[docs/architecture/mv-production-tech-spec.md](docs/architecture/mv-production-tech-spec.md)
- 视觉风格设计规范：[docs/plans/2026-12-24-mv-player-style-design.md](docs/plans/2026-12-24-mv-player-style-design.md)

## 常用命令与验证

- `npm run align -- <slug>`：离线生成 `lyrics.lrc` 与逐字 `lyrics-words.json`（自动过滤 `[Verse]`/`[Chorus]` 标签）。
- `npm run analyze -- <slug>`：用 `librosa` 离线生成帧级 `audio-features.json`。
- `npm run typecheck`：同步 `songs/` 清单（含封面自动取色）并做 TypeScript 检查。
- `npm run still -- <slug> <frame>`：快速导出单帧无损 PNG 预览图至 `.tmp/preview/`。
- `npm run dev`：启动 Remotion Studio 本地可视化预览与时间轴微调。
- `npm run render -- <slug>`：导出完整 1080×1920 MP4 至 `out/<slug>.mp4`。

## 关键约定与避坑

- **先验 10 秒副歌样片再渲全曲**：改完视觉或动效后，优先渲染 10 秒副歌片段（`--frames=1500-1800`）做动态自检，确认无误再跑全曲导出。
- **MP3 解码统一走 PyAV**：`align.py` 与 `analyze-audio.py` 均通过 PyAV 直接解码为内存数组，不要直接调用 `faster-whisper` 内置 `decode_audio`（PyAV 19+ 会因移除 `metadata_errors` 报错），也不依赖全局 `ffmpeg`。
- **复用本机 Chrome**：`remotion.config.ts` 自动探测 macOS 本机 Chrome 并使用 `chrome-for-testing` 模式，避免重复下载无头浏览器。
- **Remotion Props 类型**：`Composition` 组件 Props 必须用 `type` 声明（不要用 `interface`），以满足 `Record<string, unknown>` 约束。
- **修改帧率需重跑音频分析**：`audio-features.json` 按目标 `fps` 采样；如调整 `track.json` 的 `fps`（如 30 改 60），需重跑 `npm run analyze -- <slug>`。
