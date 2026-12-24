# 单曲 MV 播放器与生产管线技术方案

> **状态**：已落地验证（v1.0 现行架构真源）  
> **更新日期**：2026-12-24  
> **关联工作流**：[single-mv-production.md](../../workflows/single-mv-production.md)  
> **关联视觉设计稿**：[2026-12-24-mv-player-style-design.md](../plans/2026-12-24-mv-player-style-design.md)

---

## 一、系统定位与架构总览

`ai-mv` 是一套面向多首单曲的 **代码驱动竖屏 MV 离线生产管线**。用户输入 `song.mp3`、纯文本歌词 `lyrics.txt` 与 1:1 封面图，系统通过本地离线分析自动产出逐字时间轴、音乐级音浪数值与封面自适应配色，最终由 Remotion 逐帧渲染并封装为 1080×1920（9:16）高画质 MP4 视频。

### 端到端数据流架构

```mermaid
flowchart TD
  subgraph Assets["单曲素材目录 songs/<slug>/"]
    MP3["song.mp3"]
    TXT["lyrics.txt"]
    COV["cover.jpg / png"]
    TRK["track.json"]
  end

  subgraph Offline["离线预处理层（Python .venv + Node）"]
    ALIGN["scripts/align.py<br/>PyAV + faster-whisper + SequenceMatcher"]
    ANALYZE["scripts/analyze-audio.py<br/>PyAV + librosa (Mel / Onset / RMS)"]
    THEME["scripts/extract-theme.mjs<br/>sips BMP 采样 + HSL 光学安全派生"]
    SYNC["scripts/sync-songs.mjs<br/>多曲扫描聚合"]
  end

  subgraph Data["结构化中间真源"]
    LRC["lyrics.lrc + lyrics-words.json"]
    FEAT["audio-features.json"]
    MANI["src/generated/songs.ts"]
  end

  subgraph Render["Remotion 渲染层（React + Chromium + FFmpeg）"]
    ROOT["src/Root.tsx<br/>多 Composition 注册与时长探测"]
    PLAYER["src/compositions/VinylMvPlayer.tsx"]
    BG["MeshBackground（真封面柔化 + 明暗遮罩）"]
    VINYL["VinylDisc（旋转彩胶 + 静止反光层）"]
    EQ["EqualizerBars（6 柱真实音浪）"]
    LYR["LyricsStage（柔和羽化逐字扫光）"]
    BAR["ProgressBar（底部安全区细轨）"]
  end

  MP3 --> ALIGN
  TXT --> ALIGN
  ALIGN --> LRC

  MP3 --> ANALYZE
  TRK --> ANALYZE
  ANALYZE --> FEAT

  COV --> THEME
  TRK --> SYNC
  LRC --> SYNC
  FEAT --> SYNC
  THEME --> SYNC
  SYNC --> MANI

  MANI --> ROOT
  MP3 --> ROOT
  ROOT --> PLAYER
  PLAYER --> BG
  PLAYER --> VINYL
  PLAYER --> EQ
  PLAYER --> LYR
  PLAYER --> BAR
  PLAYER --> OUT["out/<slug>.mp4"]
```

---

## 二、核心技术栈选型与权衡

