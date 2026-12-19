// Lean videos: US and Canadian politics videos made from where outlets lean
// (15 Dec 2026: the editor saw three mock-ups and asked for them as their own
// video type, with their own pipeline, posting daily when there is enough
// news, scored like the story videos, with their own Studio settings).
//
//   words   Same story, different headlines   one story, how left- and right-leaning outlets headlined it
//   ladder  One story, left to right           one headline from each step of the spectrum
//   split   Today's split                      did left and right cover the same news today, and where the coverage leaned
//
// Studio (server/studio.js tickLean) reads views.json every 15 minutes, picks
// at most one video with `pickLeanVideo`, writes its script with
// `leanVideoSpec`, and asks the public repo's Lean video workflow
// (deploy/lean-video.yml, tools/lean-video.cjs) to make it. Then it holds and
// posts it like a story video.
//
// Rules: no AI (fixed templates filled with the outlets' own headlines and our
// counts); headlines come from outlets with a lean, never from Telegram; lean
// labels follow src/lean.js (each country its own scale). Pure functions,
// tested in test/lean-video.test.js.

import { SIDE, termsOf } from './lean.js?v=8966260aef';
import { lengthFor, LIMITS } from './social-publish.js?v=8966260aef';
import { alertUrl, SITE, storyKey } from './story-links.js?v=8966260aef';
import { tagUrl } from './utm.js?v=8966260aef';

const MIN = 60_000;
const HOUR = 60 * MIN;

export const LEAN_FORMATS = { words: 'Same story, different headlines', ladder: 'One story, left to right', split: 'Today’s split' };
const SEGS = { us: { region: 'us-politics', label: 'US politics', country: 'US', scale: 'US scale' }, ca: { region: 'ca-politics', label: 'Canadian politics', country: 'Canadian', scale: 'Canadian scale' } };
export const LEAN_SEGMENTS = { us: 'US politics', ca: 'Canadian politics' };

/** Defaults (15 Dec 2026); the editor tunes them in Studio's Settings, apart from the story videos'. */
export const LEAN_DEFAULTS = {
  on: true,
  words: true, ladder: true, split: true,
  // Each country is its own track (15 Dec 2026, the editor: "dont let scoring be shared between US and CA,
  // obviously US gets more attention so I dont want CA to be a blocker"): its own cap, gap and pick.
  maxPerDay: { us: 2, ca: 1 }, // lean videos in 24 hours, per country
  gapMinutes: 180,       // at least this long between two of the same country
  wordsOutlets: 6,       // Same story: outlets with a lean covering it (and 2+ on each side)
  ladderOutlets: 4,      // Left to right: outlets with a lean covering it (1+ on each side)
  splitHour: 17,         // Today's split: not before this hour, Toronto time (the day's news is in)
  segments: { us: true, ca: true },
};

const int = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
export function cleanLeanSettings(o = {}) {
  const d = LEAN_DEFAULTS;
  return {
    on: bool(o.on, d.on), words: bool(o.words, d.words), ladder: bool(o.ladder, d.ladder), split: bool(o.split, d.split),
    // a single number (before 15 Dec 2026, both countries together) becomes each country's cap
    maxPerDay: Object.fromEntries(Object.keys(SEGS).map((k) => [k, int(typeof o.maxPerDay === 'object' ? o.maxPerDay?.[k] : o.maxPerDay, 0, 10, d.maxPerDay[k])])),
    gapMinutes: int(o.gapMinutes, 0, 720, d.gapMinutes),
    wordsOutlets: int(o.wordsOutlets, 4, 60, d.wordsOutlets), ladderOutlets: int(o.ladderOutlets, 3, 60, d.ladderOutlets), splitHour: int(o.splitHour, 0, 23, d.splitHour),
    segments: Object.fromEntries(Object.keys(SEGS).map((s) => [s, bool(o.segments?.[s], d.segments[s])])),
  };
}

// ---------- reading views.json ----------

