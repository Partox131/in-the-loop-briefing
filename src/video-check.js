// Video checker (19 Dec 2026; the idea comes from givemotion's `check`, an MIT video
// engine the editor asked us to learn from, re-written here for our own video pages).
// While a video is drawn frame by frame (tools/news-video.cjs, tools/story-video.cjs),
// the page's visible text boxes are read every few frames (`readText`, run inside the
// page), and `checkFrames` lists what a viewer would notice:
//
//   offscreen  error    text past the frame edge
//   overlap    warning  two different texts on top of each other, both readable
//   unsafe     warning  text under the apps' bars and buttons (SAFE)
//   too-fast   warning  text gone before it can be read (1 s + 0.25 s a word, 3+ words;
//                       not inside data-check="quick", such as the opening title, meant as a flash)
//                       Text in a layer marked data-check="moving" (a hand-over in progress) is not read.
//   small      note     text under 9 page px (22 px in the 1080 px video)
//   still      note     nothing on screen moves for 3 s or more (`freezes`, from ffmpeg)
//
// The result is written beside the video as <name>.check.json. Studio reads it: a video
// with an error is held until the editor posts it by hand; warnings show on its row.
// Pure functions only (readText runs in the browser and must stay self-contained).

/** Page size of our video pages (the video is 2.5x). */
export const FRAME = { width: 432, height: 768 };

/** Safe area in page px: the apps' bars, buttons and the side crop (tools/story-video.cjs SAFE). */
export const SAFE = { top: 104, left: 44, right: 64, bottom: 104 };

/** Seconds between two checked frames. */
export const STEP = 0.1;

const LEVEL = { error: 0, warning: 1, note: 2 };

/**
 * Runs in the page (Playwright's evaluate): every visible piece of text under the elements
 * `rootSel` selects (the video frame at the page's top left), with its box in page px, how visible it is, its font size and a stable position key.
 * Text hidden by a clip-path reveal (inset from the right) counts only for what shows.
 * Self-contained: no outside names.
 */
export function readText(rootSel) {
  const roots = [...document.querySelectorAll(rootSel)];
  if (!roots.length) roots.push(document.body);
  const opacity = (e) => {
    let o = 1;
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || n.hidden) return 0;
      o *= Number(cs.opacity);
    }
    return o;
  };
  const out = [];
  const seen = new Set();
  for (const root of roots) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement;
      if (!e || seen.has(e) || !n.textContent.trim()) continue;
      seen.add(e);
      if (e.closest('[data-check~="moving"]')) continue; // a layer mid hand-over: text in motion, not read
      const o = opacity(e);
      if (o < 0.35) continue;
      const r = document.createRange();
      r.selectNodeContents(e);
      const b = r.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      let shown = 1;
      for (let p = e; p && p !== document.body; p = p.parentElement) {
        const m = /inset\(\S+ ([\d.]+)%/.exec(p.style?.clipPath || '');
        if (m) shown = Math.min(shown, 1 - Number(m[1]) / 100);
      }
      if (shown < 0.15) continue;
      const key = [];
      for (let p = e; p && p !== document.body && p.parentElement; p = p.parentElement) key.push([...p.parentElement.children].indexOf(p));
      const text = e.textContent.trim().replace(/▌$/, '');
      out.push({
        key: key.join('.'), text: text.slice(0, 80), words: text.split(/\s+/).length,
        x: b.left, y: b.top, w: b.width * shown, h: b.height,
        o: Math.round(o * 100) / 100, fs: parseFloat(getComputedStyle(e).fontSize) || 0,
        quick: Boolean(e.closest('[data-check~="quick"]')),
      });
    }
  }
  return out;
}

const quote = (s) => `"${s.length > 60 ? `${s.slice(0, 57)}…` : s}"`;

/**
 * Faults in a list of checked frames ([{ t, items: readText(...) }]), merged over time:
 * [{ level, code, from, to, msg, box? }], errors first.
 */
