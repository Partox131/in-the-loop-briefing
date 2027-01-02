// The Today page (29 Dec 2026): what is happening now, before the map.
//
// The home page asked readers to pick a region before it told them any news:
// on the day the US struck Cuba it showed "Latin America, quieter than usual".
// This turns views.json (src/views.js), which the server already writes for the
// map, into one page of news for all three segments:
//
//   breaking  Breaking news from anywhere else, above a big event.
//   lead      the biggest open event (src/big-events.js) by its name, with its
//             first report, its latest developments (every new one since the
//             reader's last look, up to 6) and the day so far; with no event,
//             the top story.
//   stories   every segment's biggest stories ranked together: Breaking, then
//             Hot, then by independent sources, then newest. The lead event's
//             own stories are left out, in every segment, and so are market
//             moves and round-ups. Five show, up to 15 more on request.
//   regions   how much each region and segment is reporting, as a way in to the map.
//
// Rules only, no AI. It reads what the map reads, so a story's status and
// source count are the same on both. Runs in Node and in the browser.

import { cleanHeadline, isAboutEvent, isExplainer, storyFacts } from './live.js?v=fd7683f583';
import { viewOf } from './views.js?v=fd7683f583';

/** Segment keys as the map's address spells them ('' is Geopolitics), by their top node. */
export const TODAY_SEGMENTS = [
  { node: 'geopolitics', key: '', label: 'Geopolitics' },
  { node: 'us-politics', key: 'us', label: 'US politics' },
  { node: 'ca-politics', key: 'ca', label: 'Canadian politics' },
];
export const TODAY = { stories: 5, more: 15, steps: 5, minStories: 3, latest: 3, latestNew: 6, breaking: 3, refreshMinutes: 10, staleMinutes: 2 };

// Prices going up or down: "Gold edges higher", "Seoul shares open higher". An oil depot on fire is not one.
const MARKET_RE = /^(?:[\p{L}.&]+ )?(?:gold|silver|oil|crude|brent|bitcoin|dollar|stocks?|shares|equities|wall street|futures|bonds?|treasur(?:y|ies)|yen|markets?)(?: (?:prices?|futures|yields?|markets?|stocks?|shares))? (?:edge|rise|rose|fall|fell|slip|gain|climb|drop|jump|slide|surge|tumble|plunge|rally|rallie|dip|steady|steadie|stall|hit|hover|open|close|end|finish|trade)(?:s|d|ed|ped)?\b/iu;
// A question or an explainer this well covered is the news all the same.
const WELL_COVERED = 5;

/** Whether a ranked story is news for this page: not a market move, a round-up or question, or a line with no words. */
function isNews(s) {
  if (s.alert) return true;
  // A docket number ("26A785") says nothing; "Gaza death toll hits 75,000" does.
  if (s.headline.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)).length < 3 || MARKET_RE.test(s.headline)) return false;
  return s.independent >= WELL_COVERED || !(isExplainer(s.headline) || /\?$/.test(s.headline));
}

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

/** A segment's Breaking and Hot stories by each of their posts: Map of uri -> { kind, headline }. */
function alertsOf(seg) {
  const w = viewOf(seg, 'world', '6h') || {};
  const out = new Map();
  for (const [kind, list] of [['hot', w.hot], ['breaking', w.breaking]]) for (const a of list || []) for (const uri of [a.id, ...(a.uris || [])]) out.set(uri, { kind, headline: a.headline });
  return out;
}

