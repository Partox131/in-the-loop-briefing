// Makes one story video (src/story-video.js) as a 1080x1920 MP4: the played
// timeline map (timelines/<slug>/play/) with our own panels, word-by-word
// captions, a voice (Kokoro, tools/tts-kokoro.py), our whoosh and hit, and an
// optional music bed. Runs in the public repo's Story video workflow
// (deploy/story-video.yml), from tools/, on the checked-out site.
//
//   TTS=kokoro VOICE=af_heart node tools/story-video.cjs spec.json <site dir> out.mp4 <sfx dir> [music.wav]
//
// Frames are drawn one at a time (deterministic, ~2 minutes for 30 seconds).
// The player gets a small recording hook (patchPlayer). Every word on screen is
// the spec's, which src/story-video.js builds from fixed templates (no AI).

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

/** The played map with a hook for frame-by-frame recording (throws if the player changed shape). */
function patchPlayer(h) {
  const rep = (a, b) => { if (!h.includes(a)) throw new Error(`timeline player changed: missing ${JSON.stringify(a.trim())}`); h = h.replace(a, b); };
  rep('  show(start, true);\n', '  show(start, true);\n  window.__rec = { LIST, show, frame, setT: (v) => { t = v; }, get idx() { return idx; } };\n');
  rep('  requestAnimationFrame((n) => { last = n; requestAnimationFrame(loop); });', '  window.__ready = true;');
  return h;
}