| 模块 | 最终选型 | 核心理由与权衡 |
| :--- | :--- | :--- |
| 视频渲染引擎 | **Remotion 4 + React 19 + TypeScript** | 相比纯 FFmpeg 滤镜或 Python MoviePy/PIL，前端 CSS/SVG 写高斯模糊、多层光学反光、中文字体排版与柔和渐变裁切效率高出数倍；自带时间轴 Studio 可视化预览与 H.264 音画合成。 |
| 歌词自动对齐 | **`faster-whisper` (int8 CPU) + `difflib` 全局字符匹配** | 底层 CTranslate2 引擎不依赖 PyTorch 与 NVIDIA 显卡，安装体积仅约 60 MB（对比 PyTorch 版 `stable-ts` 需 1--2 GB），Mac CPU 约 1 分钟跑完 3 分钟单曲；结合原歌词保序匹配确保输出 **零错别字** 且同步产出逐字起止时间。 |
| 音浪特征提取 | **`librosa` 离线提取 JSON** | 相比浏览器实时线性 FFT，离线计算 Mel 梅尔频谱、Onset 鼓点瞬态与 RMS 静音门控更贴合人耳听感；可基于全曲分位自适应归一化，且渲染时 O(1) 直读数组零重复计算。 |
| 音频解码兼容 | **PyAV (`av`) 统一内存解码** | 规避宿主机缺少全局 `ffmpeg` 命令行的问题，同时绕开 PyAV 19 移除 `metadata_errors` 参数导致的 `faster-whisper` 兼容报错。 |
| 封面像素取色 | **macOS 原生 `sips` -> 48×48 BMP + 纯 Node 解析** | 零第三方原生编译依赖，30 ms 内兼容 JPG/PNG/WebP 任意封面图。 |
| 浏览器渲染复用 | **自动探测本机 Chrome (`chrome-for-testing` 模式)** | 免去首次下载 ~100 MB `chrome-headless-shell`，在离线与沙盒受限环境下也能稳定渲染。 |

---

## 三、目录结构与数据契约

### 顶层目录职责

- `songs/<slug>/`：多首单曲独立自包含目录；通过 `remotion.config.ts` 的 `Config.setPublicDir('./songs')` 直接映射为 Remotion 静态素材根目录，避免双份拷贝大体积 MP3 与封面。
- `out/`：最终导出的高清成片 MP4（不入 Git，随时可重建）。
- `src/`：所有歌曲共享的 Remotion 视觉组件、主题预设与工具函数；`src/generated/songs.ts` 为自动生成的曲目清单（不入 Git）。
- `scripts/`：独立 CLI 工具脚本（曲目同步、歌词打轴、音频分析、封面取色、单帧导出、成片渲染）。
- `workflows/`：项目专属端到端制作 SOP。
- `docs/`：正式架构技术方案（`architecture/`）与阶段设计方案（`plans/`）。
- `.venv/`：项目隔离的 Python 虚拟环境（仅安装 `faster-whisper` 与 `librosa`，不污染全局环境，不入 Git）。
- `.tmp/`：单帧预览图与 10 秒样片临时目录（不入 Git）。

### 核心数据结构契约

#### 1. `songs/<slug>/track.json`（单曲配置）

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

#### 2. `songs/<slug>/lyrics-words.json`（逐字时间轴）

```json
[
  {
    "time": 52.74,
    "end": 56.10,
    "text": "啦啦啦　把晴天装进口袋",
    "words": [
      { "text": "啦", "start": 52.74, "end": 53.05 },
      { "text": "啦", "start": 53.05, "end": 53.36 }
    ]
  }
]
```

#### 3. `songs/<slug>/audio-features.json`（`librosa` 标准三件套帧级特征）

```json
{
  "source": "librosa",
  "fps": 30,
  "durationInSeconds": 192.699,
  "bpm": 124.0,
  "bandCount": 8,
  "beats": [0.51, 1.0, 1.48],
  "frames": [
    { "time": 0.0, "bands": [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0], "rms": 0.0 }
  ]
}
```

---

## 四、四大核心子系统设计详解

### 4.1 封面动态取色与明暗自适应引擎（`scripts/extract-theme.mjs` + `MeshBackground.tsx`）

1. **像素降采样与过滤**：用 `sips` 将封面缩放至 48×48 未压缩 BMP，读取全部 RGB 像素并计算全图加权感知亮度 `avgLum = 0.299R + 0.587G + 0.114B`。
2. **明暗模式自动判定**：
   - `avgLum < 0.34`：自动切换 **`dark` 深色氛围模式**（深色玻璃遮罩 + 浅白次歌词 + 亮主色点亮）。
   - `avgLum >= 0.34`：自动切换 **`light` 通透亮底模式**（暖／清浅玻璃柔雾罩 + 暗字压亮底）。
