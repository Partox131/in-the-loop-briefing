// Browser entry point for the static (GitHub Pages) build of the briefing
// page. The same pipeline as `serve` runs here, in the visitor's browser,
// reading Bluesky's public AppView directly: no server, no login, read-only.
//
// Search is off here: Bluesky's public search often refuses anonymous
// callers, so the static page follows the voice list (getAuthorFeed) only.
//
// Since 23 Nov 2026 the voices' posts and the news come from our server's
// snapshot.json (one request) when it is fresh, with this browser-only mode
// as the fallback (src/snapshot.js). Add ?direct=1 to the URL to skip the
// server, or ?snapshot=<url> to try another one.

import { BskyClient } from './bsky.js?v=542277c95f';
import { buildBrief } from './brief.js?v=542277c95f';
import { evidenceFor, gazetteerFrom } from './events.js?v=542277c95f';
import { project } from './geo.js?v=542277c95f';
import { makeHierarchy } from './hierarchy.js?v=542277c95f';
import { subscribePosts } from './jetstream.js?v=542277c95f';
import { makeLive, SEGMENTS, segmentOf } from './live.js?v=542277c95f';
import { newsPosts } from './news.js?v=542277c95f';
import * as who from './reports.js?v=542277c95f';
import * as shareCard from './share-card.js?v=542277c95f';
import * as storyLinks from './story-links.js?v=542277c95f';
import { SnapshotClient } from './snapshot.js?v=542277c95f';
import { makeVoice } from './voices.js?v=542277c95f';
import { briefView } from './view.js?v=542277c95f';

// Sample data (?demo=1) is only fetched when asked for, not by every visitor
// (project review B9).
const demoData = () => import('./demo.js?v=542277c95f');

const SINCE_HOURS = { '6h': 6, '12h': 12, '24h': 24, '48h': 48, '7d': 168 };
const CACHE_MS = 120_000;
export const SNAPSHOT_URL = 'https://api.inthelooplive.com/snapshot.json';
/** The live map's lighter copy: the last 25 hours, on-topic posts only (src/snapshot.js buildHome). */
export const HOME_URL = SNAPSHOT_URL.replace(/snapshot\.json$/, 'home.json');

/**
 * The server's snapshot in front of Bluesky, unless the URL says ?direct=1.
 * `url` may be a list, tried in turn (the live map: home.json, then snapshot.json).
 */
export function makeClient({ search = globalThis.location?.search || '', url = SNAPSHOT_URL } = {}) {
  const direct = new BskyClient();
  const q = new URLSearchParams(search);
  if (q.has('direct')) return direct;
  return new SnapshotClient({ url: q.get('snapshot') || url, fallback: direct });
}

export const STORIES_URL = SNAPSHOT_URL.replace(/snapshot\.json$/, 'stories.json');
let storiesCache = null;
/**
 * The server's stories.json (storylines kept over days with their timeline,
 * and each source's track record, server/stories.js), or null. Fetched at
 * most every 2 minutes; the page works the same without it.
 */
export async function loadStories({ search = globalThis.location?.search || '', fetchImpl = globalThis.fetch } = {}) {
  const q = new URLSearchParams(search);
  if (q.has('direct') && !q.has('stories')) return null;
  if (storiesCache && Date.now() - storiesCache.at < CACHE_MS) return storiesCache.value;
  const url = q.get('stories') || (q.get('snapshot') ? q.get('snapshot').replace(/snapshot\.json(\?.*)?$/, 'stories.json') : STORIES_URL);
  let value = null;
  try {
    const res = await fetchImpl(url, { cache: 'no-cache', signal: AbortSignal.timeout(6_000) });
    if (res.ok) value = await res.json();
  } catch {
    value = null;
  }
  if (value?.version !== 1 || !Array.isArray(value.storylines)) value = storiesCache?.value || null;
  storiesCache = { at: Date.now(), value };
  return value;
}

/**
 * Give each story on the page its stored history: the storyline that holds
 * any of its posts. Adds `history` (id, first seen, timeline) to the story and
 * `records` (track record by source) to the view.
 */
export function withHistory(view, doc) {
  if (!doc) return view;
  const byItem = new Map();
  for (const st of doc.storylines) for (const uri of st.items || []) byItem.set(uri, st);
  const stories = view.stories.map((s) => {
    const st = (s.uris || []).map((u) => byItem.get(u)).find(Boolean);
    return st ? { ...s, history: { id: st.id, firstSeen: st.firstSeen, lastSeen: st.lastSeen, status: st.status, events: st.events || [] } } : s;
  });
  return { ...view, stories, records: doc.records || {}, storiesAt: doc.generatedAt };
}

