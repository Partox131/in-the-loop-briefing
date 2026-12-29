// The Today page (29 Dec 2026): what is happening now, before the map.
//
// The home page asked readers to pick a region before it told them any news:
// on the day the US struck Cuba it showed "Latin America, quieter than usual".
// This turns views.json (src/views.js), which the server already writes for the
// map, into one page of news for all three segments:
//
//   lead      the biggest open event (src/big-events.js) by its name, with its
//             first report, the day so far and what is new since the reader's
//             last look; with no event, the top story.
//   stories   every segment's biggest stories ranked together: Breaking, then
//             Hot, then by independent sources, then newest. The lead event's
//             own stories are left out, in every segment. Five show, up to 15
//             more on request.
//   regions   how much each region and segment is reporting, as a way in to the map.
//
// Rules only, no AI. It reads what the map reads, so a story's status and
// source count are the same on both. Runs in Node and in the browser.

import { storyFacts } from './live.js?v=534c7b017b';
import { viewOf } from './views.js?v=534c7b017b';

/** Segment keys as the map's address spells them ('' is Geopolitics), by their top node. */
export const TODAY_SEGMENTS = [
  { node: 'geopolitics', key: '', label: 'Geopolitics' },
  { node: 'us-politics', key: 'us', label: 'US politics' },
  { node: 'ca-politics', key: 'ca', label: 'Canadian politics' },
];
export const TODAY = { stories: 5, more: 15, steps: 5, minStories: 3, refreshMinutes: 10 };

const CONFIRMED = new Set(['corroborated', 'official', 'disputed']);
const time = (iso) => Date.parse(iso) || 0;
const independentOf = (x) => (x?.tally || []).filter((k) => k.kind === 'source').length;

/** A link to the live map: `index.html?segment=us&view=washington&area=courts`, keeping demo mode. */
function mapHref({ key = '', view = null, area = null, demo = false }) {
  const q = [key && `segment=${key}`, view && `view=${encodeURIComponent(view)}`, area && `area=${encodeURIComponent(area)}`, demo && 'demo=1'].filter(Boolean);
  return `index.html${q.length ? `?${q.join('&')}` : ''}`;
}

/**
 * Where each place of a segment is drawn: Map of place id -> { view, region,
 * regionId, lon, lat }. A place can sit on a region's map and on a topic's; the
 * topic's, the closer one, wins.
 */
export function placeIndex(seg) {
  const out = new Map();
  const depth = new Map();
  for (const id of Object.keys(seg?.views || {})) {
    if (id === 'world') continue;
    const v = viewOf(seg, id, '6h');
    const trail = v?.trail || [];
    for (const a of v?.areas || []) {
      if ((depth.get(a.id) ?? -1) >= trail.length) continue;
      depth.set(a.id, trail.length);
      out.set(a.id, { view: id, region: trail[0]?.label || null, regionId: trail[0]?.id || null, lon: a.place?.lon ?? null, lat: a.place?.lat ?? null });
    }
  }
  return out;
}

/** The lead posts of a segment's Breaking and Hot stories: Map of uri -> 'breaking' | 'hot'. */
function alertsOf(seg) {
  const w = viewOf(seg, 'world', '6h') || {};
  const out = new Map();
  for (const [kind, list] of [['hot', w.hot], ['breaking', w.breaking]]) for (const a of list || []) for (const uri of [a.id, ...(a.uris || [])]) out.set(uri, kind);
  return out;
}

/**
 * Every segment's biggest stories (its tour) as one ranked list. Each story:
 * { segment, headline, url, uri, place, placeId, region, regionId, view, status,
 * line, independent, alert, firstSeen, lastSeen, tally }.
 */