/**
 * Every segment's biggest stories (its tour, and Breaking news the tour's one
 * story per place left out) as one ranked list. Headlines are the clean ones
 * where there are any: the story's, its alert's, or its own without the
 * "BREAKING:" and the outlet's name. Each story:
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
    const tour = seg.tour || [];
    const inTour = new Set(tour.map((s) => s.uri));
    const missed = (viewOf(seg, 'world', '6h')?.breaking || []).filter((a) => ![a.id, ...(a.uris || [])].some((uri) => inTour.has(uri)))
      .map((a) => ({ ...a, uri: a.id, place: a.topicId ? { id: a.topicId, label: a.topicLabel } : null, lastSeen: a.story?.lastSeen || a.firstSeen, areaRegion: a.region }));
    for (const s of [...tour, ...missed]) {
      const id = s.uri || s.headline;
      if (!s.headline || seen.has(id)) continue;
      seen.add(id);
      const at = places.get(s.place?.id) || {};
      const facts = storyFacts(s);
      // US and Canadian politics are their own sections: "Congress, US politics", not "Congress, Washington".
      const region = key ? label : at.region || null;
      const alert = alerts.get(s.uri);
      all.push({
        segment: key, headline: s.cleanHeadline || alert?.headline || cleanHeadline(s.headline), url: s.url || null, uri: s.uri || null,
        place: s.place?.label || null, placeId: s.place?.id || null, region, regionId: at.regionId || s.areaRegion || null, view: at.view || null,
        lon: at.lon ?? null, lat: at.lat ?? null,
        status: s.status || null, line: facts.line, independent: facts.independent, alert: alert?.kind || null,
        firstSeen: s.firstSeen || null, lastSeen: s.lastSeen || null, tally: s.tally || [],
      });
    }
  }
  const alertRank = { breaking: 2, hot: 1 };
  return all.sort((a, b) => (alertRank[b.alert] || 0) - (alertRank[a.alert] || 0) || b.independent - a.independent || time(b.lastSeen) - time(a.lastSeen));
}

/**
 * Reports in the last 6 hours: each Geopolitics region, and US and Canadian
 * politics as a whole, busiest first (`sort: false`: the site's own order,
 * which is the order the segment's views are written in).
 * `show` is the page's filter value for it: a region id, 'us' or 'ca'.
 */
export function regionCounts(doc, { demo = false, sort = true } = {}) {
  const out = [];
  for (const { node, key, label } of TODAY_SEGMENTS) {
    const seg = doc?.segments?.[node];
    const order = Object.keys(seg?.views || {});
    // The world view lists its regions busiest first.
    const areas = [...(viewOf(seg, 'world', '6h')?.areas || [])].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    if (!key) for (const a of areas) out.push({ id: a.id, show: a.id, label: a.label, count: a.count || 0, href: mapHref({ view: a.id, demo }) });
    else if (areas.length) out.push({ id: node, show: key, label, count: areas.reduce((n, a) => n + (a.count || 0), 0), href: mapHref({ key, demo }) });
  }
  return sort ? out.sort((a, b) => b.count - a.count) : out;
}

/** Whether something in segment `segment` and region `regionId` passes the page's filter (`show`: '' for everything). */
const shown = (show, segment, regionId) => !show || (segment ? segment === show : regionId === show);

/** The event to lead with: a sudden one in its first day, else the biggest open event of any segment that passes the filter, with the segment it is in; null when there is none. */
function biggestEvent(doc, show) {
  let best = null;
  for (const { node, key, label } of TODAY_SEGMENTS) for (const e of doc?.segments?.[node]?.events || []) {
    if (!e?.lines?.length || !e.name) continue;
    if (show && !shown(show, key, placeIndex(doc.segments[node]).get(e.id)?.regionId)) continue;
    const more = Number(Boolean(e.surge)) - Number(Boolean(best?.event.surge)) || (e.sources || 0) - (best?.event.sources || 0);
    if (!best || more > 0) best = { event: e, node, key, label };
  }
  return best;
}

