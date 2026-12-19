#!/usr/bin/env python3
"""Reads lines with Kokoro (open-weight text-to-speech, Apache 2.0, runs on CPU).

    echo '["First line.", "Second line."]' | python3 tts-kokoro.py af_heart out-dir [speed]

Writes out-dir/l0.wav, l1.wav, ... (24 kHz mono) and l0.words.json, ... (each word
with the seconds it starts and ends, from Kokoro's timestamps). Voices whose name starts
with "b" are British English; the rest American English.
"""
import json, os, sys
import numpy as np
import soundfile as sf
from kokoro import KPipeline

voice, out = sys.argv[1], sys.argv[2]
speed = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
os.makedirs(out, exist_ok=True)
pipe = KPipeline(lang_code='b' if voice.startswith('b') else 'a', repo_id='hexgrad/Kokoro-82M')
for i, text in enumerate(json.load(sys.stdin)):
    parts, words, at = [], [], 0.0
    for r in pipe(text, voice=voice, speed=speed):
        if r.audio is None:
            continue
        a = np.asarray(r.audio)
        # each word's time, from Kokoro's own durations (19 Dec 2026: the videos light up the word
        # being said); punctuation tokens join the word before them
        for t in (getattr(r, 'tokens', None) or []):
            if getattr(t, 'start_ts', None) is None:
                continue
            w = {'word': t.text, 'start': round(at + t.start_ts, 3), 'end': round(at + (t.end_ts or t.start_ts), 3)}
            if words and not any(c.isalnum() for c in t.text):
                words[-1]['word'] += t.text
            else:
                words.append(w)
        parts.append(a)
        at += len(a) / 24000
    sf.write(os.path.join(out, f'l{i}.wav'), np.concatenate(parts) if parts else np.zeros(2400), 24000)
    with open(os.path.join(out, f'l{i}.words.json'), 'w') as f:
        json.dump(words, f)
    print(f'l{i}.wav', flush=True)
