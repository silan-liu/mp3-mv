#!/usr/bin/env python3
"""
使用 librosa 从单曲 song.mp3 离线提取标准三件套音频特征，输出 songs/<slug>/audio-features.json：
1. bands（8 根纯梅尔频段，低音 -> 高音，全曲自适应归一化 + 快起慢落平滑）-> 驱动音浪柱
2. rms（全曲整体响度包络，0..1）-> 驱动背景光晕亮度与呼吸微缩放
3. bpm & beats（全曲速度与精确节拍时间戳数组）-> 驱动彩胶卡点微脉冲与强调动效

用法：
  npm run analyze -- 01-pocket-of-sunshine
  .venv/bin/python3 scripts/analyze-audio.py songs/01-pocket-of-sunshine [--fps 30] [--bands 8]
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


def apply_attack_release(seq: np.ndarray, attack: float = 0.85, release: float = 0.74) -> np.ndarray:
    """快起慢落平滑滤波：瞬态利落弹起、回落柔滑自然。"""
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
    parser = argparse.ArgumentParser(description="使用 librosa 提取标准三件套音频特征（bands / rms / beats）")
    parser.add_argument("song_dir", help="单曲目录路径，例如 songs/01-pocket-of-sunshine")
    parser.add_argument("--fps", type=int, default=0, help="视频帧率（默认读取 track.json 中的 fps 或 30）")
    parser.add_argument("--bands", type=int, default=8, help="纯频段数量（默认 8）")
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

    band_count = max(4, min(32, int(args.bands)))

    try:
        import librosa
    except ImportError:
        print("[analyze] 未检测到 librosa，请先在项目虚拟环境中安装：", file=sys.stderr)
        print("  .venv/bin/pip install librosa", file=sys.stderr)
        return 1

    sr = 22050
    hop_length = 256  # ~11.6ms 分析分辨率，后续精确重采样到视频帧网格

    print(f"[analyze] 使用 librosa 提取三件套特征：{audio_path.name} ({band_count} 频段 / RMS / Beat @ {fps}fps)...")
    y = decode_audio_mono(audio_path, target_sr=sr)
    duration = len(y) / sr
    total_frames = max(1, math.ceil(duration * fps))

    # 1. 纯频段特征：使用 32 通道梅尔频谱（45Hz ~ 10000Hz）均分聚合为 band_count 根纯低->高频段
    n_mels = band_count * 4
    mel = librosa.feature.melspectrogram(
        y=y,
        sr=sr,
        n_fft=2048,
        hop_length=hop_length,
        n_mels=n_mels,
        fmin=45.0,
        fmax=10000.0,
    )
    mel_db = librosa.power_to_db(mel, ref=np.max)

    # 2. RMS 整体响度特征（独立输出，用于光晕亮度与呼吸缩放，同时兼作静音门控）
    rms_raw = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop_length)[0]
    rms_norm = normalize_percentile(rms_raw, 5.0, 96.0)
    silence_gate = np.clip(rms_norm * 1.45, 0.0, 1.0)

    # 3. Beat 节拍跟踪：提取全曲估算 BPM 与每个节拍的精确时间戳（秒）
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop_length)
    tempo, beat_frames = librosa.beat.beat_track(
        onset_envelope=onset_env,
        sr=sr,
        hop_length=hop_length,
    )
    bpm = float(np.atleast_1d(tempo)[0])
    beat_times = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop_length)
    beats = [round(float(t), 3) for t in beat_times if 0.0 <= t <= duration]

    # 重采样到精确视频帧网格（0 .. total_frames - 1）
    analysis_frames = mel_db.shape[1]
    analysis_times = librosa.frames_to_time(np.arange(analysis_frames), sr=sr, hop_length=hop_length)
    target_times = np.arange(total_frames, dtype=np.float32) / float(fps)

    gate_f = np.interp(target_times, analysis_times, silence_gate[:analysis_frames]).astype(np.float32)
    rms_f = np.interp(target_times, analysis_times, rms_norm[:analysis_frames]).astype(np.float32)
    rms_smooth = apply_attack_release(rms_f, attack=0.38, release=0.86)

    bands_matrix = np.zeros((total_frames, band_count), dtype=np.float32)
    bins_per_band = n_mels // band_count

    for idx in range(band_count):
        lo_bin = idx * bins_per_band
        hi_bin = (idx + 1) * bins_per_band if idx + 1 < band_count else n_mels
        band_raw = np.mean(mel_db[lo_bin:hi_bin, :], axis=0)
        band_norm = normalize_percentile(band_raw, 10.0, 98.0)
        band_f = np.interp(target_times, analysis_times, band_norm[:analysis_frames]).astype(np.float32)
        shaped = np.power(band_f, 1.12) * gate_f
        bands_matrix[:, idx] = apply_attack_release(shaped, attack=0.85, release=0.74)

    frames_out = [
        {
            "time": round(float(target_times[i]), 3),
            "bands": [round(float(v), 4) for v in bands_matrix[i]],
            "rms": round(float(rms_smooth[i]), 4),
        }
        for i in range(total_frames)
    ]

    payload = {
        "source": "librosa",
        "fps": fps,
        "durationInSeconds": round(duration, 3),
        "bpm": round(bpm, 1),
        "bandCount": band_count,
        "beats": beats,
        "frames": frames_out,
    }

    out_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    size_kb = out_path.stat().st_size / 1024
    mean_bands = [round(float(np.mean(bands_matrix[:, i])), 3) for i in range(band_count)]
    print(
        f"[analyze] 完成！时长 {duration:.1f}s ({total_frames} 帧 @ {fps}fps) | "
        f"BPM≈{bpm:.1f} ({len(beats)} 拍) | 输出 {out_path.name} ({size_kb:.1f} KB)"
    )
    print(f"[analyze] {band_count} 频段均值={mean_bands} | RMS 均值={float(np.mean(rms_smooth)):.3f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
