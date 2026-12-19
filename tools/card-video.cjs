#!/usr/bin/env node
// The alert's share card as a 9:16 video for an Instagram Reel (19 Dec 2026, from the givemotion ideas):
// tools/card-anim.html animates the card the server drew, this draws it frame by frame (30 fps) and
// adds a hit, a whoosh as the map comes in and a quiet music bed.
//
//   node tools/card-video.cjs card.jpg out.mp4 [sfx dir] [music.wav]
//
// Run by the Card video workflow (deploy/card-video.yml) in the public repo; Studio holds the Reel.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const FPS = 30;

async function main() {
  const [card, out, sfx, music] = process.argv.slice(2);
  if (!card || !out) throw new Error('usage: card-video.cjs card.jpg out.mp4 [sfx dir] [music.wav]');
  const jpg = fs.readFileSync(card);
  if (jpg[0] !== 0xff || jpg[1] !== 0xd8) throw new Error('the card is not a JPEG');
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'card-video-'));
  try {
    const page = await (await browser.newContext({ viewport: { width: 1080, height: 1920 } })).newPage();
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.goto(`file://${path.join(__dirname, 'card-anim.html')}`);
    const found = await page.evaluate((src) => window.build(src), `data:image/jpeg;base64,${jpg.toString('base64')}`);
    const { starts, total } = await page.evaluate(() => window.timing());
    console.log(`card: ${found.bands.length} parts, map ${found.map.join('-')}, marker ${found.marker ? found.marker.map(Math.round).join(',') : 'none'}`);
    const frames = path.join(work, 'frames');
    fs.mkdirSync(frames);
    const count = Math.ceil(total * FPS);
    for (let i = 0; i < count; i++) {
      const b64 = await page.evaluate((t) => { window.render(t); return document.getElementById('c').toDataURL('image/jpeg', 0.92).slice(23); }, i / FPS);
      fs.writeFileSync(path.join(frames, `f${String(i).padStart(4, '0')}.jpg`), Buffer.from(b64, 'base64'));
    }
    // sound: a hit on the first frame, a whoosh as the map comes in, the music bed fading out
    const ins = ['-framerate', String(FPS), '-i', path.join(frames, 'f%04d.jpg')], fx = [], labels = [];
    let k = 1;
    const add = (file, at, vol, lab, extra = '') => { ins.push('-i', file); fx.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${vol}dB${extra},adelay=${Math.max(0, Math.round(at * 1000))}:all=1[${lab}]`); labels.push(`[${lab}]`); k++; };
    const mapAt = starts[found.mapIndex] ?? 0.5;
    if (sfx && fs.existsSync(path.join(sfx, 'hit.wav'))) add(path.join(sfx, 'hit.wav'), 0, -5, 'h');
    if (sfx && fs.existsSync(path.join(sfx, 'whoosh.wav'))) add(path.join(sfx, 'whoosh.wav'), Math.max(0, mapAt - 0.3), -7, 'w');
    if (music && fs.existsSync(music)) add(music, 0, -15, 'm', `,atrim=0:${total.toFixed(2)},afade=t=out:st=${(total - 1.2).toFixed(2)}:d=1.2`);
    const audio = labels.length ? ['-filter_complex', `${fx.join(';')};${labels.join('')}amix=inputs=${labels.length}:normalize=0,atrim=0:${total.toFixed(2)}[a]`, '-map', '0:v', '-map', '[a]', '-c:a', 'aac', '-b:a', '160k'] : [];
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...ins, ...audio, '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', '-t', total.toFixed(2), out], { stdio: 'inherit' });
    console.log(`Wrote ${out}: ${total.toFixed(1)} s`);
  } finally {
    await browser.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
