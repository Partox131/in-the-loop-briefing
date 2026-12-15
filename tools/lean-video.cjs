// Makes one lean video (src/lean-video.js) as a 1080x1920 MP4: our own look
// (tools/lean-look.html) with toy-style 3D scenes (tools/lean-toys.js), a voice
// (Kokoro, tools/tts-kokoro.py), our hit, whoosh and ticks, and a music bed.
// Runs in the public repo's Lean video workflow (deploy/lean-video.yml), from tools/.
//
//   VOICE=af_heart node tools/lean-video.cjs spec.json out.mp4 <sfx dir> [music.wav]
//
// Every word on screen is the spec's: outlets' own headlines and fixed templates
// (no AI). Frames are drawn one at a time (deterministic, ~2 minutes for 30 s).

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ID = /^(words|ladder|split)-[0-9a-z]{8}-[0-9]{8}$/;
const seconds = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim());

/** Throws unless the spec is one src/lean-video.js could have written. */
function checkSpec(spec) {
  if (!ID.test(spec?.id || '')) throw new Error('bad id');
  if (!Array.isArray(spec.scenes) || spec.scenes.length < 2 || spec.scenes.length > 9) throw new Error('bad scenes');
  for (const s of spec.scenes) if (typeof s.say !== 'string' || !s.say.trim() || s.say.length > 400) throw new Error('bad line');
  return spec;
}

async function main() {
  const [specFile, out, sfx, music] = process.argv.slice(2);
  const spec = checkSpec(JSON.parse(fs.readFileSync(specFile, 'utf8')));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lean-video-'));
  const vo = path.join(work, 'vo');
  fs.mkdirSync(vo, { recursive: true });
  const tts = process.env.TTS_SCRIPT || path.join(__dirname, 'tts-kokoro.py');
  execFileSync(process.env.PYTHON || 'python3', [tts, process.env.VOICE || 'af_heart', vo, process.env.SPEED || '1.1'], { input: JSON.stringify(spec.scenes.map((s) => s.say)), stdio: ['pipe', 'ignore', 'inherit'] });
  const lens = spec.scenes.map((_, i) => seconds(path.join(vo, `l${i}.wav`)));

  const { chromium } = require('playwright');
  const b = await chromium.launch();
  const frames = path.join(work, 'frames');
  fs.mkdirSync(frames);
  let plan, n = 0;
  try {
    const p = await (await b.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5 })).newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('file://' + path.join(__dirname, 'lean-look.html'));
    await p.evaluate(() => document.fonts.ready);
    plan = await p.evaluate(([s, l]) => window.boot(s, l), [spec, lens]);
    if (plan.total > 60) throw new Error(`too long: ${plan.total.toFixed(1)} s`);
    const box = p.locator('#f');
    for (let i = 0; i < Math.ceil(plan.total * 30); i++) {
      await p.evaluate((t) => window.render(t), i / 30);
      await box.screenshot({ path: path.join(frames, `f${String(n++).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 90 });
    }
    if (errors.length) throw new Error(`page error: ${errors[0]}`);
  } finally { await b.close(); }

  // a soft tick for each outlet dot that lands
  const tick = path.join(work, 'tick.wav');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=1800:duration=0.05', '-af', 'afade=t=out:st=0:d=0.05', tick]);
  const { scenes, total, ticks } = plan;
  const ins = ['-framerate', '30', '-i', path.join(frames, 'f%05d.jpg')], fx = [], labels = [];
  let k = 1;
  const add = (file, at, vol, lab) => { ins.push('-i', file); fx.push(`[${k}:a]aresample=48000,aformat=channel_layouts=mono,volume=${vol}dB,adelay=${Math.max(0, Math.round(at * 1000))}:all=1[${lab}]`); labels.push(`[${lab}]`); k++; };
  scenes.forEach((s, i) => add(path.join(vo, `l${i}.wav`), s.vo, 1, `v${i}`));
  if (sfx && fs.existsSync(path.join(sfx, 'hit.wav'))) add(path.join(sfx, 'hit.wav'), 0, -6, 'h');
  if (sfx && fs.existsSync(path.join(sfx, 'whoosh.wav'))) scenes.slice(1).forEach((s, i) => add(path.join(sfx, 'whoosh.wav'), s.start - 0.3, -9, `w${i}`));
  ticks.slice(0, 40).forEach((t, i) => add(tick, t, -16, `t${i}`));
  if (music && fs.existsSync(music)) {
    ins.push('-stream_loop', '-1', '-i', music);
    fx.push(`[${k}:a]aresample=48000,aformat=channel_layouts=mono,atrim=0:${total.toFixed(2)},volume=-19dB,afade=t=in:d=0.4,afade=t=out:st=${(total - 2).toFixed(2)}:d=2[m]`); labels.push('[m]');
  }
  fx.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=longest,atrim=0:${total.toFixed(2)},alimiter=limit=0.89,loudnorm=I=-14:TP=-1.5:LRA=11[a]`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...ins, '-filter_complex', fx.join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`wrote ${out}: ${total.toFixed(1)} s, ${n} frames`);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { checkSpec, ID };
