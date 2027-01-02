// The replay at the top of a big event's page (1 Jan 2027): a map of where it
// happened, a time bar and a play button that runs the event from its first
// report to now. What is on the map comes from src/event-map.js, by rule; the
// moments are the event's own developments, plus the first word from each place.
//
// Loaded only when such a page opens. `momentsOf` is pure and tested in Node;
// `makeReplay` draws and keeps its own element, so a live update that redraws
// the page never restarts it.

import { project, viewSize } from './geo.js?v=930f6e361c';

const MIN = 60_000, HOUR = 60 * MIN;
export const REPLAY = { max: 28, joinMinutes: 12, stepMs: 2600, flyMs: 900, columns: 72 };

const list = (names) => (names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || '');
const has = (text, name) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/^the /, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(text || '');

/**
 * What the replay stops at, oldest first: [{ at, headline, line?, places: [keys], air: [names] }].
 * A place first reported within `joinMinutes` of a development that names it
 * comes with that one; the rest get a stop of their own, in our words.
 */
export function momentsOf(event, rules = REPLAY) {
  const { places, air } = event.map;
  const keyOf = (p) => `${p.kind}:${p.id}`;
  const t = (x) => Date.parse(x.at);
  const first = Math.min(...places.filter((p) => !p.late).map(t), Date.parse(event.since));
  const lines = [...event.lines].filter((l) => t(l) >= first - rules.joinMinutes * MIN).sort((a, b) => t(a) - t(b));
  const out = lines.map((l) => ({ at: l.at, headline: l.headline, line: l, places: [], air: [] }));
  const lone = [];
  for (const p of places) {
    if (p.late) continue; // nobody knows when: on the map at the end only
    const near = out.filter((m) => has(m.headline, p.name) && Math.abs(t(m) - t(p)) <= rules.joinMinutes * MIN).sort((a, b) => Math.abs(t(a) - t(p)) - Math.abs(t(b) - t(p)))[0];
    if (near) near.places.push(keyOf(p));
    else lone.push(p);
  }
  // Places first heard of together are one stop.
  const own = [];
  for (const p of lone) {
    const same = own.find((m) => m.kind === p.kind && t(p) - t(m) <= rules.joinMinutes * MIN);
    if (same) same.of.push(p);
    else own.push({ kind: p.kind, at: p.at, of: [p] });
  }
  for (const m of own) {
    const names = list([...m.of].sort((a, b) => b.sure - a.sure).map((p) => p.name));
    out.push({ at: m.at, headline: m.kind === 'fire' ? `First reports of missiles or drones at ${names}` : `First reports of strikes or blasts in ${names}`, places: m.of.map(keyOf), air: [] });
  }
  for (const a of air) {
    const near = out.find((m) => m.line && has(m.headline, a.name) && /airspace|air space/i.test(m.headline));
    if (near) near.air.push(a.name);
    else out.push({ at: a.at, headline: `${a.name} closes its airspace`, places: [], air: [a.name] });
  }
  out.sort((a, b) => t(a) - t(b));
  if (out.length <= rules.max) return out;
  // A long event: every stop with a place stays, then the best covered developments.
  const rank = (m) => (m.places.length || m.air.length ? 1000 : 0) + (m === out.find((x) => x.line) ? 2000 : 0) + (m.line?.independent || 0);
  const keep = new Set([...out].sort((a, b) => rank(b) - rank(a)).slice(0, rules.max));
  return out.filter((m) => keep.has(m));
}

/** What fill a marker gets, in words. */
export const sureText = (p) => (p.kind === 'fire'
  ? (p.sure === 3 ? 'Missiles or drones, two or more independent sources' : 'Missiles or drones, one source')
  : p.sure === 3 ? 'Strikes, two or more independent sources' : p.sure === 2 ? 'Strikes or blasts, two or more outlets' : 'Strikes or blasts, one outlet or unverified');

/** Reports per column: the 10-minute counts joined until they fit. */
export function columnsOf(bars, max = REPLAY.columns) {
  const by = Math.ceil(bars.length / max);
  const out = [];
  for (let i = 0; i < bars.length; i += by) out.push(bars.slice(i, i + by).reduce((a, b) => a + b, 0));
  return { by, columns: out };
}

