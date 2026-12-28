// Who reported a story, in what order, and what each of them says (the story
// panel's "Who reported" and "Who's saying what", 28 Dec 2026). The outlets
// come from outletsOf in src/live.js; the map loads them from the server's
// reports.json only when a story is opened, so views.json stays small.
//
// Runs in Node and in the browser. No AI: plain rules on times and words.

const HOUR = 3_600_000;
export const REPORTS_VERSION = 1;
/** A few reports this long before everyone else's are an earlier event the grouping swept in. */
export const STRAY_GAP_HOURS = 6;
/** …but only when they are at most this share of the story. */
export const STRAY_SHARE = 0.1;

const at = (x) => Date.parse(x.createdAt || x.at);

/**
 * When a story's own reports start: `{ at, first }`, the time (ms) and the post.
 * On 27 Dec 2026 the strikes on Beirut at 6:34 PM were "first reported" at
 * 4:59 AM, by one post about something else.
 */
export function storyStart(posts) {
  const byTime = posts.filter((p) => !Number.isNaN(at(p))).sort((a, b) => at(a) - at(b));
  let from = 0;
  for (let i = Math.floor(byTime.length * STRAY_SHARE); i > 0; i--) {
    if (at(byTime[i]) - at(byTime[i - 1]) >= STRAY_GAP_HOURS * HOUR) { from = i; break; }
  }
  return byTime.length ? { at: at(byTime[from]), first: byTime[from] } : { at: NaN, first: null };
}

/** An outlet's own first report on the story (a stray one only when it has no other). */
export const firstReport = (o) => o.reports.find((r) => !r.early) || o.reports[0];

/**
 * Who was first among the outlets we follow: `{ any, independent }`, each
 * `{ outlet, report }` or null. Independent: a source that can confirm a story.
 */
export function firstsOf(outlets = []) {
  const all = outlets.flatMap((outlet) => outlet.reports.filter((r) => !r.early).map((report) => ({ outlet, report })))
    .sort((a, b) => at(a.report) - at(b.report));
  return { any: all[0] || null, independent: all.find((x) => x.report.kind === 'source') || null };
}

const NOT_RE = /\b(?:not?|never|den(?:y|ies|ied)|without|unaware|rejects?|rejected|refutes?|refuted)\b|n['’]t\b/i;
const wordsOf = (t) => new Set(t.toLowerCase().replace(/['’]s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3));
const numbersOf = (t) => (t.match(/\d[\d,.]*/g) || []).map((x) => x.replace(/[,.]+$/, '')).sort().join(' ');
/** Two headlines that say the same thing in nearly the same words: never a denial with a claim, or two different numbers. */
export function sameWords(a, b) {
  if (NOT_RE.test(a) !== NOT_RE.test(b) || numbersOf(a) !== numbersOf(b)) return false;
  const A = wordsOf(a), B = wordsOf(b);
  const n = [...A].filter((w) => B.has(w)).length;
  return n >= 4 && n / Math.max(A.size, B.size) >= 0.6;
}

/**
 * "Who's saying what": the reports in order, one step each. A headline another
 * outlet already had joins that step (`also`), an outlet's further Telegram
 * posts join its first, and two turns are marked: the second independent
 * source, and when sources began to disagree (from the stored timeline).
 */
export function stepsOf(outlets = [], events = []) {
  const { any } = firstsOf(outlets);
  const all = outlets.flatMap((o) => o.reports.filter((r) => !r.early).map((r) => ({ ...r, by: o.name })))
    .sort((a, b) => at(a) - at(b));
  const { independent } = firstsOf(outlets);
  const steps = [];
  for (const r of all) {
    const side = r.side ? [{ code: r.side, ...(r.says ? { says: r.says } : {}) }] : [];
    const again = r.telegram && steps.find((x) => x.telegram && x.by === r.by);
    if (again) {
      again.posts += 1;
      if (side.length && !again.sides.some((x) => x.code === r.side)) again.sides.push(...side);
      continue;
    }
    const like = !r.telegram && r.text && steps.find((x) => !x.telegram && x.text && sameWords(x.text, r.text));
    if (like) {
      if (like.by !== r.by && !like.also.some((x) => x.by === r.by)) like.also.push({ by: r.by, url: r.url, at: r.at });
      continue;
    }
    steps.push({ at: r.at, by: r.by, url: r.url, text: r.text || '', telegram: Boolean(r.telegram), posts: 1, sides: side, also: [], first: r.url === any?.report.url && r.by === any?.outlet.name, firstIndependent: r.url === independent?.report.url && r.by === independent?.outlet.name });
  }
  // Two outlets of one state, or a reprint of agency copy, are one source (`as`).
  const seen = new Set();
  for (const r of all) {
    if (r.kind !== 'source') continue;
    seen.add(r.as || r.by);
    if (seen.size === 2) { steps.push({ turn: 'corroborated', at: r.at }); break; }
  }
  const start = any ? at(any.report) : NaN;
  const dis = events.find((e) => e.kind === 'status' && e.to === 'disputed' && at(e) >= start);
  if (dis) steps.push({ turn: 'disputed', at: dis.at });
  return steps.sort((a, b) => at(a) - at(b) || Boolean(a.turn) - Boolean(b.turn));
}

/**
 * The outlets in a stored storyline's timeline (stories.json), for a story
 * that is no longer among the day's: only its key moments, not every report.
 */
export function outletsOfEvents(events = []) {
  const kinds = { witness: 'source', claim: 'claim', first: 'other' };
  const rows = new Map();
  const seen = new Map();
  for (const e of [...events].sort((a, b) => at(a) - at(b))) {
    if (!kinds[e.kind] || !e.by || !e.url) continue;
    const had = seen.get(`${e.by}|${e.url}`);
    if (had) { // the first report is stored again as a claim or an independent report
      if (had.kind === 'other') had.kind = kinds[e.kind];
      if (e.side && !had.side) had.side = e.side;
      continue;
    }
    const r = { at: e.at, url: e.url, kind: kinds[e.kind], text: e.text || '', ...(e.side ? { side: e.side } : {}), ...(e.telegram || /\/\/t\.me\//.test(e.url) ? { telegram: true } : {}) };
    seen.set(`${e.by}|${e.url}`, r);
    if (!rows.has(e.by)) rows.set(e.by, { name: e.by, kind: r.kind, reports: [] });
    rows.get(e.by).reports.push(r);
  }
  for (const o of rows.values()) o.kind = ['source', 'claim', 'other'].find((k) => o.reports.some((r) => r.kind === k));
  return [...rows.values()];
}