export function checkFrames(frames, { total = Infinity, frame = FRAME, safe = SAFE, step = STEP } = {}) {
  const issues = [];
  const add = (level, code, t, msg, key, box) => {
    const id = `${code}|${key}`;
    const last = issues.findLast((i) => i.id === id);
    if (last && t - last.to <= step * 1.6) { last.to = t; last.msg = msg; return; }
    issues.push({ id, level, code, from: t, to: t, msg, ...(box ? { box: roundBox(box) } : {}) });
  };
  const life = new Map();
  for (const { t, items } of frames) {
    for (const it of items) {
      const q = quote(it.text);
      if (it.x < -1 || it.y < -1 || it.x + it.w > frame.width + 1 || it.y + it.h > frame.height + 1) add('error', 'offscreen', t, `${q} runs past the edge of the video`, it.key, it);
      else if (it.y < safe.top - 1 || it.x < safe.left - 12 || it.x + it.w > frame.width - safe.right + 1 || it.y + it.h > frame.height - safe.bottom + 1) add('warning', 'unsafe', t, `${q} is under the apps' bars or buttons`, it.key, it);
      if (it.fs && it.fs < 9) add('note', 'small', t, `${q} is ${Math.round(it.fs * 2.5)} px tall in the video, small on a phone`, it.key, it);
      const l = life.get(it.key) || { first: t };
      l.last = t; l.text = it.text; l.words = it.words || it.text.split(/\s+/).length; l.quick = it.quick;
      life.set(it.key, l);
    }
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        if (a.key.endsWith(b.key) || b.key.endsWith(a.key)) continue; // one inside the other
        const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ix > 4 && iy > 4) add('warning', 'overlap', t, `${quote(a.text)} and ${quote(b.text)} are on top of each other`, `${a.key}/${b.key}`, { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), w: ix, h: iy });
      }
    }
  }
  for (const l of life.values()) {
    const need = 1 + 0.25 * l.words, had = l.last - l.first + step;
    if (!l.quick && l.words >= 3 && had < need - 0.05 && l.last < total - 0.5) add('warning', 'too-fast', l.first, `${quote(l.text)} shows for ${had.toFixed(1)} s and needs about ${need.toFixed(1)} s to read`, `life|${l.first}|${l.text}`);
  }
  for (const i of issues) delete i.id;
  return issues.sort((a, b) => LEVEL[a.level] - LEVEL[b.level] || a.from - b.from);
}

const roundBox = (b) => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) });

/**
 * Still stretches from ffmpeg's freezedetect output (stderr):
 * "freeze_start: 10.3" ... "freeze_end: 15.3" -> [{ level: 'note', code: 'still', ... }].
 */
export function freezes(log, total = Infinity) {
  const out = [];
  let start = null;
  for (const m of String(log || '').matchAll(/freeze_(start|end): ([\d.]+)/g)) {
    if (m[1] === 'start') start = Number(m[2]);
    else if (start != null) { out.push([start, Number(m[2])]); start = null; }
  }
  if (start != null && Number.isFinite(total)) out.push([start, total]);
  return out.filter(([a, b]) => b - a >= 3).map(([a, b]) => ({ level: 'note', code: 'still', from: round1(a), to: round1(b), msg: `nothing moves from ${a.toFixed(1)} s to ${b.toFixed(1)} s` }));
}

const round1 = (x) => Math.round(x * 10) / 10;

/** The file written beside the video: counts first, then every issue. */
export function checkReport(issues, { video = '', total = 0 } = {}) {
  const count = (l) => issues.filter((i) => i.level === l).length;
  return { video, seconds: round1(total), checkedAt: new Date().toISOString(), errors: count('error'), warnings: count('warning'), notes: count('note'), issues };
}

/** One line for a log or Studio: "0 errors, 2 warnings, 3 notes". */
export function checkLine(r) {
  const n = (k, w) => `${r?.[k] || 0} ${w}${(r?.[k] || 0) === 1 ? '' : 's'}`;
  return `${n('errors', 'error')}, ${n('warnings', 'warning')}, ${n('notes', 'note')}`;
}

/** What Studio keeps of a report: counts, one line and the top faults (no notes). */
export function checkSummary(r) {
  if (!r || typeof r !== 'object' || !Array.isArray(r.issues)) return null;
  const top = r.issues.filter((i) => i && i.level !== 'note').slice(0, 5).map((i) => ({ level: String(i.level), code: String(i.code), from: Number(i.from) || 0, msg: String(i.msg || '').slice(0, 200) }));
  return { errors: Number(r.errors) || 0, warnings: Number(r.warnings) || 0, notes: Number(r.notes) || 0, line: checkLine(r), top };
}

/** The note on a held video's row: why it waits, or what to look at. */
export function checkNote(c) {
  if (!c) return null;
  if (c.errors) return `video check: ${checkLine(c)}; it waits for you (Post now) instead of posting on its own`;
  if (c.warnings) return `video check: ${checkLine(c)}`;
  return null;
}
