// Which automatic social post goes out next (6 Dec 2026: "come up with a
// system that diversifies everything, but at the same time it balances out ...
// if there's a lot of things happening in Iran, it doesn't need to necessarily
// push a Ukraine story ... it needs to be a hot or breaking news story").
//
// Plan: https://claude.ai/artifact/Cx57Gzt7TrmCdLcxtnPYUt
//
//   post score = news score × region factor × video type factor
//
//   news score         how big the story is: Breaking 50 / Hot 30, +3 an independent
//                      outlet (up to +20), +10 confirmed, −10 only claimed, −1 per
//                      10 minutes of age
//   region factor      a region's share of our posts in 24 hours against its share of
//                      the Hot and Breaking news (its fair share): below it up to ×1.2,
//                      above it down to ×0.5, ×0.9 more for the same region twice in a row
//   video type factor  story videos only: ×0.8 the same type as the last one, ×1.1 a
//                      type not used in 24 hours
//
// The highest post score goes out when a slot opens. The score only sets the order:
// it never stops a post (10 Dec 2026: "I don't want the score limit to block posting,
// only to dictate what has priority"). Breaking cards never wait for a score
// (src/auto-post.js). Rules only, no AI.
//
// Pure functions only: tested in test/post-score.test.js.

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Defaults (6 Dec 2026); the editor tunes them in Studio's Settings → Balance. */
export const BALANCE_DEFAULTS = {
  on: true,        // off: Hot cards first come, first served; story videos in format order (as before)
  strength: 2,     // how hard regions are pushed toward their fair share: 1 gentle, 2 normal, 3 strong
};
/** Lowest and highest region factor for each strength. */
const RANGE = { 1: [0.75, 1.1], 2: [0.5, 1.2], 3: [0.35, 1.35] };

const int = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
export function cleanBalance(o = {}) {
  const d = BALANCE_DEFAULTS;
  return { on: typeof o.on === 'boolean' ? o.on : d.on, strength: int(o.strength, 1, 3, d.strength) };
}

const round = (x) => Math.round(x * 100) / 100;

/**
 * How big a story is, out of 100.
 * @param {{kind: 'breaking'|'hot', outlets?: number, status?: string, at?: number}} s
 *   kind and independent outlets from the alert; status of its storyline
 *   (corroborated | claimed | ...); `at` (ms) is when its age counts from
 */
export function newsScore(s, now) {
  const parts = {
    kind: s.kind === 'breaking' ? 50 : 30,
    outlets: Math.min(20, 3 * Math.max(0, Number(s.outlets) || 0)),
    status: s.status === 'corroborated' ? 10 : s.status === 'claimed' ? -10 : 0,
    age: Number.isFinite(s.at) ? -Math.floor(Math.max(0, now - s.at) / (10 * MIN)) : 0,
  };
  return { score: Math.max(0, parts.kind + parts.outlets + parts.status + parts.age), parts };
}

/**
 * Each region's fair share: its share of the Hot and Breaking stories seen in the last 24 hours.
 * @param {{area: string, firstAt: number}[]} stories
 */
export function fairShares(stories, now) {
  const recent = stories.filter((s) => s.area && now - s.firstAt <= 24 * HOUR);
  const out = {};
  for (const s of recent) out[s.area] = (out[s.area] || 0) + 1 / recent.length;
  return out;
}

/**
 * How far a region is pushed up or down.
 * @param {string} area
 * @param {{fair: object, posted: {area: string, at: number}[], strength?: number}} o
 *   posted: our automatic posts (cards and videos) of the last 24 hours, newest last
 */
export function regionFactor(area, { fair = {}, posted = [], strength = 2 }, now) {
  const recent = posted.filter((p) => p.area && now - p.at <= 24 * HOUR);
  if (!area || !recent.length) return 1;
  const share = recent.filter((p) => p.area === area).length / recent.length;
  const [lo, hi] = RANGE[strength] || RANGE[2];
  let f = Math.min(hi, Math.max(lo, ((fair[area] || 0) + 0.05) / (share + 0.05)));
  const last = recent.reduce((a, b) => (b.at >= a.at ? b : a));
  if (last.area === area) f *= 0.9;
  return round(f);
}

/**
 * Story videos only: a different type than last time.
 * @param {string} format  claim | first | update
 * @param {{format: string, at: number}[]} videos  story videos of the last 24 hours
 */
export function formatFactor(format, videos, now) {
  const recent = videos.filter((v) => v.format && now - v.at <= 24 * HOUR);
  if (!recent.length) return 1;
  const last = recent.reduce((a, b) => (b.at >= a.at ? b : a));
  if (last.format === format) return 0.8;
  if (!recent.some((v) => v.format === format)) return 1.1;
  return 1;
}

/**
 * The post score of one candidate, with its parts for Studio.
 * @param {object} c  { kind, outlets, status, at, area, format? }
 * @param {object} ctx { fair, posted, videos, strength }
 */
export function postScore(c, ctx, now) {
  const news = newsScore(c, now);
  const region = regionFactor(c.area, ctx, now);
  const type = c.format ? formatFactor(c.format, ctx.videos || [], now) : 1;
  return { score: Math.round(news.score * region * type), news: news.score, parts: news.parts, region, type };
}

/**
 * The best candidate, however low its score (no minimum since 10 Dec 2026), and every candidate scored (best first).
 * @returns {{best: object|null, scored: {c, s}[]}}  best is null only when there are no candidates
 */
export function rank(candidates, ctx, now) {
  const scored = candidates.map((c) => ({ c, s: postScore(c, ctx, now) })).sort((a, b) => b.s.score - a.s.score || b.s.news - a.s.news);
  const best = scored[0] || null;
  return { best, scored };
}

/** One line for Studio: "58 = news 48 × region 1.2". */
export const explain = (s) => `${s.score} = news ${s.news}${s.region !== 1 ? ` × region ${s.region}` : ''}${s.type !== 1 ? ` × type ${s.type}` : ''}`;
