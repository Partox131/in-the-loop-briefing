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

async function storiesFrom(browser, url, more) {
  const u = new URL(url); u.searchParams.set('clip', '1');
  const ctx = await browser.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(u.href, { waitUntil: 'load' });
  await page.waitForSelector('.pshell .map svg', { timeout: 60_000 });
  await page.waitForFunction(() => typeof window.itlClipStories === 'function' && window.itlClipStories().length > 0, null, { timeout: 30_000 });
  const out = await page.evaluate((more) => ({ stories: window.itlClipStories({ more }), candidates: window.itlClipCandidates?.() || [] }), more);
  await ctx.close();
  return out;
}

/** The server's events.json (travel advice), or null: a video never waits or fails on it. */
async function eventsDoc() {
  try {
    if (process.env.EVENTS_FILE) return JSON.parse(fs.readFileSync(process.env.EVENTS_FILE, 'utf8'));
    const r = await fetch(process.env.EVENTS_URL || 'https://api.inthelooplive.com/events.json', { signal: AbortSignal.timeout(15000) });
    return r.ok ? await r.json() : null;
  } catch (e) {
    console.log(`events.json not read (${e.message}): no travel warnings`);
    return null;
  }
}

/**
 * A file on the web: its text, or null when it isn't there (404). Throws when it can't be read.
 * `at`: one address or several for the same file ([url, headers]), taken in turn; `waits`: ms between tries.
 */
async function readWeb(at, waits = [3000, 6000]) {
  const from = Array.isArray(at) ? at : [[at]];
  for (let i = 0; ; i++) {
    const [url, headers] = from[i % from.length];
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return await r.text();
    } catch (e) {
      if (i >= waits.length) throw e;
      console.log(`${e.message}: trying again`);
      await new Promise((ok) => setTimeout(ok, waits[i]));
    }
  }
}
/** About 3 minutes of tries, over GitHub's file server and its API in turn (27 Dec 2026: 9 seconds of errors cost an evening video). */
const PATIENT = [2000, 5000, 10000, 20000, 30000, 45000, 60000];

/**
 * What today's morning video told (src/told.js), from the clips branch: its told list, or its
 * script when it has none. [] when there was no morning video today. When the files can't be
 * read the run fails: no evening video rather than one that repeats the morning's stories.
 * TOLD_BASE: where the morning video's files are (to try it elsewhere).
 */