/** A headline fit for the screen and the voice: no links, "BREAKING:", outlet tags; at most `n` characters, cut at a word. */
export function cleanHead(text, n = 120) {
  let t = String(text || '').replace(/https?:\/\/\S+/g, '').replace(/\p{Extended_Pictographic}|️/gu, '')
    .replace(/^\W*(?:breaking(?: news)?|just in|update|developing|watch|live|exclusive|opinion)\s*[:|—–-]\s*/i, '')
    .replace(/\s+[|–—-]\s+[A-Z][\w .&']{2,30}$/, '').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  if (t.length > n) t = `${t.slice(0, n).replace(/\s+\S*$/, '').replace(/[\s,;:–—-]+$/, '')}…`;
  return t;
}

/** Every US or Canadian story card in views.json, one per story (its 24-hour views), with the place it sits in. */
export function leanStories(views, seg) {
  const views0 = views?.segments?.[SEGS[seg].region]?.views || {};
  const out = new Map();
  for (const [viewId, v] of Object.entries(views0)) {
    for (const a of v['24h']?.areas || []) {
      for (const st of a.storylines || []) {
        if (!st?.uri || !st.lean?.spectrum?.length) continue;
        const prev = out.get(st.uri);
        if (!prev || (st.lean.spectrum.length > prev.lean.spectrum.length)) out.set(st.uri, { ...st, seg, place: { id: a.id, label: a.label, view: viewId } });
      }
    }
  }
  return [...out.values()];
}

/** One headline per outlet, from outlets with a lean, on each side: { left: [...], centre: [...], right: [...] }. */
export function headsBySide(st) {
  const out = { left: [], centre: [], right: [] };
  for (const x of st.lean?.spectrum || []) {
    const side = SIDE[x.lean];
    const head = cleanHead(x.head);
    // a news lede passed off as a headline (cut mid-sentence) reads badly on screen and in the voice
    if (!side || !head || head.length < 25 || head.endsWith('…') || cleanHead(x.head, 999).length > 130 || out[side].some((h) => h.text.toLowerCase() === head.toLowerCase())) continue;
    out[side].push({ by: x.name, lean: x.lean, text: head, url: x.url || null, at: x.at });
  }
  return out;
}

/**
 * The story's headline for the video: ours when it is a real headline, else (a long news
 * lede, 15 Dec 2026) the shortest whole outlet headline, the centre's first.
 */
export function storyHeadline(st, h = headsBySide(st)) {
  const own = cleanHead(st.plainHeadline || st.headline, 999);
  if (own.length <= 110) return own;
  const all = [...h.centre, ...h.left, ...h.right].filter((x) => x.text.length <= 110);
  return (h.centre.find((x) => x.text.length <= 110) || all.sort((a, b) => a.text.length - b.text.length)[0])?.text || cleanHead(own, 110);
}

/** The words a side's headline has that none of the other side's do, longest pair first: what gets highlighted. */
export function markOf(head, others) {
  const theirs = new Set(others.flatMap((o) => termsOf(o.text).map((t) => t.key)));
  const mine = termsOf(head).filter((t) => !theirs.has(t.key) && !t.key.split(' ').some((k) => theirs.has(k)));
  const best = mine.sort((a, b) => b.pair - a.pair || b.text.length - a.text.length)[0];
  return best ? best.text : null;
}

/** Can this story make a Same story video? Two headlines on each side, from enough outlets. */
export function wordsFits(st, s) {
  const h = headsBySide(st);
  const n = st.lean?.counts?.n || 0;
  if (n < s.wordsOutlets) return `Same story needs ${s.wordsOutlets}+ outlets with a lean (has ${n})`;
  if (h.left.length < 2 || h.right.length < 2) return `Same story needs 2 headlines on each side (has ${h.left.length} left-leaning, ${h.right.length} right-leaning)`;
  return null;
}
/** Can this story make a Left to right video? A headline on each side and 3+ steps of the spectrum. */
export function ladderFits(st, s) {
  const h = headsBySide(st);
  const n = st.lean?.counts?.n || 0;
  const steps = new Set([...h.left, ...h.centre, ...h.right].map((x) => x.lean));
  if (n < s.ladderOutlets) return `Left to right needs ${s.ladderOutlets}+ outlets with a lean (has ${n})`;
  if (!h.left.length || !h.right.length) return 'Left to right needs a headline from each side';
  if (steps.size < 3) return 'Left to right needs headlines from 3+ steps of the spectrum';
  return null;
}

/** The day's split for a segment, with the places' dials: null when there is too little to show. */
export function splitOf(views, seg) {
  const v = views?.segments?.[SEGS[seg].region]?.views || {};
  const split = v.world?.all?.summary?.split;
  if (!split) return null;
  const dials = [];
  for (const [viewId, x] of Object.entries(v)) {
    for (const a of x['24h']?.areas || []) {
      if (!a.lean || (a.lean.counts?.n || 0) < 4 || dials.some((d) => d.id === a.id)) continue;
      dials.push({ id: a.id, label: a.label, tilt: a.lean.tilt, n: a.lean.counts.n, count: a.count || 0, top: viewId === 'world' });
    }
  }
  // the places one level down from the country (Congress, the courts...), busiest first; the top level fills in
  const pick = [...dials.filter((d) => !d.top), ...dials.filter((d) => d.top)].sort((a, b) => (a.top - b.top) || b.count - a.count).slice(0, 6);
  const total = split.left.length + split.both.length + split.right.length;
  if (total < 3 || pick.length < 4) return null;
  return { left: split.left, both: split.both, right: split.right, dials: pick };
}

// ---------- picking ----------

const torontoDay = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
const torontoHour = (t) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Toronto', hour: '2-digit', hourCycle: 'h23' }).format(new Date(t)));

/**
 * How big a story is for a lean video (like post-score.js), and one nudge: the
 * format the country's last lean video used goes down a little, so the days vary.
 * Countries never compete: each picks from its own stories (`past` is its own).
 */
export function leanScore(c, past, now) {
  const n = c.story ? c.story.lean.counts.n : 12;
  const both = c.story ? Math.min(c.story.lean.counts.left, c.story.lean.counts.right) : 3;
  const hoursOld = c.story ? Math.max(0, (now - Date.parse(c.story.lastSeen || c.story.firstSeen || now)) / HOUR) : 0;
  const news = Math.max(5, Math.round(Math.min(60, n * 3) + both * 4 - Math.min(20, hoursOld * 1.5)));
  const last = past.filter((p) => p.seg === c.seg).sort((a, b) => b.at - a.at)[0];
  const type = last?.format === c.format ? 0.85 : 1;
  return { score: Math.round(news * type), news, type };
}
export const explainLean = (s) => `${s.score} = news ${s.news}${s.type !== 1 ? ` × type ${s.type}` : ''}`;

/**
 * The lean videos to make now: at most one per country, each country on its own track
 * (its own cap, gap and candidates), so a busy US day never holds Canada back, or the reverse.
 * @param {object} views   views.json
 * @param {Array}  past    lean videos asked for in the last 3 days: [{ id, storyId, seg, format, status, at }]
 * @param {object} settings cleanLeanSettings() output
 * @param {number} now     ms
 * @param {object} [report] filled with { blocked, items: [{ headline, seg, why }] } for Studio
 * @returns {Array<{ format, seg, story?, split?, score }>}
 */
export function pickLeanVideos(views, past, settings, now, report = {}) {
  const s = cleanLeanSettings(settings);
  report.items = [];
  report.blocked = null;
  if (!s.on) { report.blocked = 'Lean videos are switched off.'; return []; }
  const picks = [], blocked = [];
  for (const seg of Object.keys(SEGS)) {
    if (!s.segments[seg]) continue;
    const r = {};
    const pick = pickFor(seg, views, past.filter((p) => p.seg === seg), s, now, r);
    report.items.push(...r.items);
    if (r.blocked) blocked.push(`${SEGS[seg].country === 'US' ? 'US' : 'Canada'}: ${r.blocked}`);
    if (pick) picks.push(pick);
  }
  report.items.sort((a, b) => (b.why.startsWith('Picked') - a.why.startsWith('Picked')));
  report.blocked = blocked.join(' ') || (Object.values(s.segments).some(Boolean) ? null : 'Both countries are switched off.');
  return picks;
}
/** The first of `pickLeanVideos` (tests and one-off use). */
export function pickLeanVideo(views, past, settings, now, report = {}) {
  return pickLeanVideos(views, past, settings, now, report)[0] || null;
}

/** One country's pick, from its own lean videos (`past`) and its own cap and gap. */
function pickFor(seg, views, past, s, now, report) {
  report.items = [];
  const live = past.filter((p) => !['failed', 'cancelled', 'dropped'].includes(p.status));
  const day = live.filter((p) => now - p.at < 24 * HOUR);
  const cap = s.maxPerDay[seg];
  if (day.length >= cap) { report.blocked = `${day.length} lean video${day.length === 1 ? '' : 's'} in the last 24 hours (the cap is ${cap}).`; return null; }
  const lastAt = Math.max(0, ...live.map((p) => p.at));
  if (now - lastAt < s.gapMinutes * MIN) { report.blocked = `the last lean video was ${Math.round((now - lastAt) / MIN)} min ago (the gap is ${s.gapMinutes} min).`; return null; }
  const told = new Set(live.filter((p) => now - p.at < 48 * HOUR).map((p) => p.storyId).filter(Boolean));
  const cands = [];
  for (const st of leanStories(views, seg)) {
    if (told.has(st.uri)) { report.items.push({ headline: st.headline, seg, why: 'Already had a lean video in the last 48 hours.' }); continue; }
    const w = s.words ? wordsFits(st, s) : 'Same story is switched off';
    const l = s.ladder ? ladderFits(st, s) : 'Left to right is switched off';
    // Same story is the stronger telling when both fit: two sides, word against word
    if (!w) cands.push({ format: 'words', seg, story: st });
    else if (!l) cands.push({ format: 'ladder', seg, story: st });
    else if ((st.lean?.counts?.n || 0) >= 4) report.items.push({ headline: st.headline, seg, why: `No lean video fits: ${w}; ${l}.` });
  }
  if (s.split && torontoHour(now) >= s.splitHour && !live.some((p) => p.format === 'split' && torontoDay(p.at) === torontoDay(now))) {
    const sp = splitOf(views, seg);
    if (sp) cands.push({ format: 'split', seg, split: sp });
    else report.items.push({ headline: `Today’s split · ${SEGS[seg].label}`, seg, why: 'Too few stories or places with a lean today.' });
  }
  const scored = cands.map((c) => ({ c, s: leanScore(c, live, now) })).sort((a, b) => b.s.score - a.s.score);
  for (const x of scored.slice(0, 8)) {
    report.items.push({ headline: x.c.story?.headline || `Today’s split · ${SEGS[x.c.seg].label}`, seg, why: `${x === scored[0] ? 'Picked' : 'Fits, a higher score went first'}: ${LEAN_FORMATS[x.c.format]}, score ${explainLean(x.s)}.` });
  }
  if (!scored.length) { report.blocked = `no ${SEGS[seg].country} story fits a lean video right now.`; return null; }
  return { ...scored[0].c, score: scored[0].s };
}

// ---------- the script ----------

/** Which toy scene (tools/lean-toys.js) fits a story, by its place and words. No AI: a word list. */
export function toyOf(text, seg, placeId = '') {
  const t = `${placeId} ${text}`.toLowerCase();
  if (seg === 'ca') {
    if (/\bontario\b|\bford\b|queen'?s park|toronto/.test(t)) return 'queensPark';
    if (/court|judge|ruling|charter|notwithstanding/.test(t)) return 'court';
    if (/tariff|trade|cusma|usmca|canada-us|washington|trump/.test(t)) return 'trade';
    if (/election|poll|vote|ballot|by-election|riding/.test(t)) return 'ballot';
    if (/alberta|quebec|british columbia|\bb\.?c\.?\b|manitoba|saskatchewan|nova scotia|new brunswick|newfoundland|premier|province/.test(t)) return 'legislature';
    return 'parliament';
  }
  if (/court|judge|ruling|justice|charges?|indict|lawsuit|sue[sd]?\b|appeal/.test(t)) return 'court';
  if (/tariff|trade|\bfed\b|inflation|economy|jobs|rates?\b|markets?|prices?/.test(t)) return 'trade';
  if (/election|poll|vote[sr]?\b|ballot|primary|midterm|2028|race|campaign|redistrict/.test(t)) return 'ballot';
  if (/congress|senate|house|speaker|bill|shutdown|spending|hearing|lawmakers|republicans|democrats/.test(t)) return 'capitol';
  if (/governor|state\b|states\b|national guard/.test(t)) return 'legislature';
  return 'whiteHouse';
}

const END = 'Live map · link in bio';
const dot = (s) => (/[.…?!]$/.test(s) ? s : `${s}.`);
const say = (s) => s.replace(/…$/, '').replace(/[“”"]/g, '');
/** The id: <format>-<8 characters>-<yyyymmdd>, what the workflow accepts. */
const idOf = (format, key, now) => `${format}-${key}-${new Date(now).toISOString().slice(0, 10).replace(/-/g, '')}`;

/**
 * The video's script, scenes and captions (tools/lean-look.html draws them).
 * @param {{format, seg, story?, split?}} pick  from pickLeanVideo
 */
export function leanVideoSpec(pick, { now = Date.now() } = {}) {
  const S = SEGS[pick.seg];
  const foot = `In the Loop lean labels, ${S.scale} · ${new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Toronto', day: 'numeric', month: 'short', year: 'numeric' })} · AI voice, real headlines`;
  const ending = { kind: 'end', a: pick.seg === 'ca' ? 'See how every Canadian story is covered.' : 'See who covers every story.', b: END, say: `${pick.seg === 'ca' ? 'See how every Canadian story is covered' : 'See who covers every story'}, on our live map. Link in bio.` };
  let scenes, headline, link, storyId = null, key;
  if (pick.format === 'split') {
    const sp = pick.split;
    key = `${pick.seg}split0`.slice(0, 8);
    link = `${SITE}/?segment=${pick.seg}`;
    headline = `Did left and right cover the same ${S.country} news today?`;
    const story = (x) => ({ h: cleanHead(x.headline, 90), c: x.counts });
    const oneSided = sp.left.length + sp.right.length;
    const tilts = [...sp.dials].sort((a, b) => a.tilt - b.tilt);
    const word = (d) => (Math.abs(d.tilt) < 0.2 ? 'close to even' : d.tilt < 0 ? 'mostly left-leaning outlets' : 'mostly right-leaning outlets');
    const evenOnes = sp.dials.filter((d) => Math.abs(d.tilt) < 0.2).slice(0, 2).map((d) => d.label);
    const leaning = [tilts[0], tilts.at(-1)].filter((d) => Math.abs(d.tilt) >= 0.2);
    const dialSay = [evenOnes.length ? `${evenOnes.join(' and ')} ${evenOnes.length > 1 ? 'were' : 'was'} close to even.` : '',
      ...leaning.map((d) => `${d.label} drew ${word(d)}.`)].filter(Boolean).join(' ') || 'Every topic was close to even.';
    scenes = [
      { kind: 'hook', toy: 'seesaw', toyH: 190, k: 'Today’s split', a: 'Did left and right even cover', b: 'the same news today?', c: '#5FD0D6', building: pick.seg === 'ca' ? 'parliament' : 'capitol', say: 'Did the left and the right even cover the same news today?' },
      { kind: 'split', k: `The biggest ${S.country} stories, last 24 hours`, left: sp.left.slice(0, 2).map(story), right: sp.right.slice(0, 2).map(story), both: sp.both.slice(0, oneSided ? 2 : 3).map(story),
        say: oneSided ? `Not quite. ${sp.left.length ? `${sp.left.length === 1 ? 'One big story was' : `${sp.left.length} big stories were`} covered mostly by left-leaning outlets.` : ''} ${sp.right.length ? `${sp.right.length === 1 ? 'One big story was' : `${sp.right.length} big stories were`} covered mostly by right-leaning outlets.` : ''}`.replace(/\s+/g, ' ').trim()
          : `Today, yes. The biggest ${S.country} stories were covered on both sides. Nothing big was left-only or right-only.` },
      { kind: 'dials', k: 'Where the coverage leaned, by topic', d: sp.dials.map((d) => [d.label, d.tilt, d.n]), say: `But the mix still shifts by topic. ${dialSay}` },
      { ...ending, a: 'See where every story leans.', say: 'See where every story leans, on our live map. Link in bio.' },
    ];
  } else {
    const st = pick.story;
    storyId = st.uri;
    key = storyKey(st.uri);
    link = alertUrl({ id: st.uri, segment: pick.seg });
    const h = headsBySide(st);
    headline = storyHeadline(st, h);
    const toy = toyOf(`${headline} ${st.place?.label || ''}`, pick.seg, st.place?.id);
    if (pick.format === 'words') {
      const L = h.left.slice(0, 2), R = h.right.slice(0, 2), C = h.centre.slice(0, 2);
      for (const x of L) x.mark = markOf(x.text, R);
      for (const x of R) x.mark = markOf(x.text, L);
      for (const x of C) x.mark = null;
      const n = st.lean.counts.n;
      scenes = [
        { kind: 'hook', toy, k: 'Same story', a: 'Same story.', b: 'Two very different headlines.', c: '#E8C547', say: 'Same story. Two very different headlines.' },
        { kind: 'strip', k: `Who covered it, in order · ${S.scale}`, h: headline, first: st.lean.spectrum[0]?.name || '', list: st.lean.spectrum.map((x) => [x.name, x.lean]), counts: st.lean.counts,
          say: `${dot(say(headline))} ${n} ${S.country} outlets covered it, from left to right.` },
        { kind: 'heads', toy: 'tvLeft', toyH: 130, k: 'How left-leaning outlets put it', side: 'left', heads: L, say: `Left-leaning ${L[0].by}: ${dot(say(L[0].text))}` },
        { kind: 'heads', toy: 'tvRight', toyH: 130, k: 'How right-leaning outlets put it', side: 'right', heads: R, say: `Right-leaning ${R[0].by}: ${dot(say(R[0].text))}` },
        ...(C.length ? [{ kind: 'both', toy: 'papersC', toyH: 110, k: 'Down the middle', big: 'And in the centre:', heads: C, say: `And in the centre, ${C[0].by}: ${dot(say(C[0].text))}` }] : []),
        ending,
      ];
    } else {
      const steps = ['left', 'centre-left', 'centre', 'centre-right', 'right'];
      const all = [...h.left, ...h.centre, ...h.right];
      const ladder = steps.map((l) => all.find((x) => x.lean === l)).filter(Boolean);
      for (const x of ladder) x.mark = markOf(x.text, ladder.filter((y) => SIDE[y.lean] !== SIDE[x.lean]));
      const of = (side) => ladder.filter((x) => SIDE[x.lean] === side);
      const line = (side, lead) => { const x = of(side)[0]; return x ? `${lead}, ${x.by}: ${dot(say(x.text))}` : null; };
      scenes = [
        { kind: 'hook', toy, k: LEAN_FORMATS.ladder, a: 'One story.', b: `${ladder.length} headlines, left to right.`, c: '#E8C547', say: `One story. ${ladder.length} headlines, from left to right.` },
        { kind: 'setup', toy, toyH: 170, k: 'What happened', lines: [headline], say: dot(say(headline)) },
        ...[['left', 'Left', 'On the left'], ['centre', 'Centre', 'In the centre'], ['right', 'Right', 'On the right']].filter(([side]) => of(side).length)
          .map(([side, k, lead]) => ({ kind: 'ladder', k, side, show: of(side).map((x) => x.by), ...(side !== 'centre' ? { toy: side === 'left' ? 'paperL' : 'paperR', toyH: of(side).length > 1 ? 96 : 140, who: of(side)[0].by } : {}), say: line(side, lead) })),
        ending,
      ];
      scenes.ladder = ladder;
    }
  }
  const id = idOf(pick.format, key, now);
  const ladder = scenes.ladder || null;
  return { id, format: pick.format, series: LEAN_FORMATS[pick.format], seg: pick.seg, segLabel: S.label, storyId, headline, link, foot, ladder, scenes: [...scenes], captions: captionsOf({ format: pick.format, headline, link, seg: pick.seg }) };
}

/** Cut `s` at a word so it fits in `room` units of `channel`'s count. */
function fit(channel, s, room) {
  if (lengthFor(channel, s) <= room) return s;
  let out = s;
  while (out && lengthFor(channel, `${out}…`) > room) out = out.slice(0, Math.max(0, out.lastIndexOf(' ', out.length - 2))) || out.slice(0, -1);
  return `${out.replace(/[\s,;:–—-]+$/, '')}…`;
}
const LEAD = { words: 'Same story, different headlines:', ladder: 'One story, left to right:', split: 'Today’s split:' };
const HOOK = {
  words: 'How left- and right-leaning outlets headlined the same news.',
  ladder: 'One headline from each step of the spectrum.',
  split: 'What left- and right-leaning outlets covered today, and where the coverage leaned.',
};

/** Captions for every channel, linking to the story (or the country's map), tagged per channel. */
export function captionsOf({ format, headline, link, seg }) {
  const tags = seg === 'ca' ? '#cdnpoli' : '#politics';
  const text = (ch) => {
    const tail = `\n\nSee every side: ${tagUrl(link, ch, { campaign: 'lean-video' })}`;
    const top = `${LEAD[format]} ${headline}`;
    const room = LIMITS[ch] - lengthFor(ch, `${top}\n\n${tail}`);
    return room > 20 ? `${top}\n\n${fit(ch, HOOK[format], room)}${tail}` : `${fit(ch, top, LIMITS[ch] - lengthFor(ch, tail))}${tail}`;
  };
  const short = [`${LEAD[format]} ${headline}`, HOOK[format], END, tags].join('\n');
  return {
    bluesky: { text: text('bluesky') },
    threads: { text: text('threads') },
    x: { text: text('x') },
    tiktok: { text: short },
    instagram: { text: short },
    youtube: { title: fit('youtubeTitle', `${LEAD[format]} ${headline}`, LIMITS.youtubeTitle - 9), text: `${HOOK[format]}\n\nSee every side: ${tagUrl(link, 'youtube', { campaign: 'lean-video' })}` },
  };
}

export { HOUR as LEAN_HOUR };
