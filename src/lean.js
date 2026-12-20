// Where the outlets covering a US or Canadian story lean (15 Dec 2026, the
// editor picked these from the "Outlet lean visuals" mock-ups):
//
// - the spectrum strip: one entry per outlet that covered a story, placed by
//   its lean (left to right), in the order they reported;
// - the one-side flag: a story covered mostly from one side of the spectrum.
//
// Rules (docs/workstreams/design.md, "Lean"):
// - Outlets carry a lean (voices.js LEANS); people and parties don't.
// - Each country has its own scale: a Canadian "centre" is not a US "centre".
//   Stories are grouped per segment, so a strip only mixes one country's outlets
//   (plus the odd international wire, usually "centre").
// - One side only is measured against who we follow: our US list leans left,
//   so each side's outlets count in inverse proportion to that side's share
//   of the outlets posting in the segment that day (the baseline).
// No AI: counting only. Runs in the browser and in Node.

import { LEANS } from './voices.js?v=cc7f9890a0';

/** The three sides a 5-step lean folds into. */
export const SIDE = { left: 'left', 'centre-left': 'left', centre: 'centre', 'centre-right': 'right', right: 'right' };
/** Where each lean sits on a 0..100 strip. */
export const LEAN_AT = { left: 6, 'centre-left': 28, centre: 50, 'centre-right': 72, right: 94 };

/** One-side rule: at least this many outlets with a lean, and this share on one side after weighting. */
export const ONE_SIDE = { minOutlets: 4, share: 0.75, minBaseline: 6 };

const timeOf = (p) => Date.parse(p.createdAt);
const outletName = (p) => p.voice?.affiliation || p.voice?.name || null;

/**
 * The outlets with a lean that covered these posts, one entry per outlet,
 * in the order they first reported: [{ name, lean, at }]. With `headOf(post)`
 * each entry also carries the outlet's first headline and its link
 * ({ head, url }, never from Telegram), for the lean videos (src/lean-video.js).
 */
export function spectrumOf(posts, max = 24, headOf = null) {
  const seen = new Map();
  for (const p of [...posts].filter((x) => !Number.isNaN(timeOf(x))).sort((a, b) => timeOf(a) - timeOf(b))) {
    const lean = p.voice?.lean;
    const name = outletName(p);
    if (!name || !LEANS.includes(lean) || seen.has(name)) continue;
    const head = headOf && !p.telegram ? headOf(p) : '';
    seen.set(name, { name, lean, at: p.createdAt, ...(head ? { head, url: p.url || null } : {}) });
  }
  return [...seen.values()].slice(0, max);
}

/** How many outlets of a spectrum sit on each side: { left, centre, right, n }. */
export function sideCounts(spectrum = []) {
  const c = { left: 0, centre: 0, right: 0, n: 0 };
  for (const x of spectrum) {
    const s = SIDE[x.lean];
    if (!s) continue;
    c[s]++;
    c.n++;
  }
  return c;
}

/** The baseline: how many distinct outlets with a lean posted on each side (all of a segment's posts that day). */
export function baselineOf(posts) {
  return sideCounts(spectrumOf(posts, Infinity));
}

/**
 * 'left' or 'right' when a story is covered mostly from one side, else null.
 * Each side's count is divided by its share of the baseline, so a story
 * covered by 4 left-leaning outlets doesn't look one-sided only because we
 * follow more of them. With too small a baseline every side weighs the same.
 */
export function oneSideOf(counts, baseline = null, rules = ONE_SIDE) {
  if (!counts || counts.n < rules.minOutlets) return null;
  const even = !baseline || baseline.n < rules.minBaseline;
  const weight = (side) => {
    if (even) return 1;
    const share = baseline[side] / baseline.n;
    return 1 / Math.max(share, 1 / 6);
  };
  const w = { left: counts.left * weight('left'), centre: counts.centre * weight('centre'), right: counts.right * weight('right') };
  const total = w.left + w.centre + w.right;
  if (!total) return null;
  for (const side of ['left', 'right']) {
    if (w[side] / total >= rules.share && counts[side] >= Math.ceil(rules.minOutlets / 2)) return side;
  }
  return null;
}

/**
 * Which way a story or place tilts, -1 (all left-leaning outlets) to 1 (all
 * right-leaning), each side weighed against the baseline like oneSideOf; centre
 * outlets pull it toward 0. Drawn as the needle of a small dial (idea 5).
 */
export function tiltOf(counts, baseline = null, rules = ONE_SIDE) {
  if (!counts?.n) return 0;
  const even = !baseline || baseline.n < rules.minBaseline;
  const w = (side) => counts[side] * (even ? 1 : 1 / Math.max(baseline[side] / baseline.n, 1 / 6));
  const total = w('left') + w('centre') + w('right');
  return total ? Math.round(((w('right') - w('left')) / total) * 100) / 100 : 0;
}

/**
 * Everything the map needs for one story or place: the strip, the counts and
 * the flag. null when fewer than 2 outlets with a lean covered it (nothing to show).
 */
export function leanOf(posts, baseline = null, max = 24, headOf = null) {
  const spectrum = spectrumOf(posts, Infinity, headOf);
  if (spectrum.length < 2) return null;
  const counts = sideCounts(spectrum);
  return { spectrum: spectrum.slice(0, max), counts, oneSide: oneSideOf(counts, baseline), tilt: tiltOf(counts, baseline) };
}

/** Plain words for a flag: "Mostly left-leaning outlets". */
export function oneSideWords(side) {
  return side === 'left' ? 'Mostly left-leaning outlets' : side === 'right' ? 'Mostly right-leaning outlets' : '';
}

