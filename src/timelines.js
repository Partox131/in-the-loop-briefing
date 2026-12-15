// The Timelines section (docs/design/timelines.md, "How it fits together";
// 4 Dec 2026): a section of its own, grouped by region, with one page
// per story in chapters (How it started, Turning points, Where it stands) and,
// for the stories that have one, the story played on the map.
//
// The text comes from the hand-written background notes (backgrounders.json,
// one "conflict" per story). The played stories' scripts are in
// src/timeline-scripts.js, which only the player and the page builder load:
// this module stays small, so the live map can use it.

// Off until the editor has read the three story scripts and each moment has been
// checked against its source (4 Dec 2026: "build now, go live after
// your read"). While off, build-site.js writes no Timelines pages and nothing
// links to them. ITL_TIMELINES=1 turns them on for a local preview build.
export const TIMELINES_LIVE = true;
export const timelinesOn = () => TIMELINES_LIVE || globalThis.process?.env?.ITL_TIMELINES === '1';

/** The stories, in the order the section lists them. `recap` names a played story's script. */
export const TIMELINES = [
  { slug: 'iran-war', conflict: 'iran-war', region: 'middle-east', recap: 'iran', map: 'me' },
  { slug: 'israel-gaza-lebanon', conflict: 'israel-gaza-lebanon', region: 'middle-east', recap: 'levant', map: 'lv' },
  { slug: 'russia-ukraine-war', conflict: 'ukraine-war', region: 'eastern-europe', recap: 'ukraine', map: 'ee' },
  { slug: 'nato-eastern-flank', conflict: 'nato-east', region: 'eastern-europe' },
  { slug: 'china-taiwan', conflict: 'taiwan', region: 'east-asia' },
  { slug: 'south-china-sea', conflict: 'south-china-sea', region: 'east-asia' },
];

export const TIMELINE_REGIONS = [
  ['middle-east', 'Middle East'],
  ['eastern-europe', 'Eastern Europe'],
  ['east-asia', 'East Asia'],
  ['latin-america', 'Latin America'],
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "28 Feb 2026", "Mar 2014" or "2025", for the full or partial dates the notes use. */
export function dateLabel(iso, { year = true } = {}) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y) return '';
  if (!m) return String(y);
  const mon = MONTHS[m - 1];
  if (!d) return `${mon} ${y}`;
  return year ? `${d} ${mon} ${y}` : `${d} ${mon}`;
}

/** Day number of `now` in a story that started on `since` (day 1 is the first day). */
export function dayCount(since, now = new Date()) {
  const start = Date.parse(`${since}T00:00:00Z`);
  if (!Number.isFinite(start)) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.floor((today - start) / 864e5) + 1;
}

/** "Day 280 · since 28 Feb 2026", or the note's own words for stories with no Day 1. */
export function dayLine(c, now = new Date()) {
  if (!c.since) return c.sinceText || '';
  return `Day ${dayCount(c.since, now).toLocaleString('en')} · since ${dateLabel(c.since)}`;
}

/** The conflict (backgrounders.json) a timeline tells, or null. */
export function conflictOf(bg, t) {
  return bg?.regions?.[t.region]?.conflicts?.find((c) => c.id === t.conflict) || null;
}

/** "3 min" for a played story's length in seconds. */
export const minutes = (s) => `${Math.max(1, Math.round(s / 60))} min`;

/**
 * What the section and the live map's way in show for each story: title, day
 * line, the latest hand-written turning point and, for played stories, how
 * many moments and how long. `recaps` maps a recap key to its script (optional:
 * without it, played stories still say they can be played).
 */
export function timelineCards(bg, { now = new Date(), recaps = {} } = {}) {
  return TIMELINES.map((t) => {
    const c = conflictOf(bg, t);
    if (!c) return null;
    const last = c.timeline?.[c.timeline.length - 1] || null;
    const r = t.recap ? recaps[t.recap] : null;
    return {
      slug: t.slug,
      region: t.region,
      title: c.title,
      since: c.since || null,
      sinceText: c.sinceText || '',
      day: dayLine(c, now),
      last: last ? { date: last.date, text: last.text } : null,
      play: Boolean(t.recap),
      moments: r ? r.ALL.length : (c.timeline?.length || 0),
      length: r ? minutes(r.ALL.reduce((s, m) => s + m.dur, 0)) : '',
    };
  }).filter(Boolean);
}
