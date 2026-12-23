"""Write down the lyrics of a vocal stem. Reads {"audio", "language"} on stdin.

Prints {"words": [...]}. Times are not reported here on purpose: align.py measures
them far more precisely once the words are known, and the pauses then give the lines.
"""
import json
import re
import subprocess
import sys

import numpy as np
from faster_whisper import WhisperModel

JUNK = re.compile(r"subscribe|ghiền mì|video hấp dẫn|đăng ký kênh|singing in|foreign language|^\W*$", re.I)


def load(path):
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"])
    return np.frombuffer(raw, dtype=np.float32).copy()


def main():
    job = json.load(sys.stdin)
    language = job.get("language")
    model = WhisperModel(job.get("model") or "large-v3", device="cpu", compute_type="int8", cpu_threads=6)
    segments, info = model.transcribe(
        load(job["audio"]),
        language=None if language in (None, "", "auto") else language,
        word_timestamps=True,
        vad_filter=True,
        condition_on_previous_text=False,
        beam_size=2,
    )
    words = []
    for segment in segments:
        print(f"PROGRESS {min(1, segment.end / max(1, info.duration)):.3f}", file=sys.stderr, flush=True)
        if not JUNK.search(segment.text):
            words += [word.word.strip() for word in segment.words or [] if word.word.strip()]
    json.dump({"words": words, "language": info.language}, sys.stdout)


if __name__ == "__main__":
    main()