function eventLead({ event, node, key, label }, doc, { since, demo }) {
  const at = placeIndex(doc.segments[node]).get(event.id) || {};
  // Lines come newest first; the last is the first report.
  const first = event.lines.at(-1);
  const card = first.story || { status: first.status, tally: Array.from({ length: first.independent || 0 }, () => ({ kind: 'source' })) };
  const facts = storyFacts(card);
  const isNew = (l) => Boolean(since) && time(l.at) > time(since);
  const newCount = event.lines.filter(isNew).length;
  // The same first three as the map's event page; a returning reader gets every new one, up to six.
  const newest = event.lines.filter((l) => l !== first).slice(0, Math.max(TODAY.latest, Math.min(newCount, TODAY.latestNew)));
  const latest = newest.map((l) => ({ at: l.at, headline: l.headline, url: l.url || null, independent: l.independent || 0, names: l.names || [], isNew: isNew(l) }));
  const happened = event.lines.filter((l) => l !== first && !newest.includes(l) && l.key && l.group === 'place').sort((a, b) => time(a.at) - time(b.at));
  const steps = [first, ...happened.slice(-(TODAY.steps - 1))].map((l) => ({ at: l.at, headline: l.headline, url: l.url || null, isNew: isNew(l) }));
  return {
    kind: 'event', title: event.name, place: event.label, placeId: event.id, region: key ? label : at.region || null, regionId: at.regionId || null, segment: key,
    lon: at.lon ?? null, lat: at.lat ?? null,
    // The first report's own time, as on the map's event page and in the day so far (event.since is when it took off).
    since: first.at || event.since, posts: event.posts || 0, sources: event.sources || 0,
    first: { headline: first.headline, url: first.url || null, names: first.names || [] },
    status: card.status || null, line: facts.line, tally: card.tally || [],
    latest, steps, newCount,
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
 * @returns {{ generatedAt, show, breaking, lead, stories, more, regions, filters } | null} `lead` is null when the filter leaves nothing
 */
export function todayModel(doc, { now = new Date(), since = null, demo = false, show = '' } = {}) {
  const every = rankStories(doc);
  if (!every.length) return null;
  const filters = regionCounts(doc, { demo, sort: false }).map(({ show: value, label }) => ({ show: value, label }));
  if (show && !filters.some((f) => f.show === show)) show = '';
  const inFilter = every.filter((s) => shown(show, s.segment, s.regionId));
  const news = inFilter.filter(isNews);
  const ranked = news.length ? news : inFilter;
  const base = { generatedAt: doc.generatedAt || now.toISOString(), show, regions: regionCounts(doc, { demo }), filters };
  if (!ranked.length) return { ...base, breaking: [], lead: null, stories: [], more: [] };
  const big = biggestEvent(doc, show);
  let lead, rest;
  let breaking = [];
  if (big) {
    lead = eventLead(big, doc, { since, demo });
    const own = new Set(big.event.lines.map((l) => l.story?.uri).filter(Boolean));
    rest = ranked.filter((s) => !own.has(s.uri) && !(s.segment === big.key && s.placeId === big.event.id));
    // New and somewhere else: it goes above the event, not under it.
    breaking = rest.filter((s) => s.alert === 'breaking' && !isAboutEvent({ topicId: s.placeId, headline: s.headline }, big.event)).slice(0, TODAY.breaking);
    rest = rest.filter((s) => !breaking.includes(s));
  } else {
    const [top, ...others] = ranked;
    lead = {
      kind: 'story', title: top.headline, place: top.place, placeId: top.placeId, region: top.region, regionId: top.regionId, segment: top.segment,
      lon: top.lon, lat: top.lat,
      since: top.firstSeen, status: top.status, line: top.line, tally: top.tally, alert: top.alert,
      first: { headline: top.headline, url: top.url, names: [] }, latest: [], steps: [], newCount: 0,
      href: storyHref(top, demo),
    };
    rest = others;
  }
  // A side's claim nobody else reports stays off the home page while there is confirmed news to show.
  const solid = rest.filter((s) => s.independent >= 2 || CONFIRMED.has(s.status));
  const list = solid.length >= TODAY.minStories ? solid : rest;
  const asRow = (s) => ({ ...s, href: storyHref(s, demo), isNew: Boolean(since) && time(s.firstSeen) > time(since) });
  const stories = list.map(asRow);
  return { ...base, breaking: breaking.map(asRow), lead, stories: stories.slice(0, TODAY.stories), more: stories.slice(TODAY.stories, TODAY.stories + TODAY.more) };
}

/** Whether news loaded at `loadedAt` (ms) is worth fetching again when the reader comes back to the tab (the server writes it every 3 minutes). */
export const isStale = (loadedAt, now = new Date(), rules = TODAY) => now - loadedAt > rules.staleMinutes * 60_000;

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
