#!/usr/bin/env python3
"""Sound effects for the daily clip, made from scratch (numpy only).

Like the music beds (scripts/make-music.py), nothing is sampled or
downloaded, so we own them outright and no platform can flag them.

    python3 scripts/make-sfx.py <out-dir>

writes, at 48 kHz mono:
  whoosh.wav  a short air swish that rises into the cut and falls away
              (each story change); its loudest point is at 0.30 s
  hit.wav     the opening: a fast whoosh into a low thump with a bright
              tick on top, so the first frame lands with weight; the
              thump is at 0.22 s
"""
import os, sys, wave
import numpy as np

SR = 48000
rng = np.random.default_rng(11)


def t_axis(d):
    return np.arange(int(d * SR)) / SR


def sweep_noise(d, f0, f1, f2, peak, q=2.2):
    """White noise through a band-pass whose centre glides f0 -> f1 (at
    `peak` s) -> f2, as air sounds when something rushes past. A simple
    two-pole resonator, re-tuned every sample."""
    n = int(d * SR)
    x = rng.standard_normal(n)
    t = t_axis(d)
    up = np.clip(t / peak, 0, 1)
    down = np.clip((t - peak) / max(1e-3, d - peak), 0, 1)
    fc = np.where(t < peak, f0 * (f1 / f0) ** (up ** 1.6), f1 * (f2 / f1) ** (down ** 0.7))
    y = np.zeros(n)
    y1 = y2 = 0.0
    for i in range(n):
        w = 2 * np.pi * fc[i] / SR
        r = np.exp(-w / (2 * q))
        a1, a2 = -2 * r * np.cos(w), r * r
        v = (1 - r) * x[i] - a1 * y1 - a2 * y2
        y[i] = v
        y2, y1 = y1, v
    return y


def swell(d, peak, rise=2.2, fall=3.0):
    """Loudness shape: eases in to `peak`, then dies away."""
    t = t_axis(d)
    up = np.clip(t / peak, 0, 1) ** rise
    down = np.clip(1 - (t - peak) / max(1e-3, d - peak), 0, 1) ** fall
    return np.where(t < peak, up, down)


def norm(y, db=-3.0):
    y = y - np.mean(y)
    return y / (np.max(np.abs(y)) + 1e-9) * 10 ** (db / 20)


def whoosh(d=0.75, peak=0.30):
    a = sweep_noise(d, 350, 2600, 500, peak) * swell(d, peak)
    b = sweep_noise(d, 180, 900, 220, peak, q=1.4) * swell(d, peak, 1.8, 2.4)
    y = a + 0.7 * b
    # A touch of stereo-less "doppler" flutter makes it feel like motion.
    y *= 1 + 0.15 * np.sin(2 * np.pi * 23 * t_axis(d))
    return norm(y, -4)


def hit(d=1.2, at=0.22):
    t = t_axis(d)
    pre = sweep_noise(d, 500, 3800, 700, at, q=2.6) * swell(d, at, 2.6, 6)
    k = np.clip(t - at, 0, None)
    on = (t >= at).astype(float)
    # Thump: a sine that drops 110 -> 45 Hz and decays.
    phase = 2 * np.pi * np.cumsum(45 + 65 * np.exp(-k * 18)) / SR
    thump = np.sin(phase) * np.exp(-k * 5.5) * on
    # Tick: a short bright click right on the beat.
    tick = rng.standard_normal(len(t)) * np.exp(-k * 120) * on
    tick = np.convolve(tick, [1, -1], mode='same')
    y = 0.55 * norm(pre) + 1.0 * thump + 0.25 * norm(tick)
    return norm(y, -2)


def write(path, y):
    pcm = (np.clip(y, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    os.makedirs(out, exist_ok=True)
    write(os.path.join(out, 'whoosh.wav'), whoosh())
    write(os.path.join(out, 'hit.wav'), hit())
    print('Wrote whoosh.wav and hit.wav to', out)
