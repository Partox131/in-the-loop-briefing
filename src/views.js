// The live map's views, built on our server (project review A1 step 4, 2 Dec 2026).
//
// Grouping a day of reports into stories took a phone about 3 seconds in one
// block before the map could appear. The server already has the posts, so
// server/views-run.js runs the very same code (makeLive in src/live.js) after
// each poll and writes views.json: every map view of every segment (the
// world, each region, each broad topic) for each time window, plus the day's
// tour. The page draws those at once and only adds the posts that reached it
// live since (makeLive's `loadViews`). If views.json is missing or old, the
// page builds the views itself as before.
//
// Runs in Node and in the browser.

export const VIEWS_VERSION = 1;
/** The map's time windows (the page's 1h / 6h / 24h buttons). */
export const WINDOWS = { '1h': 1, '6h': 6, '24h': 24 };
/** The segments, by their top node. */
export const SEGMENT_NODES = ['geopolitics', 'us-politics', 'ca-politics'];
/** How many tour stops are kept (the page asks for at most 40). */
export const TOUR_MAX = 40;
/** Older than this, the page builds its own views (the server polls every 3 minutes). */
export const VIEWS_MAX_AGE_MS = 15 * 60_000;

/** The window key ('1h') for a number of hours, or null. */
export const windowKey = (hours) => Object.keys(WINDOWS).find((k) => WINDOWS[k] === hours) || null;

/**
 * Every view of one segment, from a makeLive that has loaded its posts.
 * Returns { views: { world: packed, 'middle-east': packed, … }, tour: [...] }.
 * Most of a view (the feed, the summary, the alerts) is the same in every
 * window, so each is kept once: packed = { all: {…}, '1h': {…}, '6h': {…}, '24h': {…} }
 * (the window parts hold only what differs); viewOf() puts one back together.
 */
export function segmentViews(live, now) {
  const ids = new Set(['world', ...live.regions().map((r) => r.id), ...live.topics().map((t) => t.id)]);
  const views = {};
  for (const id of ids) {
    const byWindow = Object.entries(WINDOWS).map(([key, windowHours]) => [key, live.view({ now, windowHours, region: id })]);
    const packed = { all: {} };
    for (const [key] of byWindow) packed[key] = {};
    const fields = new Set(byWindow.flatMap(([, v]) => Object.keys(v)));
    for (const f of fields) {
      const texts = byWindow.map(([, v]) => JSON.stringify(v[f]));
      if (texts.every((t) => t === texts[0])) {
        if (texts[0] !== undefined) packed.all[f] = byWindow[0][1][f];
      } else for (const [key, v] of byWindow) if (v[f] !== undefined) packed[key][f] = v[f];
    }
    views[id] = packed;
  }
  return { views, tour: live.tour({ now, n: TOUR_MAX }) };
}

/** One view back from segmentViews' packed form: `region` ('world' or a node id) in window `key` ('1h'), or null. */
export function viewOf(seg, region, key) {
  const p = seg?.views?.[region];
  return p && p[key] ? { ...p.all, ...p[key] } : null;
}

/**
 * views.json: every segment's views at `now`. `makeLiveFor(node)` returns a
 * makeLive for a segment (the caller supplies the client, voices and news).
 * `reports`: an object to fill with each segment's outlets per story, for
 * reports.json (28 Dec 2026), which the page only loads when a story is opened.
 * `bigEvents`: src/big-events.js with its topic tree filled in; with it, each
 * segment also gets its big events (28 Dec 2026). Passed in, so phones never
 * load it. `kept`: what the run before kept of them ({ node: [...] }), replaced
 * here with what this run keeps.
 */
export async function buildViews({ makeLiveFor, now = new Date(), segments = SEGMENT_NODES, profiles = [], reports = null, bigEvents = null, kept = {} }) {
  // profiles: the snapshot's resolved voices ({handle, did}), so the page can follow them live.
  const doc = { version: VIEWS_VERSION, generatedAt: now.toISOString(), profiles, segments: {} };
  const stories = {};
  for (const node of segments) {
    const live = makeLiveFor(node);
    await live.load(now);
    doc.segments[node] = segmentViews(live, now);
    if (reports) reports[node] = live.reports({ now });
    if (bigEvents) stories[node] = live.stories({ now });
  }
  for (const node of Object.keys(stories)) {
    // The rest of the news on the same event sits in other segments (Congress on Cuba).
    const extra = Object.entries(stories).filter(([k]) => k !== node).flatMap(([, list]) => list);
    const events = bigEvents({ stories: stories[node], extra, node, now, previous: kept[node] || [] });
    kept[node] = events.map(({ event, known, broad }) => ({ event: { ...event, lines: event.lines.map(({ story: _s, ...l }) => l) }, known, broad }));
    if (!events.length) continue;
    doc.segments[node].events = events.map((e) => e.event);
    if (reports) for (const e of events) Object.assign(reports[node], e.reports);
  }
  return doc;
}

/** One segment's part of views.json, or null when the file is unusable or older than `maxAgeMs`. */
export function servedSegment(doc, node, now = new Date(), maxAgeMs = VIEWS_MAX_AGE_MS) {
  if (doc?.version !== VIEWS_VERSION || !doc.segments?.[node]?.views) return null;
  const at = Date.parse(doc.generatedAt);
  if (!(now - at <= maxAgeMs) || at - now > 5 * 60_000) return null;
  return { generatedAt: doc.generatedAt, ...doc.segments[node] };
}