export function rankStories(doc) {
  const seen = new Set();
  const all = [];
  for (const { node, key, label } of TODAY_SEGMENTS) {
    const seg = doc?.segments?.[node];
    if (!seg) continue;
    const places = placeIndex(seg);
    const alerts = alertsOf(seg);
    for (const s of seg.tour || []) {
      const id = s.uri || s.headline;
      if (!s.headline || seen.has(id)) continue;
      seen.add(id);
      const at = places.get(s.place?.id) || {};
      const facts = storyFacts(s);
      // US and Canadian politics are their own sections: "Congress, US politics", not "Congress, Washington".
      const region = key ? label : at.region || null;
      all.push({
        segment: key, headline: s.headline, url: s.url || null, uri: s.uri || null,
        place: s.place?.label || null, placeId: s.place?.id || null, region, regionId: at.regionId || null, view: at.view || null,
        lon: at.lon ?? null, lat: at.lat ?? null,
        status: s.status || null, line: facts.line, independent: facts.independent, alert: alerts.get(s.uri) || null,
        firstSeen: s.firstSeen || null, lastSeen: s.lastSeen || null, tally: s.tally || [],
      });
    }
  }
  const alertRank = { breaking: 2, hot: 1 };
  return all.sort((a, b) => (alertRank[b.alert] || 0) - (alertRank[a.alert] || 0) || b.independent - a.independent || time(b.lastSeen) - time(a.lastSeen));
}

/**
 * Reports in the last 6 hours: each Geopolitics region, and US and Canadian
 * politics as a whole, busiest first (`sort: false` keeps the site's own order).
 * `show` is the page's filter value for it: a region id, 'us' or 'ca'.
 */
export function regionCounts(doc, { demo = false, sort = true } = {}) {
  const out = [];
  for (const { node, key, label } of TODAY_SEGMENTS) {
    const areas = viewOf(doc?.segments?.[node], 'world', '6h')?.areas || [];
    if (!key) for (const a of areas) out.push({ id: a.id, show: a.id, label: a.label, count: a.count || 0, href: mapHref({ view: a.id, demo }) });
    else if (areas.length) out.push({ id: node, show: key, label, count: areas.reduce((n, a) => n + (a.count || 0), 0), href: mapHref({ key, demo }) });
  }
  return sort ? out.sort((a, b) => b.count - a.count) : out;
}

/** Whether something in segment `segment` and region `regionId` passes the page's filter (`show`: '' for everything). */
const shown = (show, segment, regionId) => !show || (segment ? segment === show : regionId === show);

/** The biggest open event of any segment that passes the filter, with the segment it is in; null when there is none. */
function biggestEvent(doc, show) {
  let best = null;
  for (const { node, key, label } of TODAY_SEGMENTS) for (const e of doc?.segments?.[node]?.events || []) {
    if (!e?.lines?.length || !e.name) continue;
    if (show && !shown(show, key, placeIndex(doc.segments[node]).get(e.id)?.regionId)) continue;
    if (!best || (e.sources || 0) > (best.event.sources || 0)) best = { event: e, node, key, label };
  }
  return best;
}

const groupLabel = { us: 'In the US', world: 'Abroad' };

function eventLead({ event, node, key, label }, doc, { since, demo }) {
  const at = placeIndex(doc.segments[node]).get(event.id) || {};
  // Lines come newest first; the last is the first report.
  const first = event.lines.at(-1);
  const card = first.story || { status: first.status, tally: Array.from({ length: first.independent || 0 }, () => ({ kind: 'source' })) };
  const facts = storyFacts(card);
  const happened = event.lines.filter((l) => l !== first && l.key && l.group === 'place').sort((a, b) => time(a.at) - time(b.at));
  const steps = [first, ...happened.slice(-(TODAY.steps - 1))].map((l) => ({ at: l.at, headline: l.headline, url: l.url || null, isNew: Boolean(since) && time(l.at) > time(since) }));
  const elsewhere = Object.entries(groupLabel).flatMap(([group, label]) => {
    const best = event.lines.filter((l) => l !== first && l.group === group).sort((a, b) => (b.independent || 0) - (a.independent || 0) || time(b.at) - time(a.at))[0];
    return best ? [{ label, headline: best.headline, url: best.url || null, independent: best.independent || 0, status: best.status || null }] : [];
  });
  return {
    kind: 'event', title: event.name, place: event.label, placeId: event.id, region: key ? label : at.region || null, regionId: at.regionId || null, segment: key,
    lon: at.lon ?? null, lat: at.lat ?? null,
    since: event.since, posts: event.posts || 0, sources: event.sources || 0,
    first: { headline: first.headline, url: first.url || null, names: first.names || [] },
    status: card.status || null, line: facts.line, tally: card.tally || [],
    steps, elsewhere,
    newCount: since ? event.lines.filter((l) => time(l.at) > time(since)).length : 0,
    href: mapHref({ key, view: at.view, area: event.id, demo }),
  };
}

