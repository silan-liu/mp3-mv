#!/usr/bin/env python3
"""
使用 faster-whisper + 原歌词全局字符级序列对齐，同时输出：
1. 标准行级歌词：lyrics.lrc
2. 逐字时间轴歌词：lyrics-words.json（驱动柔和羽化 KTV 逐字点亮）

用法：
  npm run align -- 01-pocket-of-sunshine
"""

import argparse
import difflib
import json
import pathlib
import re
import sys
import unicodedata


SECTION_TAG_RE = re.compile(r"^\[[^\[\]]+\]$")


def format_lrc_timestamp(seconds: float) -> str:
    safe = max(0.0, seconds)
    mins = int(safe // 60)
    secs = safe % 60
    return f"[{mins:02d}:{secs:05.2f}]"


def is_alignable_char(ch: str) -> bool:
    return unicodedata.category(ch).startswith(("L", "N"))


def normalize_chars(text: str) -> str:
    return "".join(ch.lower() for ch in text if is_alignable_char(ch))


def load_lyric_lines(txt_path: pathlib.Path) -> list[str]:
    lines: list[str] = []
    for raw in txt_path.read_text(encoding="utf-8").splitlines():
        trimmed = raw.strip()
        if not trimmed or SECTION_TAG_RE.match(trimmed):
            continue
        lines.append(trimmed)
    return lines


def decode_audio_16k_mono(audio_path: pathlib.Path):
    """使用 PyAV 直接解码为 16kHz 单声道 float32，兼容 PyAV 19+。"""
    import av
    import numpy as np

    chunks = []
    resampler = av.AudioResampler(format="fltp", layout="mono", rate=16000)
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


def align_lines_and_words(
    lines: list[str],
    asr_chars: list[tuple[str, float, float]],
    audio_duration: float,
) -> tuple[list[dict], int, int, int]:
    """
    将 ASR 字符级起止时间戳通过全局保序匹配映射回原歌词，
    同时产出每一行的起止时间与逐字 { text, start, end } 数组。
    """
    ref_chars: list[str] = []
    line_spans: list[tuple[int, int]] = []
    # 记录每行原始字符中哪些位置对应到 ref_chars 的下标
    line_char_map: list[list[int | None]] = []

    for line in lines:
        start_idx = len(ref_chars)
        cmap: list[int | None] = []
        for ch in line:
            if is_alignable_char(ch):
                cmap.append(len(ref_chars))
                ref_chars.append(ch.lower())
            else:
                cmap.append(None)
        end_idx = len(ref_chars)
        line_spans.append((start_idx, end_idx))
        line_char_map.append(cmap)

    ref_str = "".join(ref_chars)
    asr_str = "".join(item[0] for item in asr_chars)

    matched_spans: list[tuple[float, float] | None] = [None] * len(ref_chars)
    matched_char_count = 0

    if ref_str and asr_str:
        matcher = difflib.SequenceMatcher(None, ref_str, asr_str, autojunk=False)
        for block in matcher.get_matching_blocks():
            for offset in range(block.size):
                _, c_start, c_end = asr_chars[block.b + offset]
                matched_spans[block.a + offset] = (c_start, c_end)
                matched_char_count += 1

    # 1. 先求每行起始时间（与行级 LRC 保持一致）
    n = len(lines)
    raw_starts: list[float | None] = []
    line_hits = 0
    for start_idx, end_idx in line_spans:
        line_start: float | None = None
        for idx in range(start_idx, end_idx):
            sp = matched_spans[idx]
            if sp is not None:
                back_shift = min(1.0, (idx - start_idx) * 0.24)
                line_start = max(0.0, sp[0] - back_shift)
                line_hits += 1
                break
        raw_starts.append(line_start)

    known = [(i, t) for i, t in enumerate(raw_starts) if t is not None]
    line_starts: list[float] = [0.0] * n

    if not known:
        usable = max(1.0, audio_duration - 2.0)
        for i in range(n):
            line_starts[i] = 1.0 + (usable * i / max(1, n))
    else:
        for i in range(n):
            if raw_starts[i] is not None:
                line_starts[i] = float(raw_starts[i])
                continue
            prev_anchor = next(((idx, t) for idx, t in reversed(known) if idx < i), None)
            next_anchor = next(((idx, t) for idx, t in known if idx > i), None)
            if prev_anchor and next_anchor:
                p_idx, p_t = prev_anchor
                n_idx, n_t = next_anchor
                line_starts[i] = p_t + (n_t - p_t) * ((i - p_idx) / (n_idx - p_idx))
            elif prev_anchor:
                p_idx, p_t = prev_anchor
                step = min(3.5, max(0.5, audio_duration - p_t - 1.5) / max(1, n - p_idx))
                line_starts[i] = p_t + step * (i - p_idx)
            elif next_anchor:
                n_idx, n_t = next_anchor
                step = min(3.0, n_t / max(1, n_idx + 1))
                line_starts[i] = max(0.2, n_t - step * (n_idx - i))

    for i in range(1, n):
        if line_starts[i] <= line_starts[i - 1] + 0.25:
            line_starts[i] = line_starts[i - 1] + 0.35
        line_starts[i] = min(line_starts[i], max(0.0, audio_duration - 0.3))

    # 2. 为每一行生成严密平滑的逐字 { text, start, end }
    structured: list[dict] = []
    for i, line in enumerate(lines):
        l_start = line_starts[i]
        next_limit = (
            max(l_start + 0.6, line_starts[i + 1] - 0.08)
            if i + 1 < n
            else min(audio_duration, l_start + 4.5)
        )

        # 确定行结束时间：优先取该行最后一个命中字符的 end，并限制在合理区间
        start_idx, end_idx = line_spans[i]
        last_hit_end = None
        for idx in range(end_idx - 1, start_idx - 1, -1):
            sp = matched_spans[idx]
            if sp is not None:
                tail_chars = (end_idx - 1) - idx
                last_hit_end = sp[1] + tail_chars * 0.22
                break

        default_end = min(next_limit, l_start + max(1.6, len(line) * 0.28))
        l_end = (
            min(next_limit, max(l_start + 0.6, last_hit_end))
            if last_hit_end is not None
            else default_end
        )

        # 为行内每个原始字符构造起止时间（已知点做锚点，中间点按比例线性插值）
        chars = list(line)
        m = len(chars)
        anchors: list[tuple[int, float, float]] = []
        for pos, ref_idx in enumerate(line_char_map[i]):
            if ref_idx is not None and matched_spans[ref_idx] is not None:
                c_s, c_e = matched_spans[ref_idx]
                # 过滤异常跨界时间戳
                if l_start - 0.5 <= c_s <= l_end + 0.5:
                    clamped_s = max(l_start, min(l_end - 0.06, c_s))
                    clamped_e = max(clamped_s + 0.06, min(l_end, c_e))
                    anchors.append((pos, clamped_s, clamped_e))

        words_out: list[dict] = []
        if not anchors:
            # 整行未直接命中时，按整行时长均匀分配每个字
            step = max(0.06, (l_end - l_start) / max(1, m))
            for pos, ch in enumerate(chars):
                ws = l_start + pos * step
                we = ws + step
                words_out.append({
                    "text": ch,
                    "start": round(ws, 3),
                    "end": round(we, 3),
                })
        else:
            # 基于锚点填充每个字符的起始时间
            char_starts: list[float] = [l_start] * m
            char_ends: list[float] = [l_end] * m

            # 按位置保序并过滤非单调锚点
            mono_anchors: list[tuple[int, float, float]] = []
            for pos, cs, ce in anchors:
                if not mono_anchors or cs >= mono_anchors[-1][1]:
                    mono_anchors.append((pos, cs, ce))

            # 扩展边界锚点：行首与行尾
            boundary = [(-1, l_start, l_start)] + mono_anchors + [(m, l_end, l_end)]
            for b_idx in range(len(boundary) - 1):
                p0, _, t0_end = boundary[b_idx]
                p1, t1_start, _ = boundary[b_idx + 1]

                if p0 >= 0:
                    char_starts[p0] = boundary[b_idx][1]
                    char_ends[p0] = max(boundary[b_idx][1] + 0.06, boundary[b_idx][2])

                gap_count = p1 - p0 - 1
                if gap_count > 0:
                    seg_start = t0_end if p0 >= 0 else l_start
                    seg_end = max(seg_start + 0.06 * gap_count, t1_start)
                    step = (seg_end - seg_start) / gap_count
                    for g in range(gap_count):
                        pos = p0 + 1 + g
                        char_starts[pos] = seg_start + g * step
                        char_ends[pos] = seg_start + (g + 1) * step

            # 单调递增与自然衔接修复
            for pos in range(m):
                if pos > 0 and char_starts[pos] < char_starts[pos - 1] + 0.03:
                    char_starts[pos] = char_starts[pos - 1] + 0.04
                min_end = char_starts[pos] + 0.08
                if pos + 1 < m:
                    next_s = char_starts[pos + 1]
                    # 避免过长空档或反转，让扫光衔接顺滑
                    char_ends[pos] = max(min_end, min(max(char_ends[pos], next_s), next_s + 0.12))
                else:
                    char_ends[pos] = max(min_end, min(l_end, char_ends[pos]))

                words_out.append({
                    "text": chars[pos],
                    "start": round(char_starts[pos], 3),
                    "end": round(char_ends[pos], 3),
                })

        final_end = words_out[-1]["end"] if words_out else round(l_end, 3)
        structured.append({
            "time": round(l_start, 3),
            "end": round(final_end, 3),
            "text": line,
            "words": words_out,
        })

    return structured, line_hits, matched_char_count, len(ref_chars)


def main() -> int:
    parser = argparse.ArgumentParser(description="使用 faster-whisper 生成行级 LRC 与逐字时间轴 JSON")
    parser.add_argument("song_dir", help="单曲目录路径，例如 songs/01-pocket-of-sunshine")
    parser.add_argument("--model", default="small", help="Whisper 模型大小（默认 small，可选 base/medium）")
    parser.add_argument("--language", default="zh", help="歌曲主语言代码（默认 zh）")
    args = parser.parse_args()

    song_dir = pathlib.Path(args.song_dir).resolve()
    audio_path = song_dir / "song.mp3"
    txt_path = song_dir / "lyrics.txt"
    lrc_path = song_dir / "lyrics.lrc"
    words_path = song_dir / "lyrics-words.json"

    if not audio_path.exists():
        print(f"[align] 缺少音频文件：{audio_path}", file=sys.stderr)
        return 1
    if not txt_path.exists():
        print(f"[align] 缺少纯文本歌词：{txt_path}", file=sys.stderr)
        return 1

    lines = load_lyric_lines(txt_path)
    if not lines:
        print(f"[align] 过滤段落标签后无有效歌词行：{txt_path}", file=sys.stderr)
        return 1

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print("[align] 未检测到 faster-whisper 依赖，请先在项目虚拟环境中安装：", file=sys.stderr)
        print("  python3 -m venv .venv && .venv/bin/pip install faster-whisper", file=sys.stderr)
        return 1

    print(f"[align] 加载 faster-whisper ({args.model}, int8 CPU) 处理 {audio_path.name} ({len(lines)} 行歌词)...")
    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    audio_waveform = decode_audio_16k_mono(audio_path)

    prompt_preview = "，".join(lines[:8])[:160]
    segments, info = model.transcribe(
        audio_waveform,
        language=args.language,
        word_timestamps=True,
        vad_filter=False,
        condition_on_previous_text=True,
        initial_prompt=prompt_preview,
    )

    asr_chars: list[tuple[str, float, float]] = []
    for seg in segments:
        for w in seg.words or []:
            norm = normalize_chars(w.word)
            if not norm:
                continue
            dur = max(0.02, float(w.end) - float(w.start))
            step = dur / len(norm)
            for idx, ch in enumerate(norm):
                c_start = float(w.start) + idx * step
                asr_chars.append((ch, c_start, c_start + step))

    duration = float(getattr(info, "duration", 0.0) or 0.0)
    if duration <= 0 and asr_chars:
        duration = asr_chars[-1][2] + 2.0

    print(f"[align] 音频时长 {duration:.1f}s，识别出 {len(asr_chars)} 个带时间戳字符，生成行级与逐字时间轴...")
    structured, line_hits, char_hits, total_chars = align_lines_and_words(lines, asr_chars, duration)

    lrc_rows = [f"{format_lrc_timestamp(row['time'])}{row['text']}" for row in structured]
    lrc_path.write_text("\n".join(lrc_rows) + "\n", encoding="utf-8")
    words_path.write_text(json.dumps(structured, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    line_rate = (line_hits / len(lines)) * 100
    char_rate = (char_hits / max(1, total_chars)) * 100
    print(f"[align] 对齐完成：行命中 {line_hits}/{len(lines)} ({line_rate:.1f}%) | 字命中 {char_hits}/{total_chars} ({char_rate:.1f}%)")
    print(f"[align] 已写入：{lrc_path.name} 与 {words_path.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