3. **主次色相提取**：过滤灰白／过暗像素（`s < 0.16` 或 `l < 0.08` 或 `l > 0.93`），将 360° 色相分为 24 桶，按 `weight = s^1.65 * lumScore` 投票选出主色相 `H1`；次色相 `H2` 优先取封面中距离 `H1` ≥ 40° 且有足够权重的真实次色，单色封面则沿 `H1 + 26°` 做邻近延伸，彻底避免千篇一律的固定冷色底。
4. **光学安全区间与真封面氛围铺底**：
   - 针对黄／橙／青绿等视觉偏亮色相（`24° <= H1 <= 178°`）自动压低明度 5%--7%，确保亮底上的点亮歌词高可读不刺眼。
   - `MeshBackground.tsx` 直接将真实封面图放大并施加 `blur(105px) saturate(1.48)` 作为底层色彩空气层，叠合主题光斑与 `bgCoverOverlay` 柔雾罩，使每张封面独有的光线与色调自然弥散全屏。
   - **五点主色联动**：彩胶盘身与内环、线框小徽章、6 根音浪柱、当前逐字点亮歌词、底部已播进度条全部消费同一组主题 Token；黑白封面（彩色像素 < 2.5%）自动回退默认预设；`track.json` 手写单字段拥有最高覆写优先级。

### 4.2 歌词自动对齐与逐字时间轴引擎（`scripts/align.py`）

1. **预处理**：自动剔除空白行与方括号段落标签（`^\[[^\[\]]+\]$`），保留纯演唱行；用 PyAV 将 `song.mp3` 解码为 16 kHz 单声道 float32 数组。
2. **词级语音转写**：调用 `faster-whisper`（`small` 模型，`device="cpu"`, `compute_type="int8"`, `word_timestamps=True`, `vad_filter=False`），并截取前 8 行歌词作简体中文 `initial_prompt`，显著提升中文命中率与简体输出一致性。
3. **全局保序字符映射**：将 ASR 词级结果按字符数拆分为扁平字符时间序列，与标准化后的完整原歌词字符流执行 `difflib.SequenceMatcher(..., autojunk=False)` 全局保序匹配（天然正确区分多次重复的副歌段落）。
4. **锚点插值与单调性保护**：
   - 行首未直接命中时，按经验字速轻度回推起唱点（最多 1.0 s）。
   - 行内未命中的个别同音字在相邻已命中锚点间线性插值起止时间，整行未命中则按前后锚点行比例插值。
   - 施加严格单调递增与跨行防重叠约束，同步输出标准 `lyrics.lrc` 与逐字 `lyrics-words.json`。

### 4.3 `librosa` 离线音频特征与音浪驱动引擎（`scripts/analyze-audio.py` + `VinylMvPlayer.tsx`）

采用 **「频段 `bands` + 整体响度 `rms` + 节拍 `bpm` / `beats`」** 标准三件套解耦输出（`sr = 22050`, `n_fft = 2048`, `hop_length = 256` ≈ 11.6 ms）：

1. **8 根纯频段（`bands` -> 展示层默认平滑重采样为 6 根精致音浪柱）**：提取 32 通道梅尔频谱（45 Hz -- 10000 Hz）均分聚合为 8 根从低音到高音的纯频段，每段按全曲 10%--98% 分位独立归一化，结合 RMS 静音门控与快起慢落平滑（`attack = 0.85`, `release = 0.74`）；数据层与展示柱数解耦，默认重采样为协调的 6 柱呈现。
2. **整体响度（`rms` -> 驱动背景光晕与呼吸微缩放）**：由 `librosa.feature.rms` 提取全曲整体声音强度并按 5%--96% 分位归一化后慢速平滑（`attack = 0.38`, `release = 0.86`），自然反映主歌与副歌情绪起伏。
3. **节拍卡点（`bpm` & `beats` -> 驱动彩胶卡点微脉冲）**：由 `librosa.beat.beat_track` 估算全曲 BPM 与每个节拍的精确时间戳数组；渲染层通过二分查找最近拍点并施加指数衰减脉冲，赋予彩胶外圈克制的呼吸心跳感（最大缩放 `+0.8%` 与柔和投影扩散）。
4. **Remotion 渲染直读**：`VinylMvPlayer.tsx` 通过 `delayRender` + 模块级 `Map` 缓存单次加载 `audio-features.json`，每帧 O(1) 读取 `frames[frame]` 与 `beats`（同时兼容旧版列式字段与无特征时的实时 FFT 兜底）。