async function morningTold(toldFromScript) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());
  const repo = process.env.GITHUB_REPOSITORY || 'Partox131/in-the-loop-briefing';
  const token = process.env.GITHUB_TOKEN;
  const read = (name) => readWeb(process.env.TOLD_BASE ? `${process.env.TOLD_BASE}/${name}` : [
    [`https://raw.githubusercontent.com/${repo}/clips/${name}`],
    [`https://api.github.com/repos/${repo}/contents/${name}?ref=clips`, { Accept: 'application/vnd.github.raw+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }],
  ], PATIENT);
  const list = await read(`loop-geo-${day}.told.json`);
  if (list) return JSON.parse(list);
  const script = await read(`loop-geo-${day}.script.txt`);
  if (!script) console.log('No morning video today: nothing to leave out.');
  return toldFromScript(script);
}

/** The server's storylines, or [] (then only the headlines' words tell a repeat). */
async function storylines() {
  try {
    return JSON.parse(await readWeb(process.env.STORYLINES_URL || 'https://api.inthelooplive.com/stories.json')).storylines || [];
  } catch (e) {
    console.log(`stories.json not read (${e.message}): repeats are found by their words only`);
    return [];
  }
}

async function main() {
  const [url, out, site, sfx, music] = process.argv.slice(2);
  if (!url || !out || !site) throw new Error('usage: news-video.cjs <clip url> out.mp4 <site dir> [sfx dir] [music.wav]');
  const { newsVideoSpec, videoCaptions, captionWords, alignWords, MAP_FLAG } = await import(path.join(__dirname, '..', 'src', 'news-video.js'));
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'news-video-'));
  let server = null;
  try {
    // up to 8 stories (19 Dec 2026: more news per video, like Fort's 6 to 9); &slot=evening for the evening video
    const q = new URL(url).searchParams;
    const n = Math.min(8, Math.max(1, Number(q.get('n')) || 3));
    const slot = q.get('slot') === 'evening' ? 'evening' : 'morning';
    // STORIES_FILE=<file.json>: the stories to tell instead of the live map's (to try the look offline;
    // not STORIES, which clip.yml already uses for how many stories to tell)
    const { stories: all, candidates } = process.env.STORIES_FILE ? { stories: JSON.parse(fs.readFileSync(process.env.STORIES_FILE, 'utf8')), candidates: [] } : await storiesFrom(browser, url, slot === 'evening');
    fs.writeFileSync(out.replace(/\.mp4$/, '') + '.stories.json', JSON.stringify(candidates, null, 2) + '\n');
    // the evening video leaves out what the morning one told (25 Dec 2026)
    let stories = all;
    if (slot === 'evening') {
      const { withoutTold, toldFromScript } = await import(path.join(__dirname, '..', 'src', 'told.js'));
      const { fresh, repeats } = withoutTold(all, await morningTold(toldFromScript), await storylines());
      for (const r of repeats) console.log(`left out, told this morning: "${r.headline}" (as "${r.told}")`);
      stories = fresh;
    }
    // travel warnings for "what this means for you" (19 Dec 2026); EVENTS_FILE=<file.json> offline, none if the server can't be reached
    const events = await eventsDoc();
    const spec = newsVideoSpec(stories, { n, slot, events });
    if (!spec) throw new Error(`No story fits the new look (of ${stories.length}).`);
    // credited Commons photos of the people the stories name (19 Dec 2026); NO_PHOTOS=1 leaves them out
    if (!process.env.NO_PHOTOS) {
      const lib = await import(path.join(__dirname, '..', 'src', 'video-photos.js'));
      const told = spec.segs.filter((s) => s.kind === 'story' && s.person);
      const photos = await require('./video-photos.cjs').fetchPhotos(told.map((s) => s.person), path.join(path.resolve(site), 'video-photos'), 'video-photos', lib);
      const used = new Set();
      for (const s of told) if (photos[s.person] && !used.has(s.person)) { s.photo = photos[s.person]; used.add(s.person); } // one person once a video
    }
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
    // when each word of the red headline is said (Kokoro's word times), so the look can light it up
    segs.forEach((s, i) => {
      const f = path.join(vo, `l${i}.words.json`);
      if (!s.punch || !fs.existsSync(f)) return;
      try { s.said = alignWords(s.punch.split(' '), JSON.parse(fs.readFileSync(f, 'utf8'))); } catch { /* no times: the headline just shows */ }
    });
    const total = segs.at(-1).start + segs.at(-1).dur;
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Toronto', day: 'numeric', month: 'short' }).format(new Date());
    const dayLong = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date()).replace(/^(\w+), /, '$1 · ');
    const plan = { segs, total, flags: MAP_FLAG, day, dayLong, hookWord: 'in geopolitics', slot, speed: (() => { try { return require('./speed-video.cjs').speedOf(); } catch { return 1; } })() };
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
    const check = await require('./check-video.cjs').start(); // what a viewer would notice (src/video-check.js)
    for (let i = 0; i < count; i++) {
      await p.evaluate((t) => window.render(t), i / FPS);
      if (check.due(i / FPS)) await check.read(p, '#f', i / FPS);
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
    // what it told, so the evening video can leave it out (src/told.js)
    const { toldOf } = await import(path.join(__dirname, '..', 'src', 'told.js'));
    fs.writeFileSync(out.replace(/\.mp4$/, '') + '.told.json', JSON.stringify(toldOf(spec), null, 2) + '\n');
    // the whole script and its sources, per video channel (19 Dec 2026; Studio posts the evening video with them)
    fs.writeFileSync(out.replace(/\.mp4$/, '') + '.captions.json', JSON.stringify(videoCaptions(spec, { skip: telegramNames() }), null, 2) + '\n');
    console.log(`Wrote ${out}: ${total.toFixed(1)} s, ${spec.stories} stories, ${count} frames`);
    check.finish(out, total);
  } finally {
    await browser.close();
    server?.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** Our Telegram channels' names (data/news.sources.json): kept out of the caption's sources (Telegram's terms: no AI on its content). */
function telegramNames() {
  // data/ in this repo; the public repo keeps the file at its root (build/build-site.js)
  for (const f of ['../data/news.sources.json', '../news.sources.json']) {
    try { return (require(f).telegram?.channels || []).map((c) => c.name).filter(Boolean); } catch { /* try the next */ }
  }
  console.log('warning: no news.sources.json, so Telegram names are not kept out of the caption');
  return [];
}

module.exports = { timing, readWeb };
if (require.main === module) main().catch((e) => { console.error(e.message || e); process.exit(1); });
