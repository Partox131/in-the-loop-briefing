#!/usr/bin/env node
// Makes the morning video in its look (10 Dec 2026, reworked 11 Dec 2026: globe, toy
// scenes, big numbers; src/news-video.js): reads the
// day's stories from the live map (?clip=1, window.itlClipStories, with the morning
// drafts task's &rw= picks and plain words), writes the script, reads it with Kokoro
// (tools/tts-kokoro.py) and draws it frame by frame with tools/news-look.html.
//
//   TTS=kokoro VOICE=af_heart node tools/news-video.cjs <clip url> out.mp4 <site dir> [sfx dir] [music.wav]
//
// Next to the video it writes <out>.stories.json (the stories the drafts task can pick
// from, as tools/record-loop.cjs did) and <out>.script.txt (the spoken lines). Exits
// with an error when no story fits (no place on a region map, or all from Telegram):
// deploy/clip.yml then makes the video the old way (record-loop.cjs + edit-clip.cjs).

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const seconds = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim());

/** Seconds per part: the voice plus room to read the card; the opening and the end are short. */
function timing(segs, lens) {
  let at = 0;
  return segs.map((s, i) => {
    const pad = s.kind === 'hook' ? 1.0 : s.kind === 'end' ? 1.6 : 1.4;
    const dur = s.kind === 'story' ? Math.max(lens[i] + pad, 5) : lens[i] + pad;
    const o = { ...s, start: at, dur, vo: at + (i === 0 ? 0.15 : 0.35), len: lens[i] };
    at += dur;
    return o;
  });
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
/** Serves the site folder, with the look page at /news-look.html (so maps.json and flags/ are beside it). */
function serve(root, page) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/news-look.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(fs.readFileSync(page)); }
    const file = path.join(root, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(path.resolve(root)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

async function storiesFrom(browser, url) {
  const u = new URL(url); u.searchParams.set('clip', '1');
  const ctx = await browser.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(u.href, { waitUntil: 'load' });
  await page.waitForSelector('.pshell .map svg', { timeout: 60_000 });
  await page.waitForFunction(() => typeof window.itlClipStories === 'function' && window.itlClipStories().length > 0, null, { timeout: 30_000 });
  const out = await page.evaluate(() => ({ stories: window.itlClipStories(), candidates: window.itlClipCandidates?.() || [] }));
  await ctx.close();
  return out;
}

async function main() {
  const [url, out, site, sfx, music] = process.argv.slice(2);
  if (!url || !out || !site) throw new Error('usage: news-video.cjs <clip url> out.mp4 <site dir> [sfx dir] [music.wav]');
  const { newsVideoSpec, captionWords, MAP_FLAG } = await import(path.join(__dirname, '..', 'src', 'news-video.js'));
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'news-video-'));
  let server = null;
  try {
    // STORIES_FILE=<file.json>: the stories to tell instead of the live map's (to try the look offline;
    // not STORIES, which clip.yml already uses for how many stories to tell)
    const { stories, candidates } = process.env.STORIES_FILE ? { stories: JSON.parse(fs.readFileSync(process.env.STORIES_FILE, 'utf8')), candidates: [] } : await storiesFrom(browser, url);
    fs.writeFileSync(out.replace(/\.mp4$/, '') + '.stories.json', JSON.stringify(candidates, null, 2) + '\n');
    const n = Math.min(5, Math.max(1, Number(new URL(url).searchParams.get('n')) || 3));
    const spec = newsVideoSpec(stories, { n });
    if (!spec) throw new Error(`No story fits the new look (of ${stories.length}).`);
    // the voice: one file per part
    const vo = path.join(work, 'vo');
    fs.mkdirSync(vo, { recursive: true });
    // Piper (the back-up voice, `voice: piper:ryan`) goes through voiceover.cjs; before 17 Dec 2026 it was
    // handed to the Kokoro script, failed, and the video fell back to the old look.
    if (process.env.TTS === 'piper' && !process.env.TTS_SCRIPT) require('./voiceover.cjs').synth(spec.segs.map((s) => s.say), vo);
    else {
      const tts = process.env.TTS_SCRIPT || path.join(__dirname, 'tts-kokoro.py');
      execFileSync(process.env.PYTHON || 'python3', [tts, process.env.VOICE || 'af_heart', vo, process.env.SPEED || '1.08'], { input: JSON.stringify(spec.segs.map((s) => s.say)), stdio: ['pipe', 'ignore', 'inherit'] });
    }
    const lens = spec.segs.map((_, i) => seconds(path.join(vo, `l${i}.wav`)));
    const segs = timing(spec.segs, lens).map((s) => (s.show ? { ...s, words: captionWords(s.show) } : s));
    const total = segs.at(-1).start + segs.at(-1).dur;
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Toronto', day: 'numeric', month: 'short' }).format(new Date());
    const dayLong = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date()).replace(/^(\w+), /, '$1 · ');
    const plan = { segs, total, flags: MAP_FLAG, day, dayLong, hookWord: 'in geopolitics' };
    server = await serve(path.resolve(site), path.join(__dirname, 'news-look.html'));
    const ctx = await browser.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5 });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.error('page error:', e.message));
    await p.goto(`http://127.0.0.1:${server.address().port}/news-look.html`);
    const ticks = await p.evaluate((pl) => window.build(pl), plan);
    const frames = path.join(work, 'frames');
    fs.mkdirSync(frames);
    const FPS = 30;
    const count = Math.ceil(total * FPS);
    for (let i = 0; i < count; i++) {
      await p.evaluate((t) => window.render(t), i / FPS);
      await p.locator('#f').screenshot({ path: path.join(frames, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 90 });
    }
    // sound: the voice, a hit on the first frame, a whoosh into each part, the music bed
    const ins = ['-framerate', String(FPS), '-i', path.join(frames, 'f%05d.jpg')], fx = [], labels = [];
    let k = 1;
    const add = (file, at, vol, lab) => { ins.push('-i', file); fx.push(`[${k}:a]aresample=48000,aformat=channel_layouts=mono,volume=${vol}dB,adelay=${Math.max(0, Math.round(at * 1000))}:all=1[${lab}]`); labels.push(`[${lab}]`); k++; };
    segs.forEach((s, i) => add(path.join(vo, `l${i}.wav`), s.vo, 1, `v${i}`));
    if (sfx && fs.existsSync(path.join(sfx, 'hit.wav'))) add(path.join(sfx, 'hit.wav'), 0, -5, 'h');
    if (sfx && fs.existsSync(path.join(sfx, 'whoosh.wav'))) segs.slice(1).forEach((s, i) => add(path.join(sfx, 'whoosh.wav'), s.start - 0.3, -6, `w${i}`));
    // a soft tick as each icon of a story's count pops in (made here: a 40 ms tone)
    if (ticks.length) {
      const tick = path.join(work, 'tick.wav');
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=f=1800:d=0.04', '-af', 'afade=t=out:d=0.04,volume=0.6', tick]);
      ticks.forEach((at, i) => add(tick, at, -12, `t${i}`));
    }
    if (music && fs.existsSync(music)) {
      ins.push('-i', music);
      fx.push(`[${k}:a]aresample=48000,aformat=channel_layouts=mono,atrim=0:${total.toFixed(2)},volume=-17dB,afade=t=in:d=0.4,afade=t=out:st=${(total - 2).toFixed(2)}:d=2[m]`); labels.push('[m]');
    }
    fx.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=longest,atrim=0:${total.toFixed(2)},alimiter=limit=0.89,loudnorm=I=-14:TP=-1.5:LRA=11[a]`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...ins, '-filter_complex', fx.join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
    fs.writeFileSync(out.replace(/\.mp4$/, '') + '.script.txt', spec.segs.map((s) => s.say).join('\n') + '\n');
    console.log(`Wrote ${out}: ${total.toFixed(1)} s, ${spec.stories} stories, ${count} frames`);
  } finally {
    await browser.close();
    server?.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

module.exports = { timing };
if (require.main === module) main().catch((e) => { console.error(e.message || e); process.exit(1); });