const storyHref = (s, demo) => mapHref({ key: s.segment, view: s.view, area: s.view ? s.placeId : null, demo });

/**
 * The Today page's content from views.json, or null when the file can't be used.
 * @param {object} doc              views.json
 * @param {object} o
 * @param {Date}   o.now
 * @param {string} [o.since]        when this reader last looked (ISO), for "new"
 * @param {boolean} [o.demo]        keep ?demo=1 on links
 * @param {string} [o.show]         only one region ('middle-east') or segment ('us', 'ca'); '' for everything
 * @returns {{ generatedAt, show, lead, stories, more, regions, filters } | null} `lead` is null when the filter leaves nothing
 */
export function todayModel(doc, { now = new Date(), since = null, demo = false, show = '' } = {}) {
  const every = rankStories(doc);
  if (!every.length) return null;
  const filters = regionCounts(doc, { demo, sort: false }).map(({ show: value, label }) => ({ show: value, label }));
  if (show && !filters.some((f) => f.show === show)) show = '';
  const ranked = every.filter((s) => shown(show, s.segment, s.regionId));
  const base = { generatedAt: doc.generatedAt || now.toISOString(), show, regions: regionCounts(doc, { demo }), filters };
  if (!ranked.length) return { ...base, lead: null, stories: [], more: [] };
  const big = biggestEvent(doc, show);
  let lead, rest;
  if (big) {
    lead = eventLead(big, doc, { since, demo });
    const own = new Set(big.event.lines.map((l) => l.story?.uri).filter(Boolean));
    rest = ranked.filter((s) => !own.has(s.uri) && !(s.segment === big.key && s.placeId === big.event.id));
  } else {
    const [top, ...others] = ranked;
    lead = {
      kind: 'story', title: top.headline, place: top.place, placeId: top.placeId, region: top.region, regionId: top.regionId, segment: top.segment,
      lon: top.lon, lat: top.lat,
      since: top.firstSeen, status: top.status, line: top.line, tally: top.tally, alert: top.alert,
      first: { headline: top.headline, url: top.url, names: [] }, steps: [], elsewhere: [], newCount: 0,
      href: storyHref(top, demo),
    };
    rest = others;
  }
  // A side's claim nobody else reports stays off the home page while there is confirmed news to show.
  const solid = rest.filter((s) => s.independent >= 2 || CONFIRMED.has(s.status));
  const list = solid.length >= TODAY.minStories ? solid : rest;
  const stories = list.map((s) => ({ ...s, href: storyHref(s, demo), isNew: Boolean(since) && time(s.firstSeen) > time(since) }));
  return { ...base, lead, stories: stories.slice(0, TODAY.stories), more: stories.slice(TODAY.stories, TODAY.stories + TODAY.more) };
}

/**
 * When this reader last looked, and what to keep for next time. `prev` is what
 * the browser kept ({ seen, since }). The baseline moves on only when the last
 * visit is more than 10 minutes old, so a refresh doesn't wipe what was new.
 */
export function baselineOf(prev, now = new Date(), rules = TODAY) {
  const seen = time(prev?.seen);
  const iso = now.toISOString();
  if (!seen) return { since: null, store: { seen: iso, since: null } };
  const moved = now - seen > rules.refreshMinutes * 60_000;
  const since = moved ? new Date(seen).toISOString() : prev.since || null;
  return { since, store: { seen: moved ? iso : prev.seen, since } };
}
