#!/usr/bin/env node
// Cuts a recording from tools/record-loop.cjs into a tight, voiced clip
// (Amir, 2 Dec 2026: the first seconds decide whether people keep watching,
// so the news has to start at once and the moves between stories must be
// smooth, with a whoosh).
//
//   TTS=kokoro VOICE=af_heart node tools/edit-clip.cjs silent.mp4 out.mp4 [segmentWord] [sfxDir]
//
// What it does with <silent>.cues.json:
//   - drops the lead-in (page loading, the world map), so the very first
//     frame is story 1 with its headline, and the voice starts reading it
//     about a quarter of a second in, over a quick punch-in zoom and a hit;
//   - keeps each story only as long as its line takes to read (plus a beat),
//     instead of a fixed 9 s, and drops the flight between regions where the
//     old headline sits over a blank map;
//   - joins stories with a fast zoom-through (ffmpeg xfade "zoomin") and a
//     whoosh, and fades to the end card for the closing line.
// Sound effects come from tools/make-sfx.py (made from scratch, we own
// them); without sfxDir the clip has no effects. Voice lines are the cards'
// own words (tools/voiceover.cjs lineFor), so no AI writes anything.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { linesFor, synth } = require('./voiceover.cjs');

const FPS = 30;
const XF = 0.4; // seconds each story change takes
const PUNCH = 0.45; // opening zoom: 1.14x down to 1x over this long
const VOICE_IN = 0.22; // first line starts this far in
const AFTER = 0.55; // a beat after each line before the next story
const MIN_STORY = 3.2;
const MAX_TEMPO = 1.15;
const WHOOSH_PEAK = 0.3; // where make-sfx.py's whoosh is loudest
const HIT_DB = -5, WHOOSH_DB = -4;

const seconds = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim());

/**
 * The edit: which part of the recording each story keeps, where it lands in
 * the clip, and where its line and whoosh go. `lens` are the spoken lines'
 * lengths in seconds; the last cue is the end card.
 */
function plan(cues, lens, duration) {
  const segs = [];
  // How long the page held each story (?stop=): the shortest gap between
  // cards. A longer gap means the camera flew to another region after the
  // hold, with the old headline still up; that part is never used.
  const gaps = cues.slice(1).map((c, i) => c.t - cues[i].t);
  const stop = gaps.length ? Math.min(...gaps) : Infinity;
  let at = 0; // where the next segment starts in the clip
  cues.forEach((c, i) => {
    const last = i === cues.length - 1;
    const next = cues[i + 1];
    // The card is fully drawn a moment after it is noted. The first frame is the video's cover
    // on some apps, so story 1 starts later: at +0.15 s the 6 Dec clip still opened on the page loading.
    const src = c.t + (i === 0 ? 0.45 : 0.05);
    const room = Math.min(next ? next.t : duration, c.end ? Infinity : c.t + stop) - src - 0.1;
    const voiceAt = i === 0 ? VOICE_IN : XF * 0.6;
    let tempo = 1, cut = null, len;
    if (c.end || last) {
      len = voiceAt + lens[i] + 1.4;
    } else {
      const fit = room - voiceAt - AFTER;
      tempo = Math.min(MAX_TEMPO, Math.max(1, lens[i] / Math.max(0.5, fit)));
      const spoken = lens[i] / tempo;
      if (spoken > fit) cut = Math.max(0.5, fit);
      len = Math.max(MIN_STORY, Math.min(room, voiceAt + (cut ?? spoken) + AFTER + (next?.end ? 0 : XF)));
    }
    const hold = Math.max(0, src + len - (next ? next.t : duration));
    segs.push({ src, len, hold, start: at, voice: at + voiceAt, tempo, cut, end: Boolean(c.end) });
    at += len - (next ? XF : 0);
  });
  const total = segs.at(-1).start + segs.at(-1).len;
  // A whoosh at the middle of each change; the hit on the first frame.
  const whooshes = segs.slice(1).filter((s) => !s.end).map((s) => s.start + XF / 2 - WHOOSH_PEAK);
  return { segs, whooshes, total };
}

// The zoom-through between stories (an xfade custom expression; P runs 1 -> 0
// over the change). The outgoing story rushes towards the viewer (up to
// 1.7x), the incoming one arrives from 1.7x and settles to 1x, with a short
// cross-fade in the middle, so it reads as one continuous push forward.
const ZOOM_THROUGH = (() => {
  const q = '(1-P)';
  const za = `(1+0.7*pow(min(1,${q}/0.55),2))`, zb = `(1+0.7*pow(min(1,(1-${q})/0.55),2))`;
  const at = (z, f) => `${f}(W/2+(X-W/2)/${z},H/2+(Y-H/2)/${z})`;
  const pick = (z, p) => `if(eq(PLANE,0),${at(z, `${p}0`)},if(eq(PLANE,1),${at(z, `${p}1`)},${at(z, `${p}2`)}))`;
  const w = `clip((${q}-0.38)/0.24,0,1)`;
  return `${pick(za, 'a')}*(1-${w})+${pick(zb, 'b')}*${w}`;
})();