const CSS = `
.evr { margin: 8px 0 4px; display: grid; gap: 8px; min-width: 0; }
.evr-map { position: relative; height: clamp(260px, 44vh, 430px); border-radius: 14px; overflow: hidden; background: var(--sea-deep); }
.evr-map svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.evr-soft { mix-blend-mode: multiply; opacity: .55; }
.evr-land { fill: var(--land); } .evr-home { fill: color-mix(in srgb, var(--breaking) 12%, var(--land)); } .evr-foe { fill: var(--focus-land); }
.evr-line { fill: none; stroke: color-mix(in srgb, var(--muted) 45%, var(--border)); stroke-width: 1px; vector-effect: non-scaling-stroke; }
.evr-map text { paint-order: stroke; stroke: var(--raise); stroke-linejoin: round; font-family: var(--body); }
.evr-map [data-p] { cursor: pointer; }
.evr-pulse { transform-box: fill-box; transform-origin: center; animation: evrp 1.8s ease-out infinite; } @keyframes evrp { from { transform: scale(.5); opacity: .9; } to { transform: scale(2); opacity: 0; } }
.evr-arc { stroke-dasharray: 1; animation: evra 1.1s ease-out; } @keyframes evra { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
.evr-now { display: grid; grid-template-columns: 128px minmax(0, 1fr); gap: 2px 16px; align-items: baseline; min-height: 84px; }
.evr-t b { display: block; font-size: 22px; font-weight: 650; line-height: 1.15; letter-spacing: -.01em; font-variant-numeric: tabular-nums; } .evr-t small { display: block; margin-top: 2px; font-size: 13px; color: var(--muted); }
.evr-h { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.3; text-wrap: pretty; }
.evr-m { margin: 3px 0 0; font-size: 14px; color: var(--muted); } .evr-m a { color: inherit; text-underline-offset: 3px; }
.evr-ai { margin: 6px 0 0; font-size: 14px; } .evr-ai .hrai { margin: 0 6px 0 0; }
.evr-play { display: grid; grid-template-columns: 48px minmax(0, 1fr); gap: 12px; align-items: center; }
.evr-btn { width: 48px; height: 48px; border-radius: 50%; border: 0; background: var(--loop); color: var(--on-loop); display: grid; place-items: center; cursor: pointer; touch-action: manipulation; } .evr-btn svg { width: 20px; height: 20px; }
.evr-hist { display: flex; align-items: flex-end; gap: 1px; height: 34px; } .evr-hist i { flex: 1; min-width: 0; background: var(--bars); border-radius: 2px 2px 0 0; } .evr-hist i.on { background: var(--loop); }
.evr input { display: block; width: 100%; height: 28px; margin: 0; accent-color: var(--loop); touch-action: pan-y; cursor: pointer; }
.evr-ax { position: relative; height: 18px; font-size: 12px; color: var(--muted); } .evr-ax span { position: absolute; transform: translateX(-50%); white-space: nowrap; } .evr-ax span:first-child { transform: none; }
.evr-key { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 2px 0 0; padding: 0; list-style: none; font-size: 13px; color: var(--muted); } .evr-key li { display: inline-flex; align-items: center; gap: 6px; } .evr-key svg, .evr-pl svg { flex: none; width: 18px; height: 18px; }
.evr-all summary { min-height: 44px; display: flex; align-items: center; font-size: 15px; font-weight: 600; color: var(--loop); cursor: pointer; }
.evr-pl { list-style: none; margin: 0; padding: 0; } .evr-pl li { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; gap: 0 10px; padding: 9px 0; border-top: 1px solid var(--line); font-size: 15px; } .evr-pl svg { margin-top: 3px; } .evr-pl time, .evr-pl small { font-size: 13px; color: var(--muted); } .evr-pl small { display: block; } .evr-pl small a { color: inherit; text-underline-offset: 3px; }
.evr :focus-visible { outline: 3px solid var(--loop); outline-offset: 2px; border-radius: 6px; } .evr-btn:focus-visible { border-radius: 50%; }
.evr-fine { margin: 0; font-size: 13px; color: var(--muted); }
@media (max-width: 640px) { .evr-map { height: 300px; margin: 0 -4px; } .evr-now { grid-template-columns: minmax(0, 1fr); min-height: 118px; align-content: start; } .evr-t b, .evr-t small { display: inline; } .evr-t small { margin-left: 8px; } .evr-t b { font-size: 20px; } }
@media (prefers-color-scheme: dark) { .evr-soft { opacity: .8; } }
@media (prefers-reduced-motion: reduce) { .evr-pulse, .evr-arc { animation: none; } }
`;