export const VIEWS_URL = SNAPSHOT_URL.replace(/snapshot\.json$/, 'views.json');
const VIEWS_CACHE_MS = 60_000;
let viewsCache = null;
/**
 * The server's views.json (every live map view, built after each poll,
 * src/views.js), or null. Shared by the three segments and fetched at most
 * once a minute. ?views=0 (or ?direct=1) skips it, so the page builds its own
 * views; ?views=<url> tries another file.
 */
export function loadViews({ search = globalThis.location?.search || '', fetchImpl = globalThis.fetch } = {}) {
  const q = new URLSearchParams(search);
  if (q.get('views') === '0' || (q.has('direct') && !q.has('views'))) return Promise.resolve(null);
  if (viewsCache && Date.now() - viewsCache.at < VIEWS_CACHE_MS) return viewsCache.value;
  const url = q.get('views') || (q.get('snapshot') ? q.get('snapshot').replace(/snapshot\.json(\?.*)?$/, 'views.json') : VIEWS_URL);
  const value = (async () => {
    try {
      const res = await fetchImpl(url, { cache: 'no-cache', signal: AbortSignal.timeout(8_000) });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  })();
  viewsCache = { at: Date.now(), value };
  return value;
}

export const REPORTS_URL = SNAPSHOT_URL.replace(/snapshot\.json$/, 'reports.json');
let reportsCache = null;
/**
 * The server's reports.json (every outlet on each of the day's stories, with
 * links; server/views-run.js), or null. The map asks for it when a story is
 * opened, at most every 3 minutes (the server's poll). ?reports=<url> tries another one.
 */
export async function loadReports({ search = globalThis.location?.search || '', fetchImpl = globalThis.fetch } = {}) {
  const q = new URLSearchParams(search);
  if (q.has('direct') && !q.has('reports')) return null;
  if (reportsCache && Date.now() - reportsCache.at < 3 * 60_000) return reportsCache.value;
  const url = q.get('reports') || (q.get('snapshot') ? q.get('snapshot').replace(/snapshot\.json(\?.*)?$/, 'reports.json') : REPORTS_URL);
  let value = null;
  try {
    const res = await fetchImpl(url, { cache: 'no-cache', signal: AbortSignal.timeout(6_000) });
    if (res.ok) value = await res.json();
  } catch {
    value = null;
  }
  if (value?.version !== who.REPORTS_VERSION) value = reportsCache?.value || null;
  reportsCache = { at: Date.now(), value };
  return value;
}

/** "Hour by hour" on a big event's page, written by AI (src/hourly.js, server/hourly.js). ?hours=<url> tries another one. */
export const HOURLY_URL = SNAPSHOT_URL.replace(/snapshot\.json$/, 'hourly.json');

export const EVENTS_URL = SNAPSHOT_URL.replace(/snapshot\.json$/, 'events.json');
let eventsCache = null;
/**
 * The server's events.json (free event data: travel advice, fires, quakes,
 * UCDP deaths, server/events.js), or null. ?events=<url> tries another one.
 * Fetched at most every 2 minutes; the pages work the same without it.
 */
export async function loadEvents({ search = globalThis.location?.search || '', fetchImpl = globalThis.fetch } = {}) {
  const q = new URLSearchParams(search);
  if (q.has('direct') && !q.has('events')) return null;
  if (eventsCache && Date.now() - eventsCache.at < CACHE_MS) return eventsCache.value;
  const url = q.get('events') || (q.get('snapshot') ? q.get('snapshot').replace(/snapshot\.json(\?.*)?$/, 'events.json') : EVENTS_URL);
  let value = null;
  try {
    const res = await fetchImpl(url, { cache: 'no-cache', signal: AbortSignal.timeout(6_000) });
    if (res.ok) value = await res.json();
  } catch {
    value = null;
  }
  if (value?.version !== 1) value = eventsCache?.value || null;
  eventsCache = { at: Date.now(), value };
  return value;
}

/**
 * Give each briefing story what the event data says about it (src/events.js
 * evidenceFor): a satellite fire at a struck place, a USGS reading, a travel
 * advice change. A side's claim with a fire at the place shows as reported.
 */
export function withEvidence(view, events, gazetteer) {
  if (!events) return view;
  const stories = view.stories.map((s) => {
    const text = [s.headline, s.lead?.text, ...(s.related || []).map((p) => p.text)].filter(Boolean).join(' ');
    const { evidence, status } = evidenceFor({ text, firstSeen: s.firstSeen, lastSeen: s.lastSeen, status: s.status }, events, gazetteer);
    return evidence.length ? { ...s, evidence, status, ...(status !== s.status ? { statusBefore: s.status } : {}) } : s;
  });
  return { ...view, stories, events: { credits: events.credits, generatedAt: events.generatedAt } };
}

async function getJson(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
  return res.json();
}

/**
 * news.json, written every 15 minutes by the site's scheduled collector
 * (tools/collect-news.js). Missing or broken: carry on with Bluesky only.
 */
export async function loadNews(base = '.', client = null) {
  try {
    const fromServer = await client?.news?.();
    if (fromServer) return newsPosts(fromServer);
  } catch {
    // fall through to the site's own news.json
  }
  try {
    const res = await fetch(`${base}/news.json`, { cache: 'no-cache' });
    if (!res.ok) return null;
    return newsPosts(await res.json());
  } catch {
    return null;
  }
}

export async function init({ base = '.', defaultNode = 'iran-war', search } = {}) {
  const [hierarchySpec, voicesSpec] = await Promise.all([
    getJson(`${base}/topics.hierarchy.example.json`),
    getJson(`${base}/voices.example.json`),
  ]);
  const hierarchy = makeHierarchy(hierarchySpec);
  const gazetteer = gazetteerFrom(hierarchy);
  const voices = (Array.isArray(voicesSpec) ? voicesSpec : voicesSpec.voices).map(makeVoice);
  const live = makeClient({ search });
  let demo = null; // made on first use
  const cache = new Map();

  return async ({ node, since = '24h', demo: useDemo = false }) => {
    const id = node && hierarchy.nodes.has(node) ? node : defaultNode;
    const hours = SINCE_HOURS[since] ?? 24;
    const key = `${id}|${hours}|${useDemo}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const now = new Date();
    const sample = useDemo ? await demoData() : null;
    if (useDemo) demo ??= new BskyClient({ fetchImpl: sample.demoFetch() });
    const brief = await buildBrief({
      news: useDemo ? undefined : (await loadNews(base, live)) || undefined,
      client: useDemo ? demo : live,
      hierarchy,
      node: id,
      group: SEGMENTS[segmentOf(hierarchy, id)] || null,
      voices: useDemo ? sample.DEMO_VOICES : voices,
      now,
      since: new Date(now - hours * 3_600_000),
      search: false,
    });
    const view = { ...briefView(brief, hierarchy, { now }), demo: useDemo, source: useDemo ? 'demo' : live.mode || 'direct' };
    // ?stories=<url> tries another stories.json (also in demo mode, for checking the page)
    const value = useDemo && !new URLSearchParams(search ?? globalThis.location?.search ?? '').has('stories') ? view : withEvidence(withHistory(view, await loadStories({ search })), await loadEvents({ search }), gazetteer);
    cache.set(key, { at: Date.now(), value });
    return value;
  };
}

// The live map switches between its segments (Geopolitics, US and Canadian
// politics) without reloading the page, so each segment's map shares one copy
// of the config files, maps and data client: the snapshot is fetched once
// (the client caches it) whichever segment asks first.
const sharedLive = new Map();
function liveBase(base, demo, search) {
  const key = `${base}|${demo}|${search ?? ''}`;
  if (!sharedLive.has(key)) {
    const ready = Promise.all([
      getJson(`${base}/topics.hierarchy.example.json`),
      getJson(`${base}/voices.example.json`),
      getJson(`${base}/maps.json`),
      demo ? demoData() : null,
    ]).then(([hierarchySpec, voicesSpec, maps, sample]) => ({
      hierarchy: makeHierarchy(hierarchySpec),
      voices: (Array.isArray(voicesSpec) ? voicesSpec : voicesSpec.voices).map(makeVoice),
      maps,
      ensureMap: mapLoader(base, maps.views),
      // The map only looks back 24 hours: home.json first, the full snapshot if that's missing.
      client: demo ? new BskyClient({ fetchImpl: sample.demoFetch() }) : makeClient({ search, url: [HOME_URL, SNAPSHOT_URL] }),
      demoVoices: sample?.DEMO_VOICES,
    }));
    ready.catch(() => sharedLive.delete(key));
    sharedLive.set(key, ready);
  }
  return sharedLive.get(key);
}

/**
 * Region outlines load on demand (29 Nov 2026, site audit: the phone map
 * waited for all of maps.json, 1 MB). The build (build/build-site.js) keeps
 * the world map and what it draws in maps.json and moves each region's
 * country outlines to maps/<id>.json, marking the view `lazy`. ensureMap(id)
 * fetches them once and fills the view in; for a view that isn't lazy it
 * resolves at once.
 */
export function mapLoader(base, views, fetchJson = getJson) {
  const pending = new Map();
  return (id) => {
    const v = views[id];
    if (!v?.lazy) return Promise.resolve(v);
    if (!pending.has(id)) {
      const p = fetchJson(`${base}/${v.lazy}`).then((part) => {
        Object.assign(v, part);
        delete v.lazy;
        return v;
      });
      p.catch(() => pending.delete(id));
      pending.set(id, p);
    }
    return pending.get(id);
  };
}

/**
 * The live map page (public/live.html). Loads the last 24 hours once, then
 * follows the voices' new posts through Jetstream (skipped in demo mode).
 * Called once per segment; the calls share their config files and client.
 */
export async function initLive({ base = '.', node = 'geopolitics', demo = false, search } = {}) {
  const { hierarchy, voices, maps, client, ensureMap, demoVoices } = await liveBase(base, demo, search);
  const live = makeLive({
    client,
    hierarchy,
    voices: demo ? demoVoices : voices,
    node: hierarchy.nodes.has(node) ? node : 'geopolitics',
    loadNews: demo ? async () => null : () => loadNews(base, client),
    // The views built on our server (views.json); the page builds its own if they're missing or old.
    loadViews: demo ? null : () => loadViews({ search }),
  });
  // Free event data (events.json): kept here and refreshed every 10 minutes;
  // `annotate` adds evidence to the stories on a map view as it is drawn.
  const ev = { doc: null, gazetteer: gazetteerFrom(hierarchy) };
  const loadEv = async () => {
    ev.doc = demo && !new URLSearchParams(search ?? globalThis.location?.search ?? '').has('events') ? null : await loadEvents({ search });
    return ev.doc;
  };
  return {
    live,
    maps: maps.views,
    /** Load a lazy view's outlines (maps/<id>.json); resolves with the view. */
    ensureMap,
    /** Views whose outlines haven't loaded yet. */
    lazyMaps: () => Object.keys(maps.views).filter((id) => maps.views[id].lazy),
    project,
    /** The share card (src/share-card.js): cardModel, drawCard, cardAlt… */
    card: shareCard,
    /** events.json, or null; refresh() fetches it again. */
    events: () => ev.doc || eventsCache?.value || null,
    loadEvents: loadEv,
    /** A map view with each story's evidence (fires, quakes, travel advice) added. */
    annotate: (d) => {
      if (!ev.doc || !d?.areas) return d;
      const areas = d.areas.map((a) => {
        let changed = false;
        const storylines = (a.storylines || []).map((s) => {
          const { evidence, status } = evidenceFor({ text: s.text, firstSeen: s.firstSeen, status: s.status }, ev.doc, ev.gazetteer);
          if (!evidence.length) return s;
          changed = true;
          return { ...s, evidence, status };
        });
        return changed ? { ...a, storylines } : a;
      });
      return { ...d, areas };
    },
    /** stories.json (storylines kept over days: timelines, track records), or null. */
    loadStories: () => (demo && !new URLSearchParams(search ?? globalThis.location?.search ?? '').has('stories') ? Promise.resolve(null) : loadStories({ search })),
    hourlyUrl: HOURLY_URL,
    /** Who reported each story, by its lead post (src/reports.js): this device's own when it builds the views, else reports.json. */
    loadReports: async () => live.reports() || (await loadReports({ search }))?.segments?.[hierarchy.nodes.has(node) ? node : 'geopolitics'] || null,
    /** Who was first, and the steps of "Who's saying what" (src/reports.js). */
    who,
    /** Story addresses (src/story-links.js): storyKey, storyByKey, storyOfItem. */
    links: storyLinks,
    /** Start following new posts; returns { close() }, or null in demo mode. */
    follow: ({ onPost, onStatus }) => (demo ? null : subscribePosts({ dids: live.dids(), onPost, onStatus })),
  };
}