### 4.4 Remotion 视觉渲染与动效引擎（`src/components/`）

1. **9:16 竖屏安全区构图**：画布 `1080×1920`，统一左侧视觉基准线 `x = 108 px`、内容安全宽 `864 px`，底部细进度条稳居底部 `380 px` 短视频平台安全线之上。
2. **物理分层彩胶（`VinylDisc.tsx`）**：直径 `990 px`、圆心 `(995, 265)` 右上半切布局。旋转层（18 秒 / 圈匀速慢转）包含 SVG 致密同心沟槽、深色过渡内环与圆形封面；静止光影层（斜向 `conic-gradient` 丝绸反光 + 封面光泽）角度固定不随盘转，形成真实实体唱片光学反差。
3. **柔和无跳动逐字歌词（`LyricsStage.tsx`）**：
   - **消除切行硬跳**：所有歌词行统一基准字号 `50 px`，仅通过高阻尼无回弹弹簧（`damping: 32, stiffness: 110`）随连续滚动距离做 `0.86x <-> 1.0x` 左对齐平滑缩放，并取消单字上下位移。
   - **68% 宽羽化柔和扫光**：每个字前后各延展软起软落缓冲（`-0.06 s / +0.10 s`），用 `smoothstep` S 型缓动驱动 68% 宽羽化线性渐变文字裁切，高光如水彩般柔和漫过字面。
4. **时间线首尾编排**：片头 `0--1.8 s` 各元素依次微幅浮现；片尾末 `2.5 s` 音浪平缓归低并全屏柔和淡出。

---

## 五、关键工程避坑与已验证经验

1. **PyAV 19 兼容问题**：`faster-whisper 1.2.1` 内部调用 `av.open(..., metadata_errors="ignore")` 在 `av 19+` 会抛 `TypeError`。已在 `align.py` 与 `analyze-audio.py` 中统一改为手动调用 `av.open(path)` + `AudioResampler` 输出 `numpy.ndarray`，彻底脱离外部 `ffmpeg` 与 `metadata_errors` 依赖。
2. **React Hooks 条件调用与空音频路径**：无 `song.mp3` 占位预览时若向 `useAudioData('')` 传空串会导致渲染失败；通过将 `LibrosaDrivenPlayer` / `RealtimeAudioDrivenPlayer` / `FallbackPlayer` 拆分为独立分支组件彻底规避。
3. **Remotion 渲染提速**：`remotion.config.ts` 中间帧格式设为 `jpeg` 并复用本机 Google Chrome（`chrome-for-testing`），6 并发下 10 秒 1080×1920 视频（301 帧）仅需约 35 秒；单帧 `still` 仍输出无损 PNG。
4. **长歌名排布保护**：`VinylMvPlayer.tsx` 自动检测歌名长度，超过 5 个汉字时自动微调字号并将 `SINGLE` 徽章移至歌手名右侧同行，避免三行堆叠或碰撞右上彩胶。
5. **TypeScript Composition Props 约束**：Remotion 4 的 `<Composition>` 要求 `defaultProps` 类型具有隐式索引签名，因此组件 Props 需声明为 `type` 而非 `interface`。

---

## 六、后续可扩展方向

- **横屏 16:9 双画幅模板**：复用同一套 `songs/<slug>/` 素材与 `audio-features.json`，新增 `1920×1080` 横屏左信息 + 右彩胶／歌词 Composition。
- **批量队列渲染脚本**：支持 `npm run render -- --all` 遍历 `songs/` 批量生成整张专辑或系列单曲 MV。
- **自动成片头中尾抽帧质检**：在 `render.mjs` 渲染结束后自动抽取片头、副歌、片尾三帧拼图供快速肉眼复核。