/** ffmpeg filter graph for the picture: trims, the opening punch-in, the joins. */
function videoGraph(segs) {
  const parts = segs.map((s, i) => {
    let f = `[0:v]trim=start=${s.src.toFixed(3)}:duration=${(s.len - s.hold).toFixed(3)},setpts=PTS-STARTPTS`;
    if (s.hold > 0) f += `,tpad=stop_mode=clone:stop_duration=${s.hold.toFixed(3)}`;
    if (i === 0) {
      // Punch-in: start 14% closer and ease out to the full frame.
      const z = `(1+0.14*pow(max(0,1-t/${PUNCH}),2))`;
      f += `,scale=w='trunc(1080*${z}/2)*2':h='trunc(1920*${z}/2)*2':eval=frame,crop=1080:1920:'(iw-1080)/2':'(ih-1920)/2'`;
    }
    return `${f},fps=${FPS},format=yuv420p,settb=AVTB[s${i}]`;
  });
  let prev = 's0', acc = segs[0].len;
  const joins = segs.slice(1).map((s, k) => {
    const out = k === segs.length - 2 ? 'v' : `j${k}`;
    const kind = s.end ? 'transition=fade' : `transition=custom:expr='${ZOOM_THROUGH}'`;
    const f = `[${prev}][s${k + 1}]xfade=${kind}:duration=${XF}:offset=${(acc - XF).toFixed(3)}[${out}]`;
    acc += s.len - XF;
    prev = out;
    return f;
  });
  if (segs.length === 1) joins.push('[s0]null[v]');
  return [...parts, ...joins].join(';');
}

function main() {
  const [clip, out, segWord, sfxDir] = process.argv.slice(2);
  if (!clip || !out) throw new Error('usage: edit-clip.cjs silent.mp4 out.mp4 [segmentWord] [sfxDir]');
  const { cues, duration } = JSON.parse(fs.readFileSync(clip.replace(/\.mp4$/, '') + '.cues.json', 'utf8'));
  if (!cues.length) throw new Error('No cues: the loop did not show any story.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'itl-edit-'));
  const lines = linesFor(cues, segWord);
  const raws = synth(lines, dir);
  const { segs, whooshes, total } = plan(cues, raws.map(seconds), duration);

  // Voice lines, fitted to their stories.
  const fits = segs.map((s, i) => {
    const fit = path.join(dir, `f${i}.wav`);
    const af = [`atempo=${s.tempo.toFixed(3)}`];
    if (s.cut) af.push(`afade=t=out:st=${Math.max(0, s.cut - 0.15).toFixed(2)}:d=0.15`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raws[i], '-af', af.join(','), ...(s.cut ? ['-t', s.cut.toFixed(2)] : []), fit]);
    console.log(`${s.voice.toFixed(1)} s  ${s.tempo > 1 ? `(×${s.tempo.toFixed(2)}) ` : ''}${s.cut ? '(cut) ' : ''}${lines[i]}`);
    return fit;
  });
  const sfx = sfxDir && fs.existsSync(path.join(sfxDir, 'whoosh.wav')) ? sfxDir : null;
  const audioIn = [...fits, ...(sfx ? [path.join(sfx, 'hit.wav'), ...whooshes.map(() => path.join(sfx, 'whoosh.wav'))] : [])];
  const ms = (t) => Math.max(0, Math.round(t * 1000));
  const vo = segs.map((s, i) => `[${i + 1}:a]aresample=48000,adelay=${ms(s.voice)}:all=1[a${i}]`);
  const voMix = `${segs.map((_, i) => `[a${i}]`).join('')}amix=inputs=${segs.length}:normalize=0,apad,atrim=0:${total.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11[vo]`;
  const fx = [];
  if (sfx) {
    const base = fits.length + 1;
    fx.push(`[${base}:a]aresample=48000,volume=${HIT_DB}dB[h]`);
    whooshes.forEach((t, k) => fx.push(`[${base + 1 + k}:a]aresample=48000,volume=${WHOOSH_DB}dB,adelay=${ms(t)}:all=1[w${k}]`));
    fx.push(`[vo][h]${whooshes.map((_, k) => `[w${k}]`).join('')}amix=inputs=${2 + whooshes.length}:normalize=0:duration=first,alimiter=limit=0.89[aout]`);
  } else fx.push('[vo]anull[aout]');
  const graph = [videoGraph(segs), ...vo, voMix, ...fx].join(';');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', clip, ...audioIn.flatMap((f) => ['-i', f]), '-filter_complex', graph,
    '-map', '[v]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-t', total.toFixed(3), '-movflags', '+faststart', out]);
  fs.writeFileSync(out.replace(/\.mp4$/, '') + '.script.txt', lines.join('\n') + '\n');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`Wrote ${out} (${total.toFixed(1)} s; the recording was ${duration.toFixed(1)} s)`);
}

module.exports = { plan, videoGraph };
if (require.main === module) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