// Same story, different words (idea 3, 15 Dec 2026): the words and word pairs
// one side's outlets use in their headlines and the other side's don't
// ("Schumer shutdown" against "GOP shutdown"). Counting only, no AI.
// Shown only when each side has at least 2 outlets with a headline, and a
// word counts only when at least 2 of its side's outlets use it, so one
// outlet's wording is never presented as a side's.
const STOP = new Set(('a about after again against all also an and any are as at be because been before being between both but by can could did do does for from had has have he her his how i if in into is it its just more most no not of on or our out over she so some than that the their them then there these they this those to under up was we were what when which while who why will with would you ' +
  'says said say saying told report reports reported news live latest update breaking video watch new day week year today first last one two three after amid over set plans could may might').split(/\s+/));
const SPLIT = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
const keyOf = (w) => w.toLowerCase().replace(/['’]s$/, '').replace(/(?<=[a-z]{3})s$/, '');

/** Content words of a headline and the pairs of neighbouring ones: [{ key, text }]. */
export function termsOf(headline) {
  const raw = headline.match(SPLIT) || [];
  const content = (w) => Boolean(w) && !STOP.has(w.toLowerCase().replace(/['’]s$/, '')) && (w.length > 2 || /^[A-Z]{2}$/.test(w)) && !/^\d+$/.test(w);
  const out = new Map();
  raw.forEach((w, i) => {
    if (!content(w)) return;
    if (!out.has(keyOf(w))) out.set(keyOf(w), [w, i]);
    // pairs only of words that stand next to each other in the headline
    if (content(raw[i - 1])) out.set(`${keyOf(raw[i - 1])} ${keyOf(w)}`, [`${raw[i - 1]} ${w}`, i - 0.5]);
  });
  return [...out].map(([key, [text, at]]) => ({ key, text, at, pair: key.includes(' ') }));
}

export const FRAMING = { minOutlets: 2, minUses: 2, max: 4 };

/**
 * { left: { words, headline }, right: { words, headline }, both: [...] } or null.
 * `headlineOf(post)` gives a post's headline (src/live.js). Telegram posts are left out (its terms).
 */
export function framingOf(posts, headlineOf, rules = FRAMING) {
  const bySide = { left: new Map(), right: new Map() };
  for (const p of [...posts].sort((a, b) => timeOf(a) - timeOf(b))) {
    const side = SIDE[p.voice?.lean];
    const name = outletName(p);
    if (!name || p.telegram || !bySide[side] || bySide[side].has(name)) continue;
    const h = headlineOf(p);
    if (h && h.length >= 20) bySide[side].set(name, { headline: h, url: p.url || null, terms: termsOf(h) });
  }
  if (bySide.left.size < rules.minOutlets || bySide.right.size < rules.minOutlets) return null;
  const uses = (side) => {
    const m = new Map();
    for (const o of bySide[side].values()) for (const t of o.terms) {
      const u = m.get(t.key) || { ...t, n: 0, forms: new Map() };
      u.n++;
      u.at = Math.min(u.at, t.at);
      u.forms.set(t.text, (u.forms.get(t.text) || 0) + 1);
      m.set(t.key, u);
    }
    return m;
  };
  const U = { left: uses('left'), right: uses('right') };
  const pick = (side, other) => {
    const only = [...U[side].values()].filter((t) => t.n >= rules.minUses && !U[other].has(t.key))
      .sort((a, b) => b.n - a.n || b.pair - a.pair || a.at - b.at);
    const words = [];
    for (const t of only) {
      if (words.length >= rules.max) break;
      // no two chips share a word ("health care" and "care money" say the same thing)
      if (words.some((w) => w.key.split(' ').some((k) => t.key.split(' ').includes(k)))) continue;
      words.push(t);
    }
    const keys = new Set(words.map((w) => w.key));
    const best = [...bySide[side].entries()].map(([name, o]) => ({ name, ...o, hits: o.terms.filter((t) => keys.has(t.key)).length }))
      .sort((a, b) => b.hits - a.hits)[0];
    const text = (t) => [...t.forms].sort((a, b) => b[1] - a[1])[0][0];
    return { words: words.map(text), headline: best?.hits ? { text: best.headline, by: best.name, url: best.url } : null };
  };
  const left = pick('left', 'right'), right = pick('right', 'left');
  if (!left.words.length && !right.words.length) return null;
  const both = [...U.left.values()].filter((t) => U.right.has(t.key)).sort((a, b) => (b.n + U.right.get(b.key).n) - (a.n + U.right.get(a.key).n) || b.pair - a.pair)
    .reduce((acc, t) => (acc.length < 3 && !acc.some((w) => w.key.split(' ').some((k) => t.key.split(' ').includes(k))) ? [...acc, t] : acc), [])
    .map((t) => t.text);
  return { left, right, both };
}

/**
 * Today's split (idea 6, 15 Dec 2026): the day's stories with a lean, in three
 * piles: covered mostly by left-leaning outlets, by outlets on both sides
 * (at least one left and one right), and mostly by right-leaning outlets.
 * `stories` come biggest first; `card(story)` gives what the page shows.
 * null when every pile is empty.
 */
export function todaysSplit(stories, baseline, card, max = 3) {
  const out = { left: [], both: [], right: [] };
  for (const s of stories) {
    const l = leanOf(s.posts, baseline);
    if (!l) continue;
    const pile = l.oneSide || (l.counts.left && l.counts.right ? 'both' : null);
    if (!pile || out[pile].length >= max) continue;
    out[pile].push({ ...card(s), counts: l.counts });
  }
  return out.left.length || out.both.length || out.right.length ? out : null;
}