const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l14 8-14 8z" fill="currentColor"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/></svg>';
let uid = 0;

/**
 * @param {object} o
 * @param {object} o.event     the event, with its `map`
 * @param {object} o.view      its map view, with `countries`
 * @param {Function} o.esc @param {Function} o.safeUrl @param {Function} o.statusText  the page's own helpers
 * @param {Function} [o.hour]  (iso) => the AI entry of that hour ({ headline }) or null
 * @param {Function} [o.track] @param {Function} [o.onPlay]  brings the map into view
 */
export function makeReplay(o) {
  const { view: v, esc, safeUrl, statusText, hour = () => null, track = () => {}, onPlay = () => {} } = o;
  if (!document.getElementById('evr-css')) document.head.insertAdjacentHTML('beforeend', `<style id="evr-css">${CSS}</style>`);
  const id = `evr${++uid}`;
  const { width: W0, height: H0 } = viewSize(v);
  const pj = (lon, lat) => project(v, lon, lat);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let event, map, moments, byKey, t0, t1, at, timer = null, dragging = false, box = null, raf = 0, last = null, picked = null, started = false;

  const el = document.createElement('div');
  el.className = 'evr';
  const outline = (names) => v.countries.filter((c) => !names || names.includes(c.name)).map((c) => c.d).join('');
  const m0 = o.event.map;
  const soft = ['middle-east', 'eastern-europe', 'east-asia'].includes(m0.view) ? `<image class="evr-soft" href="relief/${m0.view}-soft.webp" width="${W0}" height="${H0}" preserveAspectRatio="none"/>` : '';
  el.innerHTML = `<div class="evr-map"><svg role="img" aria-label="Map of where strikes, blasts and missile fire were reported. The places are listed below.">
      <path class="evr-land" d="${outline()}"/><path class="evr-home" d="${outline([m0.country])}"/><path class="evr-foe" d="${outline(m0.foes)}"/>${soft}
      <g class="evr-air"></g><path class="evr-line" d="${outline()}"/><g class="evr-ov"></g></svg></div>
    <div class="evr-play"><button class="evr-btn" type="button"></button><div><div class="evr-hist" aria-hidden="true"></div><input type="range" step="1" aria-label="Time in the replay"><div class="evr-ax" aria-hidden="true"></div></div></div>
    <div class="evr-now"></div>
    <ul class="evr-key"></ul>
    <details class="evr-all"><summary></summary><ol class="evr-pl"></ol></details>
    <p class="evr-fine"></p>`;
  const $ = (s) => el.querySelector(s);
  const host = $('.evr-map'), svg = $('svg'), ov = $('.evr-ov'), airEl = $('.evr-air'), nowEl = $('.evr-now'), btn = $('.evr-btn'), range = $('input');

  const ms = (x) => Date.parse(x.at);
  const many = () => t1 - t0 > 20 * HOUR;
  const clock = (t, tz) => new Date(t).toLocaleString([], { ...(many() && !tz ? { weekday: 'short' } : {}), hour: 'numeric', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) });
  const there = (t) => `${clock(t, map.tz)} in ${esc(map.label)}`;

  // Solid, ring or dashed by how sure; a circle where struck, a triangle where the other side fired.
  const shape = (p, r, x = 0, y = 0) => {
    const c = p.kind === 'hit' ? 'var(--breaking)' : 'var(--loop)';
    const s = p.kind === 'hit' ? `<circle cx="${x}" cy="${y}" r="${r}"` : `<path d="M${x} ${y - r * 1.15}L${x + r * 1.05} ${y + r * 0.75}L${x - r * 1.05} ${y + r * 0.75}Z" stroke-linejoin="round"`;
    return p.sure === 3 ? `${s} fill="${c}" stroke="var(--raise)" stroke-width="${r * 0.28}"/>`
      : p.sure === 2 ? `${s} fill="var(--raise)" stroke="${c}" stroke-width="${r * 0.5}"/>`
      : `${s} fill="var(--raise)" fill-opacity=".8" stroke="${c}" stroke-width="${r * 0.26}" stroke-dasharray="${r * 0.55} ${r * 0.4}"/>`;
  };
  const icon = (kind, sure) => `<svg viewBox="-10 -10 20 20" aria-hidden="true">${shape({ kind, sure }, 6.5)}</svg>`;

  /** The camera box around some places, never past the map's edge. */
  function frame(places, least) {
    const w = host.clientWidth || 440, h = host.clientHeight || 300;
    const pts = places.map((p) => pj(p.lon, p.lat));
    const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
    const padX = Math.max(46 / w, 0.1), padY = Math.max(34 / h, 0.1);
    let bw = Math.max((x1 - x0) / (1 - 2 * padX), ((y1 - y0) / (1 - 2 * padY)) * (w / h), least * pj(v.west + 1, v.north)[0]);
    bw = Math.min(bw, W0, H0 * (w / h));
    const bh = bw * (h / w), put = (c, s, m) => Math.max(0, Math.min(m - s, c - s / 2));
    return [put((x0 + x1) / 2, bw, W0), put((y0 + y1) / 2, bh, H0), bw, bh];
  }
  function apply(b) { box = b; svg.setAttribute('viewBox', b.map((n) => n.toFixed(2)).join(' ')); paint(); }
  function fly(to, jump) {
    cancelAnimationFrame(raf);
    last = to;
    const from = box;
    if (jump || calm.matches || !from) return apply(to);
    const s = performance.now();
    const step = (t) => {
      const q = Math.min(1, (t - s) / REPLAY.flyMs), e = q < 0.5 ? 4 * q ** 3 : 1 - (-2 * q + 2) ** 3 / 2;
      box = from.map((f, i) => f + (to[i] - f) * e);
      apply(box);
      if (q < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  const ending = () => at >= moments.length;
  function shownAt() {
    if (ending()) return { on: map.places, cur: new Set(picked ? [picked] : []), air: map.air.map((a) => a.name) };
    const past = moments.slice(0, at + 1), t = ms(moments[at]);
    const on = map.places.filter((p) => !p.late && ms(p) <= t || past.some((m) => m.places.includes(`${p.kind}:${p.id}`)));
    return { on, cur: new Set(picked ? [picked] : moments[at].places), air: map.air.filter((a) => Date.parse(a.at) <= t || past.some((m) => m.air.includes(a.name))).map((a) => a.name) };
  }

  function paint() {
    if (!box) return;
    const w = host.clientWidth || 440, u = box[2] / w, small = w < 560;
    const { on, cur, air } = shownAt();
    airEl.innerHTML = air.length ? `<defs><pattern id="${id}h" width="${7 * u}" height="${7 * u}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${1.6 * u}" height="${7 * u}" fill="var(--muted)" opacity=".24"/></pattern></defs><path d="${outline(air)}" fill="url(#${id}h)"/>` : '';
    const key = (p) => `${p.kind}:${p.id}`;
    const ps = on.map((p) => { const [x, y] = pj(p.lon, p.lat); return { p, k: key(p), x, y, r: (p.sure === 3 ? 7.5 : p.sure === 2 ? 6 : 5) * u, now: cur.has(key(p)) }; });
    const [hx, hy] = pj(...map.at);
    const arcs = ps.filter((q) => q.p.kind === 'fire').map((q) => {
      const d = `M${hx} ${hy}Q${(hx + q.x) / 2} ${Math.min(hy, q.y) - Math.hypot(hx - q.x, hy - q.y) * 0.2} ${q.x} ${q.y}`;
      return `<path d="${d}" fill="none" stroke="var(--raise)" stroke-opacity=".7" stroke-width="${4.6 * u}"/><path d="${d}" fill="none" stroke="var(--loop)" stroke-width="${(q.now ? 3.2 : 2) * u}" stroke-linecap="round" ${q.p.sure < 3 ? `stroke-dasharray="${6 * u} ${5 * u}"` : q.now ? 'pathLength="1" class="evr-arc"' : ''}/>`;
    }).join('');
    const drawn = [...ps].sort((a, b) => a.now - b.now || a.p.sure - b.p.sure);
    const marks = drawn.map((q) => `<g data-p="${esc(q.k)}">${q.now ? `<circle class="evr-pulse" cx="${q.x}" cy="${q.y}" r="${14 * u}" fill="none" stroke="var(--${q.p.kind === 'hit' ? 'breaking' : 'loop'})" stroke-width="${3 * u}"/>` : ''}<circle cx="${q.x}" cy="${q.y}" r="${16 * u}" fill="transparent"/>${shape(q.p, q.r, q.x, q.y)}</g>`).join('');
    // Names where they fit: the current places first, then the surest; a name that would cover another is left out.
    const taken = ps.map((q) => [q.x - q.r, q.y - q.r, q.x + q.r, q.y + q.r, q.k]);
    const free = (b, k) => b[0] > box[0] + 2 * u && b[2] < box[0] + box[2] - 2 * u && b[1] > box[1] && b[3] < box[1] + box[3] && taken.every((t) => t[4] === k || b[2] < t[0] || b[0] > t[2] || b[3] < t[1] || b[1] > t[3]);
    const names = [...ps].sort((a, b) => b.now - a.now || b.p.sure - a.p.sure || b.p.outlets - a.p.outlets).map((q) => {
      const fs = (q.now ? 14.5 : q.p.sure > 1 ? 13 : 12) * u, name = q.p.name.replace(/^the /, ''), tw = name.length * fs * 0.56, g = q.r + 4 * u;
      const spots = [['start', q.x + g, q.y], ['end', q.x - g, q.y], ['middle', q.x, q.y - g - fs * 0.5], ['middle', q.x, q.y + g + fs * 0.5]];
      for (const [a, x, y] of spots) {
        const l = a === 'start' ? x : a === 'end' ? x - tw : x - tw / 2, b = [l, y - fs * 0.6, l + tw, y + fs * 0.6, `n${q.k}`];
        if (!free(b, q.k)) continue;
        taken.push(b);
        return `<text x="${x}" y="${y + fs * 0.35}" text-anchor="${a}" font-size="${fs}" font-weight="${q.now || q.p.sure === 3 ? 700 : 500}" fill="var(--${q.p.sure > 1 || q.now ? 'ink' : 'muted'})" stroke-width="${3 * u}" pointer-events="none">${esc(name)}</text>`;
      }
      return '';
    }).join('');
    const lands = map.names.map(([, name, lon, lat]) => {
      const [x, y] = pj(lon, lat), fs = (small ? 10.5 : 12) * u, tw = name.length * fs * 0.8, b = [x - tw / 2, y - fs, x + tw / 2, y + fs, `c${name}`];
      if (ps.some((q) => q.p.name.replace(/^the /, '') === name) || !free(b, null)) return '';
      taken.push(b);
      return `<text x="${x}" y="${y + fs * 0.35}" text-anchor="middle" font-size="${fs}" font-weight="600" letter-spacing="${fs * 0.12}" fill="var(--muted)" stroke-width="${2.5 * u}" stroke-opacity=".5" pointer-events="none">${esc(name.toUpperCase())}</text>`;
    }).join('');
    ov.innerHTML = lands + arcs + marks + names;
  }

  const links = (list) => list.map(([n, u]) => `<a href="${safeUrl(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join(', ');
  function say() {
    const m = moments[at], t = ending() ? t1 : ms(m);
    const time = `<div class="evr-t"><b>${esc(clock(t))}</b><small>${there(t)}</small></div>`;
    const ai = hour(new Date(t).toISOString());
    const aiLine = ai?.headline ? `<p class="evr-ai"><span class="hrai">Written by AI</span>${esc(ai.headline)}</p>` : '';
    let head, meta;
    if (picked) {
      const p = byKey.get(picked);
      head = p.name.charAt(0).toUpperCase() + p.name.slice(1);
      meta = `${esc(sureText(p))}. ${p.late ? 'Time not known' : `First reported ${esc(clock(p.at))}`}. ${links(p.sources)}`;
    } else if (ending()) {
      const hits = map.places.filter((p) => p.kind === 'hit'), home = hits.filter((p) => p.land === map.land).length, away = hits.length - home, fire = map.places.filter((p) => p.kind === 'fire');
      head = 'Where things stand';
      meta = `Strikes or blasts reported in ${home} ${home === 1 ? 'place' : 'places'} in ${esc(map.label)}${away ? ` and ${away} outside it` : ''}${fire.length ? `, and missiles or drones at ${esc(list(fire.map((p) => p.name)))}` : ''}. Press play to see it unfold.`;
    } else {
      head = m.headline;
      const src = [...new Map(m.places.flatMap((k) => byKey.get(k)?.sources || []).map((s) => [s[0], s])).values()].slice(0, 4);
      meta = m.line ? `<span class="fstat c-${esc(m.line.status)}">${esc(statusText(m.line))}</span> ${m.line.url ? links([[m.line.names?.[0] || 'Source', m.line.url]]) : ''}${m.line.independent > 1 ? ` and ${m.line.independent - 1} more` : ''}` : links(src);
    }
    nowEl.innerHTML = `${time}<div><p class="evr-h">${esc(head)}</p><p class="evr-m">${meta}</p>${aiLine}</div>`;
    if (!dragging) range.value = ending() ? range.max : String(Math.round((t - t0) / MIN));
    range.setAttribute('aria-valuetext', ending() ? `Now. ${head}` : `${clock(t)}, ${m.headline}`);
    const cols = $('.evr-hist').children, upTo = ending() ? cols.length : ((t - t0) / (t1 - t0)) * cols.length;
    for (let i = 0; i < cols.length; i++) cols[i].classList.toggle('on', i <= upTo);
  }

  function go(i, { jump = false, keep = false } = {}) {
    at = Math.max(0, Math.min(moments.length, i));
    if (!keep) picked = null;
    const here = ending() ? [] : moments[at].places.map((k) => byKey.get(k)).filter(Boolean);
    say();
    fly(here.length ? frame(here, 13) : home(), jump);
  }
  const home = () => frame(map.places, 8);
  function stop() { clearTimeout(timer); timer = null; btn.innerHTML = PLAY; btn.setAttribute('aria-label', ending() ? 'Play the replay' : 'Play'); nowEl.setAttribute('aria-live', 'polite'); }
  function tick() {
    if (!el.isConnected) return stop(); // the page closed
    go(at);
    if (ending()) return stop();
    timer = setTimeout(() => { at++; tick(); }, REPLAY.stepMs);
  }
  btn.addEventListener('click', () => {
    if (timer) return stop();
    if (!started) { started = true; track('event_replay', { story: event.id }); }
    if (ending()) at = 0;
    onPlay();
    nowEl.setAttribute('aria-live', 'off'); // a new line every 2.6 s would talk over the reader
    btn.innerHTML = PAUSE;
    btn.setAttribute('aria-label', 'Pause');
    tick();
  });
  range.addEventListener('input', () => {
    stop();
    const t = t0 + Number(range.value) * MIN;
    const i = Number(range.value) >= Number(range.max) ? moments.length : Math.max(0, moments.findLastIndex((m) => ms(m) <= t + MIN / 2));
    if (i !== at || picked) go(i);
  });
  range.addEventListener('pointerdown', () => { dragging = true; });
  for (const e of ['pointerup', 'pointercancel', 'change']) range.addEventListener(e, () => { dragging = false; });
  // A step is a moment, not a minute.
  range.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: -Infinity, End: Infinity }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    stop();
    go(d === -Infinity ? 0 : d === Infinity ? moments.length : at + d);
  });
  svg.addEventListener('click', (e) => {
    const k = e.target.closest('[data-p]')?.dataset.p;
    if (!k) { if (picked) { picked = null; say(); paint(); } return; }
    stop();
    picked = k;
    say();
    paint();
  });
  // On phones a sideways swipe on the page opens the next story; not from here.
  for (const e of ['pointerdown', 'pointerup', 'click']) el.addEventListener(e, (x) => x.stopPropagation());

  /** New data for the same event: a reader at the end stays at the end. */
  function update(next) {
    const wasEnd = !moments || ending(), was = moments?.[at]?.at;
    ({ event } = next);
    map = event.map;
    byKey = new Map(map.places.map((p) => [`${p.kind}:${p.id}`, p]));
    moments = momentsOf(event);
    if (picked && !byKey.has(picked)) picked = null;
    t0 = Math.min(ms(moments[0]), Date.parse(event.since));
    t1 = Math.max(Date.parse(map.asOf), ms(moments.at(-1)) + MIN);
    at = wasEnd ? moments.length : Math.max(0, moments.findLastIndex((m) => m.at <= was));
    range.min = 0;
    range.max = Math.ceil((t1 - t0) / MIN);
    const { columns, by } = columnsOf(map.bars), top = Math.max(1, ...columns);
    $('.evr-hist').innerHTML = columns.map((n) => `<i style="height:${Math.max(4, (n / top) * 100).toFixed(1)}%"></i>`).join('');
    const span = t1 - t0, step = [1, 2, 3, 6, 12, 24, 48].find((h) => span / (h * HOUR) <= 4.5) || 72;
    const ticks = [];
    const d = new Date(t0); d.setMinutes(0, 0, 0);
    for (let t = d.getTime(); t < t1; t += HOUR) { const h = new Date(t).getHours(); if (t >= t0 && (step >= 24 ? h === 0 : h % step === 0) && (t - t0) / span < 0.94) ticks.push(t); }
    $('.evr-ax').innerHTML = `<span style="left:0">${esc(ticks[0] && (ticks[0] - t0) / span < 0.26 ? '' : clock(t0))}</span>${ticks.slice(0, 8).map((t) => `<span style="left:${(((t - t0) / span) * 100).toFixed(1)}%">${esc(new Date(t).toLocaleString([], step >= 24 ? { weekday: 'short' } : { hour: 'numeric', ...(many() ? { weekday: 'short' } : {}) }))}</span>`).join('')}`;
    const kinds = new Set(map.places.map((p) => `${p.kind}${p.sure}`));
    $('.evr-key').innerHTML = [['hit', 3, 'Strikes, 2+ independent sources'], ['hit', 2, 'Strikes or blasts, 2+ outlets'], ['hit', 1, 'One outlet or unverified'], ['fire', 3, `${map.label.replace(/^the /, '')}’s missiles or drones`], ['fire', 1, 'The same, one source']]
      .filter(([k, s]) => kinds.has(`${k}${s}`)).map(([k, s, t]) => `<li>${icon(k, s)}${esc(t)}</li>`).join('') + (map.air.length ? '<li><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M1 13L13 1M5 19L19 5" stroke="var(--muted)" stroke-width="1.8"/></svg>Airspace closed</li>' : '');
    $('.evr-all summary').textContent = `All ${map.places.length} places and their sources`;
    $('.evr-pl').innerHTML = [...map.places].sort((a, b) => b.sure - a.sure || ms(a) - ms(b)).map((p) => `<li>${icon(p.kind, p.sure)}<div>${esc(p.name.charAt(0).toUpperCase() + p.name.slice(1))}<small>${esc(sureText(p))}</small><small>${links(p.sources)}</small></div>${p.late ? '<time>no time</time>' : `<time datetime="${esc(p.at)}">${esc(clock(p.at))}</time>`}</li>`).join('');
    const mins = by * map.barMinutes;
    $('.evr-fine').textContent = `Places and times come from reports by fixed rules, no AI. ${map.places.some((p) => p.kind === 'fire') ? 'Lines show who fired at whom, not flight paths. ' : ''}Bars: reports per ${mins < 60 ? `${mins} minutes` : mins === 60 ? 'hour' : `${Math.round(mins / 60)} hours`}.`;
    say();
    if (box) { last = ending() ? home() : last; apply(last); }
  }
  update(o);
  stop();
  const ro = new ResizeObserver(() => { if (host.clientWidth) { cancelAnimationFrame(raf); const here = ending() ? [] : moments[at].places.map((k) => byKey.get(k)).filter(Boolean); last = here.length ? frame(here, 13) : home(); apply(last); } });
  ro.observe(host);
  return { el, update, busy: () => dragging, stop };
}