/** Seconds per segment: the voice plus a little air; the end card stays 2.3 s after its line. */
function planOf(spec, lens) {
  let at = 0;
  const segs = spec.segs.map((s, i) => {
    const len = s.end ? lens[i] + 2.3 : Math.max(lens[i] + 0.4, s.min || 2.6);
    const o = { ...s, i, start: at, len, vo: at + (i === 0 ? 0.1 : 0.25), voLen: lens[i], show: s.show || s.say };
    at += len; return o;
  });
  let run = null;
  for (const s of segs) {
    if (s.scene && s.scene !== 'same') run = { scene: s.scene, start: s.start, len: 0, id: s.i };
    if (run) { s.run = run; run.len += s.len; }
  }
  return { nomap: !!spec.nomap || !segs.some((s) => s.run), segs: segs.map(({ run: r, ...s }) => ({ ...s, run: r && { scene: r.scene, start: r.start, len: r.len, id: r.id } })), total: at, week: null, series: spec.series };
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
/** Serves the site folder, with the hooked player at timelines/<slug>/rec/. */
function serve(root, slug) {
  const rec = patchPlayer(fs.readFileSync(path.join(root, 'timelines', slug, 'play', 'index.html'), 'utf8'));
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === `/timelines/${slug}/rec/`) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(rec); }
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(root, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(path.resolve(root)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

const seconds = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim());

// Safe area (page px; the video is 2.5x): Reels, TikTok and Shorts cover the top ~12% with
// their bar, the right edge with buttons, the bottom ~13.5% with the name and caption (6 Dec 2026: text sat too high, so 136 not 176; 8 Dec: still room above the name on Reels, so 104), and tall
// phones crop ~9% off each side in the feed. Everything we show stays inside it.
const SAFE = { top: 104, left: 44, right: 64, bottom: 104 };
const CSS = `
  [hidden] { display: none !important; }
  .top, .daybox, .legend, .tap, .ctl, .strip, .cta, #c-eye, #c-title, #c-text, #c-nums, #c-chips, #c-src { display: none !important; }
  .cap { left: ${SAFE.left}px !important; right: ${SAFE.right}px !important; width: auto !important; bottom: ${SAFE.bottom}px !important; height: 118px; background: none !important; border: 0 !important; box-shadow: none !important; backdrop-filter: none !important; padding: 0 !important; }
  #k-top { position: absolute; left: ${SAFE.left}px; right: ${SAFE.right}px; top: ${SAFE.top - 10}px; z-index: 5; }
  #k-bar { position: relative; height: 4px; border-radius: 4px; background: color-mix(in srgb, var(--ink) 18%, transparent); }
  #k-fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 4px; background: var(--loop); }
  #k-day { position: absolute; left: ${SAFE.left}px; right: ${SAFE.right}px; top: ${SAFE.top + 26}px; z-index: 5; }
  #k-day .n { font: 800 46px/1 var(--wordmark); letter-spacing: -.03em; font-variant-numeric: tabular-nums; color: var(--ink); white-space: nowrap; }
  #k-day em { font-style: normal; color: var(--loop); }
  #k-day .w { font: 700 15px/1.2 var(--body); color: var(--muted); margin-top: 4px; }
  #k-chip { margin-top: 9px; transform-origin: 0 50%; }
  .chip { display: inline-block; font: 800 13px/1 var(--body); letter-spacing: .08em; text-transform: uppercase; padding: 7px 10px; border-radius: 6px; }
  .chip.claimed { color: #F0C27A; border: 2px dashed #F0C27A; }
  .chip.reported { color: #F0C27A; background: color-mix(in srgb, #F0C27A 18%, transparent); border: 2px solid transparent; }
  .chip.confirmed { color: #7FD6C2; background: color-mix(in srgb, #7FD6C2 18%, transparent); border: 2px solid transparent; }
  #k-brand { position: absolute; left: ${SAFE.left}px; top: ${SAFE.top}px; display: flex; align-items: center; gap: 7px; font: 800 15px/1 var(--wordmark); color: var(--ink); z-index: 5; white-space: nowrap; }
  #k-brand b { width: 9px; height: 9px; border-radius: 50%; background: #E5484D; box-shadow: 0 0 0 4px color-mix(in srgb, #E5484D 30%, transparent); }
  #k-sub { position: absolute; right: ${SAFE.right}px; top: ${SAFE.top + 2}px; font: 700 11px/1 var(--body); color: var(--loop); z-index: 5; text-transform: uppercase; letter-spacing: .08em; }
  #k-cap { position: absolute; left: 0; right: 0; bottom: 0; top: 0; display: flex; align-items: center; justify-content: center; text-align: center; }
  #k-cap p { margin: 0; font: 800 29px/1.18 var(--body); letter-spacing: -.01em; color: var(--ink); text-wrap: balance; paint-order: stroke; -webkit-text-stroke: 7px var(--sea); }
  #k-cap span.on { color: var(--loop); }
  #k-panel { position: absolute; left: ${SAFE.left}px; right: ${SAFE.right}px; top: ${SAFE.top + 148}px; z-index: 5; display: flex; flex-direction: column; gap: 10px; }
  .card, .reply, .quote { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 12px 14px; box-shadow: var(--shadow); display: flex; flex-direction: column; gap: 3px; max-width: 330px; }
  .card b, .reply b, .quote b { font: 800 12px var(--body); letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
  .card span, .reply span { font: 750 17px var(--body); color: var(--ink); }
  .card i, .reply i, .quote i { font: 600 15px/1.35 var(--body); color: var(--ink); font-style: normal; }
  .card.ok { border-color: #7FD6C2; } .card.ok b { color: #7FD6C2; }
  .reply { border-left: 4px solid var(--muted); } .reply span { font-size: 13px; color: var(--muted); }
  .quote { max-width: 300px; } .quote.a { align-self: flex-end; border-color: var(--side-a); } .quote.a b { color: var(--side-a); } .quote.b { border-color: var(--side-b); } .quote i { font-size: 16px; }
  .tally { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; background: var(--card); border-radius: 14px; padding: 12px 14px; border: 1px solid var(--line); max-width: 340px; }
  .tally .sq { width: 18px; height: 18px; border-radius: 3px; } .sq.d { border: 2px dashed #F0C27A; } .sq.o { border: 2px solid var(--muted); opacity: .5; } .sq.f { background: #7FD6C2; }
  .tally em { flex-basis: 100%; font: 600 14px/1.3 var(--body); color: var(--ink); font-style: normal; margin-top: 4px; }
  .first { display: flex; gap: 12px; align-items: center; background: var(--card); border: 2px solid var(--loop); border-radius: 16px; padding: 12px 14px; max-width: 360px; }
  .first .n { font: 800 34px var(--wordmark); color: var(--loop); } .first b { display: block; font: 800 19px var(--body); color: var(--ink); } .first i { font: 600 14px/1.3 var(--body); font-style: normal; color: var(--ink); }
  .list { display: flex; flex-direction: column; gap: 6px; }
  .row { display: flex; gap: 10px; align-items: center; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 8px 12px; font: 750 16px var(--body); color: var(--ink); max-width: 280px; }
  .row span { font: 800 14px var(--body); color: var(--muted); min-width: 22px; }
  .big { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 12px 16px; align-self: flex-start; }
  .big strong { font: 800 54px/1 var(--wordmark); color: var(--loop); } .big span { display: block; font: 650 15px var(--body); color: var(--muted); margin-top: 4px; }
  .chain { display: flex; flex-direction: column; gap: 0; align-items: flex-start; }
  .node { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 8px 12px; font: 750 16px var(--body); color: var(--muted); position: relative; margin-bottom: 16px; }
  .node + .node::before { content: '↓'; position: absolute; left: 14px; top: -19px; font: 800 14px var(--body); color: var(--muted); }
  .node.on { color: var(--ink); border-color: var(--loop); background: color-mix(in srgb, var(--loop) 22%, var(--card)); }
  .vs { display: flex; align-items: center; gap: 10px; }
  .vs .s { flex: 1; text-align: center; font: 800 20px var(--wordmark); padding: 14px 8px; border-radius: 14px; background: var(--card); border: 2px solid; }
  .vs .s.a { border-color: var(--side-a); color: var(--side-a); } .vs .s.b { border-color: var(--side-b); color: var(--side-b); }
  .vs .x { font: 800 16px var(--body); color: var(--muted); }
  #k-week { position: absolute; left: ${SAFE.left}px; right: ${SAFE.right}px; top: ${SAFE.top + 140}px; display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px; z-index: 5; }
  #k-week div { border-radius: 10px; padding: 7px 0; text-align: center; font: 750 12px var(--body); color: var(--muted); background: var(--card); border: 1px solid var(--line); }
  #k-week div.done { color: var(--ink); background: color-mix(in srgb, var(--loop) 25%, var(--card)); }
  #k-week div.now { color: var(--on-loop); background: var(--loop); border-color: var(--loop); }
  #k-end { position: absolute; inset: 0; z-index: 9; display: flex; flex-direction: column; justify-content: center; padding: ${SAFE.top}px ${SAFE.right}px ${SAFE.bottom}px ${SAFE.left}px; background: color-mix(in srgb, var(--bg) 90%, transparent); backdrop-filter: blur(6px); }
  #k-end .q { font: 800 40px/1.05 var(--wordmark); letter-spacing: -.03em; color: var(--ink); }
  #k-end .q em { font-style: normal; color: var(--loop); } #k-end .arrow { color: var(--muted); }
  #k-end .f { margin-top: 24px; font: 650 19px/1.4 var(--body); color: var(--ink); }
  #k-end .u { margin-top: 18px; display: inline-flex; align-self: flex-start; background: var(--loop); color: var(--on-loop); border-radius: 999px; padding: 12px 18px; font: 750 17px var(--body); }
  #k-end .w { margin-top: 34px; display: flex; align-items: center; gap: 8px; font: 800 22px var(--wordmark); color: var(--ink); }
  #k-end .w b { width: 11px; height: 11px; border-radius: 50%; background: #E5484D; }
  .chip.disputed { color: #F29BC0; background: color-mix(in srgb, #F29BC0 18%, transparent); border: 2px solid transparent; }
  .card, .reply, .quote, .tally, .first, .row { max-width: 100% !important; box-sizing: border-box; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; max-width: 100%; }
  .tag { background: var(--card); border: 1px solid var(--line); border-radius: 999px; padding: 6px 11px; font: 750 14px var(--body); color: var(--ink); }
  #k-ai { position: absolute; right: ${SAFE.right}px; top: ${SAFE.top + 18}px; z-index: 5; font: 700 10px/1 var(--body); letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  #k-glow { position: absolute; inset: 0; z-index: 1; pointer-events: none; background: radial-gradient(60% 34% at 50% 50%, color-mix(in srgb, var(--loop) 16%, transparent), transparent 70%); }
  /* the news look (10 Dec 2026, as the morning video: src/news-video.js) */
  .cap { z-index: 6 !important; }
  #k-cap p { -webkit-text-stroke: 0 !important; color: #fff !important; text-shadow: 0 2px 10px rgba(0,0,0,.85), 0 0 2px #000; }
  #k-cap span.off { visibility: hidden; } #k-cap span.k { color: #FF6B78 !important; } #k-cap span.on { color: #fff; } #k-cap span.on.k { color: #FF6B78 !important; }
  .card, .reply { padding: 0 !important; gap: 0 !important; overflow: hidden; border-radius: 10px !important; border: 0 !important; background: #fff !important; box-shadow: 0 10px 30px rgba(0,0,0,.45) !important; }
  .card b, .reply b { background: #101320; color: #9aa0b5 !important; padding: 8px 12px 2px; font-size: 10.5px !important; }
  .card.ok b { color: #7FE0C6 !important; }
  .card > span { background: #101320; color: #fff !important; padding: 0 12px 8px; font: 800 13px var(--body) !important; letter-spacing: .06em; text-transform: uppercase; }
  .card i, .reply i { color: #141729 !important; font: 700 16px/1.3 Georgia, "DejaVu Serif", serif !important; padding: 10px 12px 10px; }
  .reply > span { color: #5F6476 !important; padding: 0 12px 9px; }
  .card i .mk, .reply i .mk { color: #141729 !important; font: inherit !important; background-image: linear-gradient(#FFC2C8, #FFC2C8); background-repeat: no-repeat; background-size: 0% 100%; box-decoration-break: clone; -webkit-box-decoration-break: clone; padding: 0 2px; }
  #k-day .n, #k-day .w, #k-brand, #k-ai, #k-sub { text-shadow: 0 2px 10px rgba(0,0,0,.7); }
  #k-mock { position: absolute; left: 0; right: 0; bottom: 14px; text-align: center; font: 700 11px var(--body); color: var(--muted); opacity: .7; z-index: 10; letter-spacing: .04em; }
`;
const HTML = `
  <div id="k-top"><div id="k-bar"><div id="k-fill"></div></div></div>
  <div id="k-day"><div class="n" id="k-n"></div><div class="w" id="k-w"></div><div id="k-chip"></div></div>
  <div id="k-brand"><b></b>In the Loop</div><div id="k-sub"></div><div id="k-ai">AI voice · real reports</div>
  <div id="k-week" hidden></div>
  <div id="k-panel"></div>
  <div id="k-end" hidden><div class="q" id="k-q"></div><div class="f" id="k-f"></div><div class="u" id="k-u"></div><div class="w"><b></b>In the Loop</div></div>`;

function setup(css, html, plan) {
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  document.getElementById('stage').insertAdjacentHTML('beforeend', html);
  const capBox = document.createElement('div'); capBox.id = 'k-cap'; capBox.innerHTML = '<p></p>'; document.getElementById('cap').appendChild(capBox);
  const $ = (id) => document.getElementById(id);
  $('k-sub').textContent = plan.series;
  if (plan.nomap) { $('map').style.opacity = 0; $('stage').style.background = 'radial-gradient(120% 80% at 50% 30%, color-mix(in srgb, var(--loop) 22%, var(--sea)), var(--sea))'; $('stage').insertAdjacentHTML('afterbegin', '<div id="k-glow"></div>'); }
  if (plan.week) { $('k-week').hidden = false; $('k-week').innerHTML = plan.week.map((d) => `<div>${d}</div>`).join(''); }
  const R = window.__rec, LIST = R.LIST, SLOT = structuredClone ? null : null;
  // The news look (10 Dec 2026): satellite-style land and sea, the story's countries in their flags.
  if (!plan.nomap && plan.look) {
    const root = document.documentElement.style;
    root.setProperty('--sea', '#06183a'); root.setProperty('--land', '#57623d'); root.setProperty('--focus-land', '#66714a'); root.setProperty('--border', 'rgba(255,255,255,.35)');
    $('stage').style.background = 'radial-gradient(90% 70% at 50% 40%, #0d2f5e, #041026)';
    const svg = $('map'), NS = 'http://www.w3.org/2000/svg', W = plan.look.width || 1000, f = (15 / W).toFixed(5);
    const mk = (t, a, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
    const defs = svg.querySelector('defs');
    defs.insertAdjacentHTML('beforeend', `<filter id="k-sat" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${f}" numOctaves="5" seed="7"/><feColorMatrix values="0 0 0 0 .55  0 0 0 0 .6  0 0 0 0 .38  0 0 0 1.4 -.45"/><feComposite in2="SourceGraphic" operator="in" result="n"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="n"/></feMerge></filter>`);
    $('land').setAttribute('filter', 'url(#k-sat)');
    // shade the top and bottom so the text reads over flags and land
    $('stage').insertAdjacentHTML('beforeend', '<div id="k-shade" style="position:absolute;inset:0;z-index:2;pointer-events:none;background:linear-gradient(180deg,rgba(0,0,0,.8) 0%,rgba(0,0,0,.55) 30%,rgba(0,0,0,0) 46%,rgba(0,0,0,0) 66%,rgba(0,0,0,.6) 100%)"></div>');
    const g = mk('g', { id: 'k-flags' }); $('land').after(g);
    const paths = [...$('land').querySelectorAll('path.country')];
    plan.look.flags.forEach((fl, i) => {
      const p = paths.find((x) => x.getAttribute('d') === fl.d) || paths.find((x) => fl.d.startsWith(x.getAttribute('d').slice(0, 120)));
      if (!p) return;
      const bb = p.getBBox(), huge = bb.width > W * 0.6;
      mk('clipPath', { id: `k-cf${i}` }, defs).appendChild(p.cloneNode()).removeAttribute('class');
      const gg = mk('g', { 'clip-path': `url(#k-cf${i})`, opacity: huge ? 0.45 : 0.75 }, g);
      mk('image', { href: `/flags/${fl.code}.svg`, x: bb.x, y: bb.y, width: bb.width, height: bb.height, preserveAspectRatio: 'xMidYMid slice' }, gg);
      mk('path', { d: p.getAttribute('d'), fill: 'none', stroke: '#fff', 'stroke-width': W / 500 }, g);
    });
  }
  const ease = (t) => (t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2), clamp = (x) => Math.max(0, Math.min(1, x));
  const endOf = (sc) => Math.min(sc.dur, Math.max(2, ...sc.acts.map((a) => (a.t || 0) + (a.d || 0) + 0.9)));
  for (const s of plan.segs) {
    const words = s.show.split(' '); const chunks = []; let cur = [];
    for (const w of words) { cur.push(w); if (cur.length >= 5 || /[.,?!:]$/.test(w) && cur.length >= 2) { chunks.push(cur); cur = []; } }
    if (cur.length) { if (cur.length === 1 && chunks.length) chunks.at(-1).push(...cur); else chunks.push(cur); }
    let n = 0; const tot = words.reduce((a, w) => a + w.length + 1, 0);
    const keyTok = new Set((s.keys || []).flatMap((k) => k.toLowerCase().split(/\s+/)));
    const bare = (w) => w.toLowerCase().replace(/^[^\w$]+|[^\w%]+$/g, '').replace(/['’]s$/, '');
    s.words = []; chunks.forEach((c, ci) => c.forEach((w) => { s.words.push({ w, ci, at: n / tot, k: keyTok.has(bare(w)) }); n += w.length + 1; }));
    if (s.times && s.times.length === s.words.length) s.words.forEach((w, j) => { w.t = s.times[j].start; });
  }
  let curSeg = -1, curRun = -1, lastIdx = null;
  window.__renderAt = (vt) => {
    let k = plan.segs.findIndex((s) => vt >= s.start && vt < s.start + s.len); if (k < 0) k = plan.segs.length - 1;
    const s = plan.segs[k], local = vt - s.start;
    if (s.i !== curSeg) {
      curSeg = s.i;
      $('k-panel').innerHTML = s.panel || ''; $('k-n').innerHTML = s.big || $('k-n').innerHTML; $('k-w').textContent = s.small || '';
      for (const q of $('k-panel').querySelectorAll('.card i, .reply i')) {
        const t = q.textContent, m = (s.marks || []).find((x) => t.toLowerCase().includes(x.toLowerCase()));
        if (m) { const a = t.toLowerCase().indexOf(m.toLowerCase()); q.replaceChildren(t.slice(0, a), Object.assign(document.createElement('span'), { className: 'mk', textContent: t.slice(a, a + m.length) }), t.slice(a + m.length)); }
      }
      $('k-chip').innerHTML = s.chip || '';
      if (s.end) { $('k-end').hidden = false; $('k-q').innerHTML = s.end.q; $('k-f').textContent = s.end.f; $('k-u').textContent = s.end.u; } else $('k-end').hidden = true;
      if (plan.week) [...$('k-week').children].forEach((c, j) => { c.className = j < s.wk ? 'done' : j === s.wk ? 'now' : ''; });
    }
    // scene
    const run = s.run;
    if (run) {
      const sc0 = run.scene; let idx;
      if (sc0.o != null) idx = LIST.findIndex((x) => x.o === sc0.o);
      else { idx = 0; }
      if (run.id !== curRun) {
        if (sc0.o == null) { if (!window.__base) window.__base = {}; const base = sc0.base != null ? (window.__base[sc0.base] ||= LIST.find((x) => x.o === sc0.base).acts) : []; Object.assign(LIST[0], { cam: sc0.cam, camPhone: sc0.cam, acts: [...base, ...(sc0.acts || [])], dur: sc0.dur || 8, nums: null, chips: null }); }
        R.show(idx, curRun === -1); curRun = run.id; lastIdx = idx;
      }
      const sc = LIST[idx], rl = vt - run.start;
      let t = sc0.o == null ? (sc0.base != null ? Math.min(sc0.dur || 8, rl * ((sc0.dur || 8) / Math.max(1.5, run.len - 0.3))) : rl) : sc0.mode === 'end' ? sc.dur : sc0.mode === 'start' ? 0.8 + rl * 0.3 : rl * (endOf(sc) / Math.max(1.5, run.len - 0.3));
      R.setT(Math.min(sc.dur, t)); R.frame(0, true);
    }
    // Keep it moving (fix 6): a slow push-in on the map over the whole video, so no frame is still.
    $('map').style.transformOrigin = '50% 46%';
    $('map').style.transform = `scale(${(1 + 0.12 * (vt / plan.total)).toFixed(4)})`;
    // counts and pops
    for (const e of document.querySelectorAll('[data-count]')) {
      const [a, b] = e.dataset.count.split(',').map(Number), dur = Number(e.dataset.dur || 2), dec = Number(e.dataset.dec || 0);
      const v = a + (b - a) * ease(clamp(local / dur)); e.textContent = (e.dataset.pre || '') + (dec || (b % 1 && local >= dur) ? v.toFixed(dec || 2) : Math.round(v));
    }
    for (const e of document.querySelectorAll('.pop')) { const p = clamp((local - Number(e.dataset.d || 0)) / 0.3); e.style.opacity = p; e.style.transform = `translateY(${(1 - ease(p)) * 14}px)`; }
    const flip = s.chipFlip ? ease(clamp(local / 0.45)) : 1; $('k-chip').style.transform = `scale(${0.6 + 0.4 * flip + (s.chipFlip ? Math.sin(Math.PI * clamp(local / 0.45)) * 0.25 : 0)})`; $('k-chip').style.opacity = s.chipFlip ? flip : 1;
    $('k-fill').style.width = (vt / plan.total * 100) + '%';
    for (const e of document.querySelectorAll('#k-panel .mk')) e.style.backgroundSize = `${(100 * clamp((local - 0.8) / 1.0)).toFixed(1)}% 100%`;
    if (plan.nomap) { const g = $('k-glow'); g.style.opacity = (0.6 + 0.4 * Math.sin(vt * 2.2)).toFixed(3); g.style.transform = `scale(${(1 + 0.08 * Math.sin(vt * 1.1)).toFixed(4)})`; }
    const p = capBox.firstChild, vl = vt - s.vo;
    if (s.end || vl < -0.05) p.innerHTML = '';
    else { const f = clamp(vl / s.voLen); let on = 0; s.words.forEach((w, j) => { if (w.t != null ? vl >= w.t - 0.06 : f >= w.at) on = j; }); const ci = s.words[on].ci; p.innerHTML = s.words.filter((w) => w.ci === ci).map((w) => `<span class="${[s.words.indexOf(w) > on ? 'off' : '', w === s.words[on] ? 'on' : '', w.k ? 'k' : ''].filter(Boolean).join(' ')}">${w.w.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</span>`).join(' '); }
  };
}


async function main() {
  const [specFile, site, out, sfx, music] = process.argv.slice(2);
  const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
  const work = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'story-video-'));
  let check = null;
  // the voice: one file per segment
  const vo = path.join(work, 'vo');
  fs.mkdirSync(vo, { recursive: true });
  const tts = process.env.TTS_SCRIPT || path.join(__dirname, 'tts-kokoro.py');
  execFileSync(process.env.PYTHON || 'python3', [tts, process.env.VOICE || 'af_heart', vo, process.env.SPEED || '1.08'], { input: JSON.stringify(spec.segs.map((s) => s.say)), stdio: ['pipe', 'ignore', 'inherit'] });
  const lens = spec.segs.map((_, i) => seconds(path.join(vo, `l${i}.wav`)));
  const plan = planOf(spec, lens);
  // the news look: red key words, the quote's highlight, the story's flags (src/news-video.js)
  const look = await import(path.join(__dirname, '..', 'src', 'news-video.js'));
  const unq = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  for (const s of plan.segs) {
    s.keys = look.keyPhrases(s.show || '');
    // when each caption word is said (Kokoro's word times); else the captions keep their estimate
    const wf = path.join(vo, `l${s.i}.words.json`);
    if (s.show && fs.existsSync(wf)) try { s.times = look.alignWords(s.show.split(' '), JSON.parse(fs.readFileSync(wf, 'utf8'))); } catch { s.times = null; }
    const quote = (String(s.panel || '').match(/<i>([\s\S]*?)<\/i>/) || [])[1];
    s.marks = quote ? look.highlightOf(unq(quote).replace(/^[“"]|[”"]$/g, '')) : [];
  }
  if (!plan.nomap) {
    const play = fs.readFileSync(path.join(path.resolve(site), 'timelines', spec.slug, 'play', 'index.html'), 'utf8');
    const mapFile = path.join(path.resolve(site), 'timeline-maps', `${(play.match(/data-map(?:-url)?="(?:\/timeline-maps\/)?([\w-]+)/) || [])[1] || 'me'}.json`);
    const M = fs.existsSync(mapFile) ? JSON.parse(fs.readFileSync(mapFile, 'utf8')) : null;
    const names = look.countriesIn([spec.headline, ...spec.segs.map((s) => s.say)].join(' '));
    plan.look = M && { width: M.width, flags: names.map((n) => ({ code: look.MAP_FLAG[n], d: M.countries.find((c) => c.name === n)?.d })).filter((x) => x.code && x.d).slice(0, 3) };
  }
  if (plan.total > 60) throw new Error(`too long: ${plan.total.toFixed(1)} s`);
  const server = await serve(path.resolve(site), spec.slug);
  const { chromium } = require('playwright');
  const b = await chromium.launch();
  const frames = path.join(work, 'frames');
  fs.mkdirSync(frames);
  let n = 0;
  try {
    const ctx = await b.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true, colorScheme: 'dark' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.error('page error:', e.message));
    await p.goto(`http://127.0.0.1:${server.address().port}/timelines/${spec.slug}/rec/#end`);
    await p.waitForFunction(() => window.__ready && window.__rec, null, { timeout: 30_000 });
    await p.evaluate(() => document.fonts.ready);
    await p.evaluate(`(${setup.toString()})(${JSON.stringify(CSS)}, ${JSON.stringify(HTML)}, ${JSON.stringify(plan)})`);
    await p.waitForTimeout(400);
    const FPS = 30;
    check = await require('./check-video.cjs').start(); // what a viewer would notice (src/video-check.js)
    for (let i = 0; i < Math.ceil(plan.total * FPS); i++) {
      await p.evaluate((v) => window.__renderAt(v), i / FPS);
      if (check.due(i / FPS)) await check.read(p, '#stage [id^="k-"], #k-cap', i / FPS); // our own words, not the map's labels
      await p.screenshot({ path: path.join(frames, `f${String(n++).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
    }
  } finally { await b.close(); server.close(); }
  // sound: the voice, a hit on the first frame, a whoosh into each segment, the music bed
  const ins = ['-framerate', '30', '-i', path.join(frames, 'f%05d.jpg')], fx = [], labels = [];
  let k = 1;
  const add = (file, at, vol, lab) => { ins.push('-i', file); fx.push(`[${k}:a]aresample=48000,aformat=channel_layouts=mono,volume=${vol}dB,adelay=${Math.max(0, Math.round(at * 1000))}:all=1[${lab}]`); labels.push(`[${lab}]`); k++; };
  plan.segs.forEach((s, i) => add(path.join(vo, `l${i}.wav`), s.vo, 1, `v${i}`));
  if (sfx && fs.existsSync(path.join(sfx, 'hit.wav'))) add(path.join(sfx, 'hit.wav'), 0, -5, 'h');
  if (sfx && fs.existsSync(path.join(sfx, 'whoosh.wav'))) plan.segs.slice(1).forEach((s, i) => add(path.join(sfx, 'whoosh.wav'), s.start - 0.3, -7, `w${i}`));
  if (music && fs.existsSync(music)) {
    ins.push('-i', music);
    fx.push(`[${k}:a]aresample=48000,aformat=channel_layouts=mono,atrim=0:${plan.total.toFixed(2)},volume=-17dB,afade=t=in:d=0.3,afade=t=out:st=${(plan.total - 1.8).toFixed(2)}:d=1.8[m]`); labels.push('[m]');
  }
  fx.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=longest,atrim=0:${plan.total.toFixed(2)},alimiter=limit=0.89,loudnorm=I=-14:TP=-1.5:LRA=11[a]`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...ins, '-filter_complex', fx.join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`wrote ${out}: ${plan.total.toFixed(1)} s, ${n} frames`);
  check?.finish(out, plan.total);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { patchPlayer, planOf, SAFE };
