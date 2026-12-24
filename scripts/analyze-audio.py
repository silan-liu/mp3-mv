#!/usr/bin/env python3
"""
使用 librosa 从单曲 song.mp3 离线提取真实音乐级音浪特征，输出为 songs/<slug>/audio-features.json。

提取逻辑：
1. PyAV 解码 MP3 为 22050 Hz 单声道 float32（不依赖全局 ffmpeg）
2. librosa.feature.melspectrogram 计算 24 通道梅尔频谱（贴合人耳听感），聚合为 6 个展示通道
3. librosa.onset.onset_strength 提取鼓点／重拍起音瞬态并融合到核心柱
4. librosa.feature.rms 计算全曲响度包络作为静音门控（前奏静音／尾奏淡出自然归零）
5. 全曲 p8~p98 分位自适应归一化 + 快起慢落包络，按目标 fps 精确重采样至每一帧

用法：
  npm run analyze -- 01-pocket-of-sunshine
  .venv/bin/python3 scripts/analyze-audio.py songs/01-pocket-of-sunshine [--fps 30]
"""

import argparse
import json
import math
import pathlib
import sys
import numpy as np


def decode_audio_mono(audio_path: pathlib.Path, target_sr: int = 22050) -> np.ndarray:
    import av

    chunks = []
    resampler = av.AudioResampler(format="fltp", layout="mono", rate=target_sr)
    with av.open(str(audio_path), mode="r") as container:
        audio_stream = next((s for s in container.streams if s.type == "audio"), None)
        if audio_stream is None:
            raise RuntimeError(f"未在文件中找到音频轨：{audio_path}")
        for frame in container.decode(audio_stream):
            for resampled in resampler.resample(frame):
                arr = resampled.to_ndarray()
                chunks.append(arr[0] if arr.ndim > 1 else arr)
        for flushed in resampler.resample(None):
            arr = flushed.to_ndarray()
            chunks.append(arr[0] if arr.ndim > 1 else arr)

    if not chunks:
        raise RuntimeError(f"音频解码结果为空：{audio_path}")
    return np.concatenate(chunks).astype(np.float32)


def normalize_percentile(arr: np.ndarray, low_p: float = 8.0, high_p: float = 98.0) -> np.ndarray:
    lo = float(np.percentile(arr, low_p))
    hi = float(np.percentile(arr, high_p))
    if hi - lo < 1e-6:
        return np.zeros_like(arr, dtype=np.float32)
    return np.clip((arr - lo) / (hi - lo), 0.0, 1.0).astype(np.float32)


