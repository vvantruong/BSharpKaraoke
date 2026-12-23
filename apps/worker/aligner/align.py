"""Forced alignment of known lyrics to a vocal stem.

Reads {"audio": path, "lines": [["word", ...], ...]} on stdin and prints
{"lines": [[{"fs", "fe", "score"}, ...], ...]} on stdout.

The lyrics are already known, so nothing is transcribed. Meta's MMS_FA model
scores every 20 ms of audio against every letter, and a Viterbi search finds the
one path that sings all the words in order. Then:

- fs is the start of the word's first vowel, which is where a listener hears the
  word land, snapped to the nearest rise in vocal energy.
- fe follows the sustained note until the voice drops or the next word begins.
- A wildcard between lines soaks up ad-libs and breaths that are not in the lyrics.
"""
import json
import re
import subprocess
import sys
import unicodedata

import numpy as np
import torch
from torchaudio.functional import forced_align, merge_tokens
from torchaudio.pipelines import MMS_FA

SR = 16000
CHUNK = 30 * SR
CONTEXT = 2 * SR
STRIDE = 320
HOP = 160
VOWELS = set("aeiouy")
WILDCARD_COST = -1.2
LONGEST_NOTE = 5.0  # past this it is bleed from the band, not a held word
MAX_CONSONANT = 0.12  # a long sung "mmm" or "lll" still counts as the word starting


def progress(value):
    print(f"PROGRESS {value:.3f}", file=sys.stderr, flush=True)


def load(path):
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-",
    ])
    return np.frombuffer(raw, dtype=np.float32).copy()


def romanizer():
    try:
        import uroman
        return uroman.Uroman().romanize_string
    except ImportError:
        return None


def normalize(word, romanize):
    text = word.lower().replace("đ", "d").replace("’", "'")
    text = "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))
    if romanize and re.search(r"[^\W\d_a-z]", text):
        text = romanize(text).lower()
    return re.sub(r"[^a-z']", "", text).strip("'")


def emissions(audio, device):
    model = MMS_FA.get_model(with_star=False).to(device).eval()
    parts = []
    with torch.inference_mode():
        for start in range(0, len(audio), CHUNK):
            left = max(0, start - CONTEXT)
            right = min(len(audio), start + CHUNK + CONTEXT)
            piece = torch.from_numpy(audio[left:right])
            if len(piece) < 800:
                break
            out, _ = model(piece[None].to(device))
            out = torch.log_softmax(out[0].float().cpu(), dim=-1)
            first = (start - left) // STRIDE
            wanted = (min(len(audio), start + CHUNK) - start) // STRIDE
            part = out[first:first + wanted]
            if len(part) < wanted:
                part = torch.cat([part, part[-1:].repeat(wanted - len(part), 1)])
            parts.append(part)
            progress(0.1 + 0.75 * min(1, (start + CHUNK) / len(audio)))
    return torch.cat(parts)


def envelope(audio):
    n = len(audio) // HOP
    frames = audio[: n * HOP].reshape(n, HOP)
    rms = np.sqrt((frames ** 2).mean(1) + 1e-12)
    rms = np.convolve(rms, np.ones(3) / 3, mode="same")
    return 20 * np.log10(rms + 1e-6)


def snap_onset(db, seconds, floor):
    """Move to the steepest energy rise close by. Legato notes have none and stay put."""
    centre = int(seconds * SR / HOP)
    lo, hi = max(3, centre - 7), min(len(db) - 4, centre + 5)
    if hi <= lo:
        return seconds
    rises = np.array([db[i + 3] - db[i - 3] for i in range(lo, hi)])
    best = int(rises.argmax())
    if rises[best] < 6 or db[lo + best + 3] < floor:
        return seconds
    return (lo + best) * HOP / SR


def main():
    job = json.load(sys.stdin)
    lines = job["lines"]
    audio = load(job["audio"])
    if len(audio) < SR:
        raise SystemExit("The vocal stem is too short to align")
    progress(0.05)
    device = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
    romanize = romanizer()
    table = MMS_FA.get_dict(star=None)
    star = len(table)

    log_probs = emissions(audio, device)
    db = envelope(audio)
    floor = max(np.percentile(db, 95) - 32, -52)

    # Where nobody is singing, only silence is a sensible reading.
    per = STRIDE // HOP
    loud = np.array([db[i * per:(i + 1) * per].max(initial=-120) > floor - 8 for i in range(len(log_probs))])
    quiet = torch.from_numpy(~loud)
    log_probs[quiet, 1:] -= 6
    log_probs = torch.cat([log_probs, torch.full((len(log_probs), 1), WILDCARD_COST)], dim=1)

    tokens, owners = [star], [None]
    readable = 0
    for li, words in enumerate(lines):
        for wi, word in enumerate(words):
            text = normalize(word, romanize)
            readable += bool(text)
            for c in text or "*":
                tokens.append(table.get(c, star))
                owners.append((li, wi, c))
        tokens.append(star)
        owners.append(None)
    if not readable:
        raise SystemExit("These lyrics need the uroman package: run npm run setup:aligner")
    repeats = sum(a == b for a, b in zip(tokens, tokens[1:]))
    if len(tokens) + repeats > len(log_probs):
        raise SystemExit("There are more lyrics than this recording has room for")

    path, scores = forced_align(log_probs[None], torch.tensor([tokens]), blank=0)
    spans = merge_tokens(path[0], scores[0], blank=0)
    progress(0.95)

    ratio = len(audio) / len(log_probs) / SR
    found = {}
    for span, owner in zip(spans, owners):
        if owner is None:
            continue
        li, wi, c = owner
        entry = found.setdefault((li, wi), {"start": span.start, "end": span.end, "vowel": None, "scores": []})
        entry["end"] = span.end
        entry["scores"].append(float(np.exp(span.score)))
        if entry["vowel"] is None and c in VOWELS:
            entry["vowel"] = span.start

    order = [(li, wi) for li, words in enumerate(lines) for wi in range(len(words))]
    onset, previous = {}, -1.0
    for key in order:
        entry = found[key]
        start = entry["start"] * ratio
        vowel = entry["vowel"] * ratio if entry["vowel"] is not None else start
        raw = min(vowel, start + MAX_CONSONANT)
        at = max(snap_onset(db, raw, floor), previous + 0.06)
        onset[key] = previous = at

    out = [[None] * len(words) for words in lines]
    total = len(audio) / SR
    for i, key in enumerate(order):
        entry = found[key]
        limit = onset[order[i + 1]] - 0.02 if i + 1 < len(order) else total
        limit = min(limit, onset[key] + LONGEST_NOTE)
        at = max(int(onset[key] * SR / HOP) + 6, int(entry["end"] * ratio * SR / HOP))
        stop, low = min(len(db), int(limit * SR / HOP)), 0
        while at < stop and low < 10:
            low = low + 1 if db[at] < floor else 0
            at += 1
        end = min(limit, (at - low) * HOP / SR)
        out[key[0]][key[1]] = {
            "fs": round(onset[key], 3),
            "fe": round(max(end, onset[key] + 0.05), 3),
            "score": round(float(np.mean(entry["scores"])), 3),
        }
    progress(1)
    json.dump({"lines": out}, sys.stdout)


if __name__ == "__main__":
    main()
