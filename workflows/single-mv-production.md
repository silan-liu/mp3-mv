# 单曲 MV 端到端制作工作流

> **适用范围**：将任意单曲 `song.mp3` + 纯文本歌词 `lyrics.txt` + 封面图 `cover.jpg/png` 制作并导出为 9:16（1080×1920）亮／暗自适应极简彩胶风 MP4 成片。  
> **设计原则**：一歌一文件夹、数据与视觉代码分离、先验证 10 秒副歌样片再渲染全曲，杜绝盲渲返工。

---

## 工作流总览

```mermaid
flowchart LR
  A["1. 准备单曲目录与素材"] --> B["2. faster-whisper 自动打轴"]
  B --> C["3. librosa 离线提取音浪"]
  C --> D["4. 封面取色与单帧视觉自检"]
  D --> E["5. 渲染 10s 副歌样片验收"]
  E -->|有微调| F["调整 LRC / 配色 / 参数"]
  F --> E
  E -->|验收通过| G["6. 导出完整 MP4 并抽帧核验"]
```

---

## 阶段 1：新建单曲目录与放入素材

在 `songs/` 下新建编号 + 英文短标识目录（如 `songs/02-summer-breeze/`），放入以下文件：

| 文件名 | 必填 | 要求与说明 |
| :--- | :--- | :--- |
| `song.mp3` | 是 | 原始音频文件（固定命名为 `song.mp3`） |
| `lyrics.txt` | 是 | 纯文本歌词，按实际演唱断行；允许保留 `[Verse]`、`[Chorus]` 等方括号段落标签，脚本会自动过滤 |
| `track.json` | 是 | 单曲元信息与主题配置（见下方模板） |
| `cover.jpg` / `cover.png` | 推荐 | 1:1 正方形（≥ 1024×1024 px），无字纯画面、色调有一定视觉重量、构图居中或无强方向感；未提供时自动使用内置占位封面 |

### `track.json` 标准模板

```json
{
  "title": "把晴天装进口袋",
  "artist": "Summer",
  "badge": "SINGLE",
  "fps": 30,
  "durationInSeconds": 193,
  "theme": {
    "preset": "auto"
  }
}
```

- `theme.preset` 设为 `"auto"` 时，自动从封面图提取主色、次色并按封面亮度切换亮底／暗底。
- 如需手动锁定风格，可改为内置预设（`crimson-midnight`、`clear-sea-salt`、`sunset-amber`、`twilight-iris`），或在 `theme` 中追加单字段（如 `"accentLyric": "#B47522"`）覆盖自动结果。

---

## 阶段 2：自动打轴（生成行级 LRC + 逐字时间轴）

执行命令（将 `<slug>` 替换为单曲目录名，如 `01-pocket-of-sunshine`）：

```bash
npm run align -- <slug>
```

### 产出与验收检查

1. 在单曲目录下自动生成 `lyrics.lrc`（标准行级时间轴）与 `lyrics-words.json`（驱动柔和逐字扫光点亮的字级时间轴）。
2. 检查终端打印的命中统计：
   - 正常清晰人声歌曲行命中率通常在 **85% 以上**。
   - 快速抽查 `lyrics.lrc`：确认首句时间符合前奏长度、各段间奏留白合理、时间严格单调递增、无段落标签残留。
3. 如个别长尾音或轻声句偏差超过 0.5 秒：
   - 微调行起唱点：修改 `lyrics-words.json` 对应行的 `time` 与首字 `start`（同步改 `lyrics.lrc`）。
   - 如果伴奏极重导致 `small` 模型命中率偏低，可临时切换更大模型重跑：`.venv/bin/python3 scripts/align.py songs/<slug> --model medium`。

---

## 阶段 3：`librosa` 离线提取真实音浪特征

执行命令：

```bash
npm run analyze -- <slug>
```

### 产出与验收检查

1. 在单曲目录下生成 `audio-features.json`（标准三件套：按目标 `fps` 逐帧记录 8 根纯频段 `bands` 与整体响度 `rms`，外加顶层 `bpm` 与节拍时间点数组 `beats`）。
2. 检查终端打印的 BPM、8 频段均值与 RMS 均值：
   - 健康范围：各频段均值约 `0.25--0.48`，RMS 均值约 `0.35--0.60`，BPM 与歌曲主观节奏一致。
   - 确认输出帧数与音频总时长匹配（`total_frames ≈ duration * fps`）。

---

## 阶段 4：封面自动取色与单帧视觉自检

执行同步、类型检查与副歌单帧导出（挑选副歌中段帧号，例如 30 fps 下 54 秒对应第 `1630` 帧）：

```bash
npm run typecheck
npm run still -- <slug> 1630
```

### 视觉验收清单（必查）

打开 `.tmp/preview/<slug>-still.png` 逐项核对：

1. **主题氛围**：终端日志中的 `[light/dark]` 模式和取色是否与封面气质融为一体，无突兀撞色。
2. **歌名与彩胶间距**：歌名、歌手、`SINGLE` 徽章与右上半切彩胶之间留白充裕，不重叠、不挤行（6 字以上长歌名会自动把徽章移至歌手名右侧）。
3. **逐字扫光可读性**：当前行点亮字与未亮字对比度清晰舒适，上下邻行灰阶层次自然。
4. **短视频安全区**：底部细进度条与时间戳稳落在底部 380 px 安全线之上。

---

## 阶段 5：10 秒副歌动态样片验收（强烈推荐）

在渲染整首 3--4 分钟视频前，先截取一段 10 秒副歌高潮（如 50s--60s，对应 30 fps 的第 `1500-1800` 帧），约 30--40 秒即可出片：

```bash
npx remotion render src/index.ts <slug> .tmp/preview/<slug>-sample-10s.mp4 --frames=1500-1800 --image-format=jpeg
```

### 动态验收清单

戴耳机完整观看这 10 秒样片：

1. **音画同步**：逐字扫光是否跟嘴、切行时机是否自然。
2. **动效质感**：切行缩放柔和无硬跳，单字无多余上下抖动，彩胶旋转顺滑且表面反光立体。
3. **音浪律动**：左上角 6 根音浪柱是否踩着鼓点与人声呼吸起伏，前奏／换气处是否自然回落。

如需微调（配色、歌词时间、音量柱灵敏度），修改后重复本阶段直至满意；也可以随时运行 `npm run dev` 在浏览器 Remotion Studio 中任意拖动时间轴试听核对。

---

## 阶段 6：渲染整首完整 MP4 与最终验收

样片确认无误后，一条命令导出全曲高清 1080×1920 MP4：

```bash
npm run render -- <slug>
```

- 成片输出位置：`out/<slug>.mp4`（默认 30 fps；若发布前需要 60 fps 极致顺滑版，可把 `track.json` 的 `fps` 改为 `60`，重跑一次 `npm run analyze -- <slug>` 后再 `npm run render`）。
- **最终质检**：抽查成片三个位置--片头 0--5 s（入场浮现与静音态音浪）、副歌高潮段（音画与音浪同步）、片尾最后 5 s（音浪归低与画面柔和淡出）。

---

## 快捷命令速查

```bash
# 新歌一键四连（将 <slug> 替换为目录名）
npm run align -- <slug>
npm run analyze -- <slug>
npm run still -- <slug> 1630
npm run render -- <slug>

# 本地可视化 Studio 预览所有歌曲
npm run dev
```