def apply_attack_release(seq: np.ndarray, attack: float = 0.85, release: float = 0.72) -> np.ndarray:
    """快起慢落平滑滤波：鼓点瞬间利落弹起，回落柔滑不抽搐。"""
    out = np.zeros_like(seq, dtype=np.float32)
    prev = 0.0
    for i, val in enumerate(seq):
        v = float(val)
        if v >= prev:
            prev = prev + (v - prev) * attack
        else:
            prev = prev * release + v * (1.0 - release)
        out[i] = prev
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description="使用 librosa 提取单曲真实音浪数值特征")
    parser.add_argument("song_dir", help="单曲目录路径，例如 songs/01-pocket-of-sunshine")
    parser.add_argument("--fps", type=int, default=0, help="视频帧率（默认读取 track.json 中的 fps 或 30）")
    args = parser.parse_args()

    song_dir = pathlib.Path(args.song_dir).resolve()
    audio_path = song_dir / "song.mp3"
    track_path = song_dir / "track.json"
    out_path = song_dir / "audio-features.json"

    if not audio_path.exists():
        print(f"[analyze] 缺少音频文件：{audio_path}", file=sys.stderr)
        return 1

    fps = args.fps
    if fps <= 0 and track_path.exists():
        try:
            meta = json.loads(track_path.read_text(encoding="utf-8"))
            fps = int(meta.get("fps", 30))
        except Exception:
            fps = 30
    if fps <= 0:
        fps = 30

    try:
        import librosa
    except ImportError:
        print("[analyze] 未检测到 librosa，请先在项目虚拟环境中安装：", file=sys.stderr)
        print("  .venv/bin/pip install librosa", file=sys.stderr)
        return 1

    sr = 22050
    hop_length = 256  # ~11.6ms 高时间分辨率分析步长，后续插值到精确视频帧

    print(f"[analyze] 使用 librosa 分析 {audio_path.name} (sr={sr}, 目标 fps={fps})...")
    y = decode_audio_mono(audio_path, target_sr=sr)
    duration = len(y) / sr
    total_frames = max(1, math.ceil(duration * fps))

    # 1. 24 通道梅尔频谱（45Hz ~ 8500Hz，覆盖低鼓点、人声、吉他与高频泛音）
    mel = librosa.feature.melspectrogram(
        y=y,
        sr=sr,
        n_fft=2048,
        hop_length=hop_length,
        n_mels=24,
        fmin=45.0,
        fmax=8500.0,
    )
    mel_db = librosa.power_to_db(mel, ref=np.max)

    # 2. Onset 鼓点／重拍起音瞬态强度
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop_length)
    onset_norm = normalize_percentile(onset_env, 15.0, 98.5)

    # 3. RMS 总响度包络（用于静音门控，防止纯静音段底噪被放大）
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop_length)[0]
    rms_norm = normalize_percentile(rms, 5.0, 95.0)
    gate = np.clip(rms_norm * 1.4, 0.0, 1.0)

    # 将 24 个梅尔通道聚合成 6 根展示柱（山峰视觉排布：中间承接低鼓点与人声主频，两侧承接吉他与清脆高频）
    # mel idx 0..3: 低频鼓点 | 4..7: 贝斯低中频 | 8..11: 人声核心 | 12..15: 人声亮部 | 16..19: 吉他/器乐 | 20..23: 高频空气感
    display_groups = [
        (16, 20),  # 柱 1（左）：器乐泛音
        (4, 8),    # 柱 2（中左）：低中频贝斯
        (0, 4),    # 柱 3（核心左）：低频鼓点
        (8, 12),   # 柱 4（核心右）：人声主体
        (12, 16),  # 柱 5（中右）：人声亮部
        (20, 24),  # 柱 6（右）：高频空气感
    ]

    analysis_frames = mel_db.shape[1]
    analysis_times = librosa.frames_to_time(np.arange(analysis_frames), sr=sr, hop_length=hop_length)
    target_times = np.arange(total_frames, dtype=np.float32) / float(fps)

    # 先对静音门控与鼓点重采样到视频帧网格
    gate_f = np.interp(target_times, analysis_times, gate[:analysis_frames]).astype(np.float32)
    onset_f = np.interp(target_times, analysis_times, onset_norm[:analysis_frames]).astype(np.float32)

    bars_matrix = np.zeros((total_frames, len(display_groups)), dtype=np.float32)
    onset_weights = [0.16, 0.22, 0.30, 0.24, 0.18, 0.14]

    for idx, (lo_bin, hi_bin) in enumerate(display_groups):
        band_raw = np.mean(mel_db[lo_bin:hi_bin, :], axis=0)
        band_norm = normalize_percentile(band_raw, 10.0, 98.0)
        band_f = np.interp(target_times, analysis_times, band_norm[:analysis_frames]).astype(np.float32)

        # 融合鼓点瞬态并拉伸强弱拍对比，再经静音门控与快起慢落平滑
        w = onset_weights[idx]
        blended = np.clip(band_f * (1.0 - w) + onset_f * w, 0.0, 1.0)
        shaped = np.power(blended, 1.15) * gate_f
        bars_matrix[:, idx] = apply_attack_release(shaped, attack=0.86, release=0.74)

    # 提取低频背景呼吸能量（柔和慢速跟随低频与整体响度）
    bass_raw = np.mean(mel_db[0:5, :], axis=0)
    bass_norm = normalize_percentile(bass_raw, 10.0, 98.0)
    bass_f = np.interp(target_times, analysis_times, bass_norm[:analysis_frames]).astype(np.float32)
    bass_smooth = apply_attack_release(bass_f * gate_f, attack=0.35, release=0.88)

    # 压缩精度至 3 位小数，保持文件轻量且直观可读
    payload = {
        "source": "librosa",
        "fps": fps,
        "durationInSeconds": round(duration, 3),
        "barCount": len(display_groups),
        "bars": [[round(float(v), 3) for v in row] for row in bars_matrix],
        "bass": [round(float(v), 3) for v in bass_smooth],
    }

    out_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    size_kb = out_path.stat().st_size / 1024
    mean_bars = [round(float(np.mean(bars_matrix[:, i])), 3) for i in range(len(display_groups))]
    max_bars = [round(float(np.max(bars_matrix[:, i])), 3) for i in range(len(display_groups))]
    print(f"[analyze] 完成！时长 {duration:.1f}s ({total_frames} 帧 @ {fps}fps)，输出 {out_path.name} ({size_kb:.1f} KB)")
    print(f"[analyze] 6 通道均值={mean_bars} | 峰值={max_bars}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
