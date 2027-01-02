// The live map: how much the tracked voices are posting about each place
// in a region (Gaza, Kyiv, the Taiwan Strait…) right now, compared
// with their usual pace, plus the newest posts as they arrive.
//
// It reuses the briefing pipeline (brief.js) for the first load, then keeps
// up through Jetstream: a WebSocket of new posts filtered to the voices'
// accounts, which works straight from the browser. Read-only, no login.

import { buildBrief } from './brief.js?v=542277c95f';
import { KEEP_PER_VOICE } from './snapshot.js?v=542277c95f';
import { rankPosts } from './rank.js?v=542277c95f';
import { sameHeadline } from './similar.js?v=542277c95f';
import { answersStrike, deniedBy, isVolley } from './same-strike.js?v=542277c95f';
import { buildStorylines, isOpinion } from './storylines.js?v=542277c95f';
import { byDid, voicesFor } from './voices.js?v=542277c95f';
import { storyStart } from './reports.js?v=542277c95f';
import { servedSegment, viewOf, windowKey } from './views.js?v=542277c95f';
import { conflictOfNode, ownStrikeReporter, roleOf } from './credibility.js?v=542277c95f';
import { baselineOf, framingOf, leanOf, todaysSplit } from './lean.js?v=542277c95f';

const HOUR = 3_600_000;

/** The place node a topic id rolls up to: itself, else its nearest ancestor with a place. */
export function placeOf(h, topicId, scope) {
  const queue = [topicId];
  const seen = new Set();
  while (queue.length) {
    const id = queue.shift();
    if (seen.has(id) || !scope.has(id)) continue;
    seen.add(id);
    if (h.get(id).place) return id;
    queue.push(...h.get(id).parents);
  }
  return null;
}

/** How many posts name each of a node's spots (cities); only the ones named. */
export function spotCounts(n, posts) {
  if (!n.spots?.length) return [];
  return n.spots
    .map((s) => ({
      name: s.name,
      place: { lon: s.lon, lat: s.lat },
      count: posts.filter((p) => {
        const text = `${p.linkTitle || ''} ${p.text || ''}`.toLowerCase();
        const tags = new Set((p.tags || []).map((t) => t.toLowerCase()));
        return s.test.some((t) => t(text, tags));
      }).length,
    }))
    .filter((s) => s.count)
    .sort((a, b) => b.count - a.count);
}

/**
 * How far an ongoing fight has got (a lawsuit, a bill, a funding deadline):
 * the furthest of a story's stages that recent posts mention, or null when
 * the story has no stages or nothing names one. Based only on the words
 * reports use, so it is a guide, not an official record.
 */
export function stageTrack(n, posts) {
  if (!n.stages?.length || !posts.length) return null;
  const hits = n.stages.map((st) => posts.filter((p) => {
    const text = `${p.linkTitle || ''} ${p.text || ''}`.toLowerCase();
    const tags = new Set((p.tags || []).map((t) => t.toLowerCase()));
    return st.test.some((t) => t(text, tags));
  }));
  let at = -1;
  hits.forEach((list, i) => { if (list.length) at = i; });
  if (at < 0) return null;
  const latest = [...hits[at]].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  return { stages: n.stages.map((st) => st.label), at, label: n.stages[at].label, mentions: hits[at].length, latest: latest.createdAt, url: latest.url };
}

/** The nodes drawn as bubbles when a node is on screen: its children that have a place. */
export function mapChildren(h, node) {
  return h.children(node).filter((id) => h.get(id).place);
}

/** Which of `node`'s bubbles a topic rolls up to (itself or the child it sits under), or null. */
export function childOf(h, topicId, node) {
  const kids = mapChildren(h, node);
  if (kids.includes(topicId)) return topicId;
  return kids.find((k) => h.descendants(k).includes(topicId)) || null;
}

/**
 * Broad topics: a region's bubbles that hold stories of their own ("War in
 * Iran" holds "Strait of Hormuz"). Clicking one zooms in to its stories; a
 * bubble without stories (Syria) is a story itself.
 */
export function isTopic(h, id) {
  if (!h.nodes.has(id)) return false;
  const n = h.get(id);
  return !n.map && n.parents.some((p) => h.get(p).map) && mapChildren(h, id).length > 0;
}

/**
 * The site's main segments: each is a node with its own home view
 * (Geopolitics on the world map, US politics on its arenas).
 * The key is what the page URL carries (?segment=us).
 */
export const SEGMENTS = { geo: 'geopolitics', us: 'us-politics', ca: 'ca-politics' };

/** Which segment a node belongs to ("geo", "us" or "ca"), or null. */
export function segmentOf(h, id) {
  if (!h.nodes.has(id)) return null;
  const up = new Set([id, ...h.ancestors(id)]);
  return Object.keys(SEGMENTS).find((k) => up.has(SEGMENTS[k])) || null;
}

/** Where a node sits: its region and, for a story, its broad topic. */
export function trail(h, id) {
  if (!h.nodes.has(id)) return [];
  const out = [];
  for (let n = h.get(id); n; n = n.parents.length ? h.get(n.parents[0]) : null) {
    out.unshift({ id: n.id, label: n.label });
    if (n.map) break;
  }
  return out[0] && h.get(out[0].id).map ? out : [];
}

/**
 * Bubble colour (UI review S3, 3 Dec 2026: "Colour by the top story"):
 * the status of the place's biggest story, so green means its main story is
 * confirmed. Official counts as confirmed; a one-sided claim stays 'claimed'.
 */
export function topStatus(stories) {
  const top = stories[0];
  if (!top) return 'quiet';
  return top.status === 'official' ? 'corroborated' : top.status || 'reported';
}

function postLine(p, h) {
  return {
    uri: p.uri,
    url: p.url,
    text: p.text,
    at: p.createdAt,
    who: p.voice?.name || p.displayName || p.handle || 'unknown',
    tier: p.voice?.tier,
    stateAffiliated: Boolean(p.voice?.stateAffiliated),
    country: p.voice?.country,
    independence: p.voice?.independence || 'independent',
    partyTo: p.voice?.partyTo || [],
    cred: p.voice?.cred,
    lean: p.voice?.lean || null,
    topicId: p.topicId,
    topicLabel: h.get(p.topicId).label,
    live: p.source === 'live',
    news: p.source === 'news',
    telegram: Boolean(p.telegram),
  };
}

/** `{ denied: 'IL' }` when the side behind the story's strike denies it, for the pages and the alerts. */
const deniedOf = (s, headline = storyHeadline(s)) => ((side) => (side ? { denied: side } : {}))(deniedBy(s, headline));

/**
 * A storyline as the map's story panel shows it: its lead report, who covers
 * it and how it stands. The live pill's alerts carry one too, so Open can show
 * the exact story an alert names even when it is not among a place's top 3.
 */
export function storyCard(s, baseline = null) {
  return {
    status: s.status,
    text: s.lead.text,
    headline: storyHeadline(s),
    // the headline without Telegram text, for share cards (Telegram's terms): null when no other source has one
    plainHeadline: plainHeadline(s),
    url: s.lead.url,
    // the lead's id: finds the storyline the server keeps (stories.json, its page and timeline)
    uri: s.lead.uri,
    by: s.lead.voice?.name || s.lead.handle,
    news: s.lead.source === 'news',
    telegram: Boolean(s.lead.telegram),
    articles: s.posts.filter((p) => p.source === 'news').length,
    sources: s.sources,
    flags: s.flags,
    creds: s.creds,
    claimedBy: s.claimedBy,
    ...deniedOf(s),
    posts: s.posts.length,
    ...startOf(s),
    lastSeen: s.lastSeen,
    tally: tallyOf(s),
    // US and Canada only: where the outlets covering it lean, and the one-side flag (src/lean.js, 15 Dec 2026)
    ...(baseline ? ((l) => (l ? { lean: l } : {}))(leanOf(s.posts, baseline, 24, headlineOf)) : {}),
    // and the words only one side's headlines use (idea 3)
    ...(baseline ? ((f) => (f ? { framing: f } : {}))(framingOf(s.posts, headlineOf)) : {}),
  };
}

/** When a story starts and who we saw first, leaving out a stray earlier post (src/reports.js storyStart). */
export function startOf(s) {
  const { at, first } = storyStart(s.posts);
  return { firstSeen: first ? new Date(at).toISOString() : s.firstSeen, firstBy: first?.voice?.affiliation || first?.voice?.name || null };
}

/**
 * The day's storylines under a node, grouped once (26 Dec 2026). A segment's
 * map, its regions, topics, alerts and Today's loop all pick from this one
 * list: each used to group its own posts, and since matching depends on which
 * posts are in the pile, one story could say 8 sources in the alert and 5 in
 * its panel.
 */
export function dayStories({ posts, hierarchy: h, node, now, lookbackHours = 24 }) {
  const scope = new Set([node, ...h.descendants(node)]);
  const t = now.getTime();
  return buildStorylines(posts.filter((p) => {
    const at = Date.parse(p.createdAt);
    return scope.has(p.topicId) && at >= t - lookbackHours * HOUR && at <= t + 5 * 60_000;
  }));
}

/**
 * The topic a storyline sits under in a view (`scope`: the view's node and
 * everything below it): its lead report's topic, else the one most of its
 * reports are about. Null when the story belongs somewhere else.
 */
export function topicIn(s, scope) {
  if (scope.has(s.lead.topicId)) return s.lead.topicId;
  const main = mainTopic(s.posts);
  return scope.has(main) ? main : null;
}

/**
 * @param {object} o
 * @param {Array} o.posts        on-topic posts (each with topicId and voice)
 * @param {ReturnType<import('./hierarchy.js?v=542277c95f').makeHierarchy>} o.hierarchy
 * @param {string} o.node        e.g. "middle-east"
 * @param {Date} o.now
 * @param {number} [o.windowHours]   the "right now" window (default 1)
 * @param {number} [o.lookbackHours] what "usual" is measured over (default 24)
 * @param {Array} [o.stories]    the segment's storylines (dayStories); grouped here when missing
 */
export function liveView({ posts, hierarchy: h, node, now, windowHours = 1, lookbackHours = 24, stories: grouped = dayStories({ posts, hierarchy: h, node, now, lookbackHours }) }) {
  const scope = new Set([node, ...h.descendants(node)]);
  const t = now.getTime();
  const winStart = t - windowHours * HOUR;
  const lookStart = t - lookbackHours * HOUR;
  const byPlace = new Map();
  for (const p of posts) {
    const at = Date.parse(p.createdAt);
    if (!(at >= lookStart && at <= t + 5 * 60_000)) continue;
    if (!scope.has(p.topicId)) continue;
    // One bubble per child of the node: a region shows its broad topics,
    // a broad topic its stories. Posts about the node itself go to "other".
    const place = childOf(h, p.topicId, node) || 'other';
    if (!byPlace.has(place)) byPlace.set(place, []);
    byPlace.get(place).push(p);
  }

  // Stories are built once over the whole view and each is shown under the
  // place its lead report is about (UI review S1, 3 Dec 2026). Built per
  // place, a story whose reports name two places split into two thinner ones,
  // so the panel said "Reported once · 1 source" while the alert and the
  // summary counted 8 sources for the same story.
  const storiesAt = new Map();
  for (const s of grouped) {
    const topic = topicIn(s, scope);
    if (!topic) continue;
    const at = childOf(h, topic, node) || 'other';
    if (!storiesAt.has(at)) storiesAt.set(at, []);
    storiesAt.get(at).push(s);
  }

  // US and Canada: who posts on each side of the spectrum today, so "one side only" compares with our own mix.
  const seg = segmentOf(h, node);
  const segScope = ['us', 'ca'].includes(seg) ? new Set([SEGMENTS[seg], ...h.descendants(SEGMENTS[seg])]) : null;
  const baseline = segScope ? baselineOf(posts.filter((p) => segScope.has(p.topicId) && Date.parse(p.createdAt) >= lookStart)) : null;

  const places = mapChildren(h, node);
  const areas = places.map((id) => {
    const all = byPlace.get(id) || [];
    const recent = all.filter((p) => Date.parse(p.createdAt) >= winStart);
    const earlier = all.length - recent.length;
    const perHour = recent.length / windowHours;
    const usual = earlier / Math.max(lookbackHours - windowHours, 1);
    // Stories are grouped over the whole look-back, so a story's status is the
    // same whichever window is open; the window only picks which are shown
    // (project review C3: 10 of 15 lead stories changed status between windows).
    const stories = (storiesAt.get(id) || []).filter((s) => Date.parse(s.lastSeen) >= winStart);
    const n = h.get(id);
    return {
      id,
      label: n.label,
      about: n.about,
      place: n.place,
      // a broad topic: clicking zooms in to its stories
      topic: isTopic(h, id),
      // a region with its own map (Washington on the US map)
      region: Boolean(n.map),
      // a small 3D model of the place (the White House…) instead of a plain bubble
      icon: n.icon,
      breaking: 0, // set by makeLive.view from alertNews
      hot: 0,
      stories: mapChildren(h, id).length,
      count: recent.length,
      perHour: Math.round(perHour * 10) / 10,
      usualPerHour: Math.round(usual * 10) / 10,
      // null when there's no history to compare with
      pace: usual > 0 ? Math.round((perHour / usual) * 10) / 10 : null,
      status: topStatus(stories),
      voices: new Set(recent.filter((p) => p.voice).map((p) => p.voice.affiliation)).size,
      latest: recent.length ? recent.map((p) => p.createdAt).sort().at(-1) : null,
      // Cities this story spans, with how many of its posts name each one.
      spots: spotCounts(n, recent),
      // Where an ongoing fight stands, from the last day's reports.
      track: stageTrack(n, all),
      // Who is covering it (the story panel's coverage rows).
      coverage: coverageOf(stories, { top: 5 }),
      storylines: stories.slice(0, 3).map((x) => storyCard(x, baseline)),
      // The place as a whole: counts and one-side flag, no strip (keeps views.json small).
      ...(baseline ? ((l) => (l ? { lean: { counts: l.counts, oneSide: l.oneSide, tilt: l.tilt } } : {}))(leanOf(stories.flatMap((x) => x.posts), baseline)) : {}),
    };
  });

  const feed = posts
    .filter((p) => scope.has(p.topicId) && Date.parse(p.createdAt) >= lookStart)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 30)
    .map((p) => ({ ...postLine(p, h), area: childOf(h, p.topicId, node) }));

  const inWindow = posts.filter((p) => {
    const at = Date.parse(p.createdAt);
    return scope.has(p.topicId) && at >= winStart && at <= t + 5 * 60_000;
  });
  return {
    generatedAt: now.toISOString(),
    node: { id: node, label: h.get(node).label, about: h.get(node).about, topic: isTopic(h, node) },
    trail: trail(h, node),
    links: linksBetween(h, inWindow, node),
    windowHours,
    areas: areas.sort((a, b) => b.count - a.count),
    other: (byPlace.get('other') || []).filter((p) => Date.parse(p.createdAt) >= winStart).length,
    feed,
    ground: groundSpots(posts.filter((p) => scope.has(p.topicId)), now),
  };
}

export const GROUND_HOURS = 12;
/**
 * Ground reports (Shin's FromIran, unverified) of the last 12 hours, one
 * marker per province with how many came in and the newest three, for the map.
 * They sit beside the story bubbles, never inside them: unverified reports
 * don't make a place look busier than the outlets say it is.
 */
export function groundSpots(posts, now, hours = GROUND_HOURS) {
  const t = now.getTime();
  const by = new Map();
  for (const p of posts) {
    const r = p.rollup;
    if (r?.lon == null) continue;
    const at = Date.parse(p.createdAt);
    if (!(at >= t - hours * HOUR && at <= t + 5 * 60_000)) continue;
    const g = by.get(r.place) || { place: r.place, lon: r.lon, lat: r.lat, count: 0, latest: null, recent: [], by: p.voice?.name || p.displayName || p.handle };
    g.count++;
    g.recent.push({ at: p.createdAt, title: p.title || headlineOf(p), url: p.url });
    by.set(r.place, g);
  }
  // The newest few, for the card a tap on the marker opens (4 Dec 2026).
  for (const g of by.values()) {
    g.recent.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    g.recent = g.recent.slice(0, 3);
    g.latest = g.recent[0];
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

const round1 = (x) => Math.round(x * 10) / 10;

/**
 * Stories that touch two of a node's bubbles (a court blocks an executive
 * order: Courts and the White House), drawn as arcs between them. A story
 * counts for every bubble its posts were classified under, so one post
 * about a tariff ruling links both. Busiest pairs first.
 */
export function linksBetween(h, posts, node, { max = 5, minPosts = 2 } = {}) {
  const pairs = new Map();
  for (const s of buildStorylines(posts)) {
    const where = new Set();
    for (const p of s.posts) for (const id of p.topicIds || [p.topicId]) {
      const c = childOf(h, id, node);
      if (c) where.add(c);
    }
    const ids = [...where].sort();
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}|${ids[j]}`;
        const cur = pairs.get(key) || { from: ids[i], to: ids[j], stories: 0, posts: 0, lead: null };
        cur.stories += 1;
        cur.posts += s.posts.length;
        if (!cur.lead || s.posts.length > cur.lead.posts.length) cur.lead = s;
        pairs.set(key, cur);
      }
    }
  }
  return [...pairs.values()]
    .filter((x) => x.posts >= minPosts)
    .sort((a, b) => b.posts - a.posts)
    .slice(0, max)
    .map(({ lead, ...x }) => ({ ...x, headline: storyHeadline(lead), url: lead.lead.url, topicId: mainTopic(lead.posts) }));
}

/** The topic most of a group of posts sit under. */
function mainTopic(posts) {
  const counts = new Map();
  for (const p of posts) counts.set(p.topicId, (counts.get(p.topicId) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

/**
 * Text without web addresses: posts often end with a link ("… reut.rs/49j0Gtm",
 * "https://aje.news/w1pb…"), which reads as clutter in a headline.
 */
export function stripLinks(text) {
  return String(text || '')
    .replace(/(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S*/gi, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/[\s:,;\-–—|]+$/, '')
    .trim();
}

/**
 * True when text reads like a headline: at least four words with letters in
 * them, and more letters than digits by a wide margin. A court filing number
 * ("26A785") or "BREAKING:" alone does not (UI review S5, 3 Dec 2026).
 */
export function looksLikeHeadline(text) {
  const t = String(text || '');
  const words = t.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w));
  const letters = (t.match(/\p{L}/gu) || []).length;
  const digits = (t.match(/\p{N}/gu) || []).length;
  return words.length >= 4 && letters >= digits * 4;
}

/**
 * A storyline's headline: a ground-report group gets a count, anything else
 * its lead's headline, or, when that doesn't read like one, the first other
 * item's (articles first) that does.
 */
export function storyHeadline(s) {
  return storyHeadlinePost(s).text;
}

/** storyHeadline, with the post the words come from (null for a rollup): the outlet a video's headline card names. */
export function storyHeadlinePost(s) {
  if (s?.rollup) return { text: `${s.rollup.place}: ${s.rollup.n} ground reports (unverified)`, post: null };
  const lead = headlineOf(s.lead);
  if (looksLikeHeadline(lead)) return { text: lead, post: s.lead };
  const others = (s.posts || []).filter((p) => p !== s.lead).sort((a, b) => (b.source === 'news') - (a.source === 'news'));
  for (const p of others) {
    const h = headlineOf(p);
    if (looksLikeHeadline(h)) return { text: h, post: p };
  }
  return { text: lead, post: s.lead };
}

// Wire services write the shortest, plainest first word on a story.
const WIRE_RE = /^(?:reuters|associated press|ap|afp|agence france-presse)$/i;
// Names outlets add to the end of a headline (" | The Jerusalem Post", " — Meduza").
const OUTLET_TAIL_RE = /\b(?:news|post|times|politics|meduza|reuters|ap|afp|cnn|bbc|nbc|cbs|abc|guardian|journal|press|network|herald|tribune|telegraph|independent|monitor|national|globe|star|daily|wire|today|online|tv|radio|magazine|kyiv|pravda|interfax|tass|xinhua|al jazeera|al-monitor)\s*$/i;

/**
 * A headline as an alert says it (19 Dec 2026, from AP's and Reuters' alerts):
 * no "BREAKING:" or emoji in front, no outlet name or full stop at the end.
 * `post` names its outlet, so " — Meduza" goes when Meduza wrote it.
 */
export function cleanHeadline(text, post = null) {
  let t = String(text || '').replace(/\s+/g, ' ').trim();
  t = t.replace(TAG_RE, '').replace(/^live(?: updates?)?\s*[:|\-–—]\s*/i, '');
  t = t.replace(/^[^\p{L}\p{N}"'“‘(]+/u, '');
  const names = [post?.voice?.affiliation, post?.voice?.name, post?.source === 'news' ? post?.outlet || post?.sourceName : null]
    .filter(Boolean).map((n) => n.toLowerCase().replace(/^the\s+/, ''));
  for (let i = 0; i < 3; i++) {
    const before = t;
    t = t.replace(/\s+\|\s+[^|]{1,60}$/, '');
    const m = t.match(/\s+[-–—]\s+([^-–—]{2,40})$/);
    if (m) {
      const tail = m[1].trim().toLowerCase().replace(/^the\s+/, '');
      if (names.some((n) => tail === n || tail.startsWith(n) || n.startsWith(tail)) || OUTLET_TAIL_RE.test(tail)) t = t.slice(0, m.index);
    }
    if (t === before) break;
  }
  t = t.replace(/[\s\p{Extended_Pictographic}\uFE0F]+$/u, '').replace(/(?<!\.\.)(?<![A-Z])\.$/, '').trim();
  return t || String(text || '').trim();
}

/** Most longer words capitalized ("Judge Rules Trump Cannot Detain Migrants"). */
function titleCased(t) {
  const words = t.split(/\s+/).filter((w) => /^\p{L}{4,}/u.test(w));
  return words.length >= 4 && words.filter((w) => /^\p{Lu}/u.test(w)).length / words.length >= 0.7;
}

// A headline written before the event ("list of blocked roads ahead of protest") is a weak title once it has happened.
const PREVIEW_RE = /\b(ahead of|expected to|expecting|preparations for|prepares? for|set to|to (?:speak|hold|convene|discuss|brief))\b/i;

/**
 * The headline an alert shows (19 Dec 2026, the editor: "our breaking news doesn't
 * sound like breaking news"): of the story's independent sources, the
 * plainest headline that says what happened, the way AP and Reuters word an
 * alert: wires first, then short and in sentence case, never cut off, never
 * Telegram's text (its terms). Breaking takes only headlines that report the
 * event. Falls back to the story's headline, cleaned. No AI: it picks, it
 * doesn't rewrite.
 */
export function alertHeadline(s, { kind = 'breaking', now = new Date() } = {}) {
  const conflict = s.conflict;
  let best = null;
  for (const p of s.posts || []) {
    if (p.telegram || !(kind === 'breaking' ? breakingWitness : witnessOf)(p, conflict)) continue;
    const raw = p.source === 'news' ? p.title || headlineOf(p) : headlineOf(p);
    const h = cleanHeadline(raw, p);
    if (!looksLikeHeadline(h) || /…$|\.\.\.$/.test(h) || h.length > 150) continue;
    const event = isEventText(h, now);
    if (isAnalysis(h)) continue;
    if (kind === 'breaking' && !event) continue;
    const words = h.split(/\s+/).length;
    const score = (WIRE_RE.test(p.voice?.affiliation || '') ? 3 : 0)
      + (event ? 1 : 0)
      - (PREVIEW_RE.test(h) ? 2 : 0)
      + (titleCased(h) ? -2 : 0)
      - Math.max(0, words - 14) * 0.3
      - Math.max(0, 6 - words) * 0.5;
    const at = Date.parse(p.createdAt);
    if (!best || score > best.score || (score === best.score && at < best.at)) best = { score, at, h };
  }
  return best ? best.h : cleanHeadline(storyHeadline(s), s.lead);
}

/** An item's own headline, null for Telegram's and for text that doesn't read like one. */
export function headOf(p) {
  if (p.telegram) return null;
  const h = cleanHeadline(firstSentence(p.title || p.linkTitle || String(p.text || '').split('\n')[0]), p);
  return looksLikeHeadline(h) ? h : null;
}

/** A story's headline worded like an alert, never Telegram's words, never an opinion piece's; null when it has none. */
export function clearHeadline(s, now = new Date()) {
  const posts = (s.posts || []).filter((p) => !p.telegram && !isOpinion(p) && headOf(p));
  if (!posts.length) return null;
  const t = alertHeadline({ ...s, posts, lead: posts[0] }, { kind: 'hot', now });
  return looksLikeHeadline(t) ? t : null;
}

export { isJustIn, JUST_IN_MINUTES } from './just-in.js?v=542277c95f';

/**
 * A storyline's headline from its non-Telegram items only (articles first), or
 * null. Share cards can't carry Telegram text, so a Telegram-led story takes
 * another outlet's headline for the same event (6 Dec 2026: a card read
 * "What's happening in Lebanon").
 */
export function plainHeadline(s) {
  if (s?.rollup) return storyHeadline(s);
  const items = (s?.posts || []).filter((p) => !p.telegram);
  if (s?.lead && !s.lead.telegram) {
    const h = storyHeadline({ ...s, posts: items });
    if (looksLikeHeadline(h)) return h;
  }
  const others = items.filter((p) => p !== s?.lead).sort((a, b) => (b.source === 'news') - (a.source === 'news'));
  for (const p of others) {
    const h = headlineOf(p);
    if (looksLikeHeadline(h)) return h;
  }
  return null;
}

/** A story's headline: an article's title, a link card's title, or a post's first sentence. */

export function headlineOf(p) {
  const raw = (p.source !== 'news' && p.linkTitle) || p.text || '';
  const t = stripLinks(raw);
  const out = firstSentence(t);
  return out.length > 180 ? `${out.slice(0, 179)}…` : out;
}

// Titles and short forms that end in a full stop but don't end a sentence
// ("House Ethics Committee refers GOP Rep." was a push, 18 Dec 2026).
const ABBREV_RE = /(?:^|[\s(])(?:Rep|Reps|Sen|Sens|Gov|Gen|Lt|Col|Sgt|Capt|Adm|Maj|Cpl|Pvt|Dr|Mr|Mrs|Ms|St|Jr|Sr|Prof|Rev|Hon|No|Nos|vs|Mt|Ft|approx|est|Inc|Corp|Co|Ltd|Jan|Feb|Mar|Apr|Aug|Sept|Sep|Oct|Nov|Dec|[A-Z]|(?:[A-Za-z]\.)+[A-Za-z])\.$/;

/** The first sentence of `t` (20 to 180 characters), not cut at "Rep." or "U.S.". */
export function firstSentence(t) {
  const re = /[.!?](?=\s|$)/g;
  let m;
  while ((m = re.exec(t))) {
    const end = m.index + 1;
    if (end < 20) continue;
    if (end > 180) break;
    if (m[0] === '.' && ABBREV_RE.test(t.slice(Math.max(0, end - 12), end))) continue;
    return t.slice(0, end);
  }
  return t;
}

/**
 * "Last 24 hours" for a region, built from the data (no AI): how many stories,
 * how many are confirmed or disputed, what's new, the pace, and the stories
 * the most sources are covering. Storylines come from buildStorylines, which
 * joins posts and articles about the same event by links, quotes and wording.
 */
export function regionSummary({ posts, hierarchy: h, node, now, recentHours = 6, lookbackHours = 24, topN = 3, stories: grouped = dayStories({ posts, hierarchy: h, node, now, lookbackHours }) }) {
  const under = new Set(h.descendants(node));
  const scope = new Set([node, ...under]);
  const t = now.getTime();
  const lookStart = t - lookbackHours * HOUR;
  const recentStart = t - recentHours * HOUR;
  const day = posts.filter((p) => {
    const at = Date.parse(p.createdAt);
    return scope.has(p.topicId) && at >= lookStart && at <= t + 5 * 60_000;
  });
  const stories = grouped.filter((s) => topicIn(s, scope));
  const recent = day.filter((p) => Date.parse(p.createdAt) >= recentStart).length;
  const earlier = day.length - recent;
  // The place most of the posts are about. For a story, the place of the
  // post its headline comes from wins, so the label above the headline
  // (Today's loop, the daily clip) never names somewhere the headline isn't.
  const placeLabel = (group, lead) => {
    const counts = new Map();
    for (const p of group) {
      const id = placeOf(h, p.topicId, under);
      if (id) counts.set(id, (counts.get(id) || 0) + 1);
    }
    const leadId = lead && placeOf(h, lead.topicId, under);
    const [id] = leadId ? [leadId] : [...counts].sort((a, b) => b[1] - a[1])[0] || [];
    return id ? { id, label: h.get(id).label, count: counts.get(id) } : null;
  };
  const ranked = [...stories].sort((a, b) => b.sources.length - a.sources.length || b.posts.length - a.posts.length || b.score - a.score);
  // US and Canada: today's split (idea 6, 15 Dec 2026): what mostly one side covers, and what both sides cover.
  const seg = segmentOf(h, node);
  const segScope = ['us', 'ca'].includes(seg) ? new Set([SEGMENTS[seg], ...h.descendants(SEGMENTS[seg])]) : null;
  const split = segScope ? todaysSplit(ranked, baselineOf(posts.filter((p) => segScope.has(p.topicId) && Date.parse(p.createdAt) >= lookStart)), (s) => ({
    headline: storyHeadline(s),
    url: s.lead.url,
    uri: s.lead.uri,
    place: placeLabel(s.posts, s.lead),
  })) : null;
  return {
    ...(split ? { split } : {}),
    hours: lookbackHours,
    recentHours,
    posts: day.length,
    articles: day.filter((p) => p.source === 'news').length,
    sources: new Set(day.filter((p) => p.voice).map((p) => p.voice.affiliation)).size,
    stories: stories.length,
    confirmed: stories.filter((s) => s.status === 'corroborated' || s.status === 'official').length,
    disputed: stories.filter((s) => s.status === 'disputed').length,
    newStories: stories.filter((s) => Date.parse(s.firstSeen) >= recentStart).length,
    // Last few hours against the rest of the day; null without earlier posts.
    pace: earlier && recent ? round1(recent / recentHours / (earlier / (lookbackHours - recentHours))) : null,
    busiestPlace: placeLabel(day),
    top: ranked.slice(0, topN).map((s) => ({
      headline: storyHeadline(s),
      // the same story worded like an alert, for the Today page: no post cut off mid-sentence, no Telegram text (29 Dec 2026)
      cleanHeadline: ((t) => (t && !/(?:…|\.\.\.)$/.test(t) ? t : null))(clearHeadline(s, now)),
      // who wrote those words, and where (the morning video's headline card, tools/news-video.cjs)
      ...((h) => ({ headlineBy: h.post?.voice?.affiliation || h.post?.voice?.name || null, headlineAt: h.post?.createdAt || null, headlineUrl: h.post?.url || null }))(storyHeadlinePost(s)),
      url: s.lead.url,
      // the lead's id: finds the storyline the server keeps (its page, src/story-links.js)
      uri: s.lead.uri,
      status: s.status,
      sources: s.sources,
      flags: s.flags,
      creds: s.creds,
      claimedBy: s.claimedBy,
      ...deniedOf(s),
      posts: s.posts.length,
      articles: s.posts.filter((p) => p.source === 'news').length,
      place: placeLabel(s.posts, s.lead),
      topicId: s.lead.topicId && scope.has(s.lead.topicId) ? s.lead.topicId : mainTopic(s.posts),
      ...startOf(s),
      lastSeen: s.lastSeen,
      tally: tallyOf(s),
      coverage: coverageOf([s], { top: 5 }),
    })),
    coverage: coverageOf(stories),
  };
}

// Breaking and Hot (27 Nov 2026). The old single rule (3 outlets within
// 90 minutes, 24 Nov) flagged what was really "hot": lots of outlets on the
// same thing. Now there are two labels, both of which push:
//
//   Breaking  a new event in its first hour. The storyline (built over the
//             last day, so an older story can't look new) starts with a report
//             from an independent source, and at least 2 independent sources
//             report an event (killed, strike, seized, resigns...) within 30
//             minutes of that first report. Statements ("X says", "X urges"),
//             plans and old news ("last week") don't count. It lasts 1 hour
//             from the moment the second source came in.
//   Hot       still developing (19 Dec 2026): a new event reported by an
//             independent source in the last 2 hours (statements, plans,
//             reactions and explainers don't count), and covered by a fifth
//             of the area's active independent sources in the last 6 hours,
//             at least 4 (one fewer while its topic runs at 2x its pace).
//
// Independent sources are what can confirm a story (src/credibility.js roleOf):
// outlets, reporters, OSINT and neutral officials. Analysts, partisan and
// state-controlled outlets, and a side's own claims don't count; state media
// from one country count once. Claimed and disputed storylines are neither,
// with one exception (26 Dec 2026): two outlets reporting that a side says it
// carried out a strike make it Breaking, still shown as that side's claim.
// A strike its side denies is disputed but can still be either: the alert
// says who denies it (27 Dec 2026, src/same-strike.js).
export const BREAKING = { lookbackHours: 24, withinMinutes: 30, witnesses: 2, lastsMinutes: 60, burst: 4 };
export const HOT = { windowHours: 6, witnesses: 4, paceWitnesses: 3, pace: 2, paceHours: 2, paceMinPosts: 6, activeHours: 2, share: 0.2 };

/** Outlets: one per affiliation, one per country for state media (for counting reach). */
export function outletKey(p) {
  const v = p.voice;
  if (!v) return p.did || p.handle || null;
  return v.stateAffiliated && v.country ? `state:${v.country}` : v.affiliation || p.did;
}

/** The independent source a post counts as, or null (analysts, echoes, claims, unknown accounts). */
export function witnessOf(p, conflict) {
  return roleOf(p, conflict ?? p.conflict).witness || null;
}

/**
 * Who counts toward Breaking: an independent source, or an outlet reporting
 * that a side says it carried out a strike ("Israeli military says it struck…").
 */
function breakingWitness(p, conflict) {
  return witnessOf(p, conflict) || ownStrikeReporter(p, conflict ?? p.conflict);
}

// Words that say something happened. Kept to concrete events; a story that
// only has statements can still be hot.
const EVENT_RE = new RegExp(
  '\\b(?:' + [
    'kill(?:s|ed|ing)?', 'dead', 'dies', 'died', 'death toll', 'wounded', 'injured', 'casualties',
    'strikes?', 'struck', 'airstrikes?', 'attack(?:s|ed)?', 'explosions?', 'blasts?', 'explode[sd]?', 'bomb(?:s|ed|ing)?',
    'shell(?:s|ed|ing)', 'shoots? down', 'shot down', 'intercept(?:s|ed)', 'downed', 'fired', 'launch(?:es|ed)',
    'seiz(?:e|es|ed)', 'captur(?:e|es|ed)', 'hijack(?:s|ed)?', 'invad(?:e|es|ed)', 'incursion', 'raid(?:s|ed)?', 'ambush(?:es|ed)?',
    'hostages?', 'crash(?:es|ed)?', 'sinks?', 'sank', 'sunk', 'hit(?:s)?', 'evacuat\\w*', 'earthquake',
    'resign(?:s|ed)?', 'ousted', 'assassinat\\w*', 'arrest(?:s|ed)?', 'detain(?:s|ed)', 'coup', 'ceasefire', 'truce',
    'clos(?:e|es|ed) (?:the |its |two |all )?(?:border|airspace|strait|crossings?|embassy)', 'violat(?:es|ed) (?:\\w+ )?airspace',
    'deploy(?:s|ed)', 'mobiliz\\w*', 'declares?', 'released', 'freed',
    'passe[sd]', 'vetoe[sd]', 'signs?', 'signed', 'blocks?', 'blocked', 'struck down', 'ruled?', 'rules(?! committee)', 'verdict', 'convicted', 'sentenced',
    'forbids?', 'forbade', 'bars', 'barred', 'bans?', 'banned', 'halt(?:s|ed)', 'suspend(?:s|ed)', 'step(?:s|ped) down', 'quits?',
    'dismiss(?:es|ed)', 'approve[sd]?', 'reject(?:s|ed)', 'clears?', 'cleared', 'refers?', 'referred',
    '(?:sever|break|suspend)(?:s|ed|ing)? (?:off )?(?:all )?(?:diplomatic )?(?:ties|relations)', 'broke off (?:diplomatic )?(?:ties|relations)', 'cuts? (?:off )?(?:all )?diplomatic (?:ties|relations)', 'severance of (?:diplomatic )?(?:ties|relations)', 'expel(?:s|led) (?:\\w+ ){0,3}(?:diplomats?|ambassador)',
    'indicted', 'impeach(?:ed)?', 'upholds?', 'upheld', 'overturn(?:s|ed)', 'strikes down', 'elected', 'wins', 'won', 'confirmed as', 'shutdown begins',
  ].join('|') + ')\\b',
  'i',
);
// Plans and maybes before the event word ("plans to", "threatens to").
// "may" as a maybe, not the month ("On May 12", "in May", "May 3"; project review C3).
const MAYBE_RE = /\b(?:(?:set|expected|poised|ready|due|about|likely|seeks?|seeking|aims?|moves?|prepares?|preparing) to|to (?:vote|decide|consider)|discuss(?:es|ed|ing)?|talks? (?:on|about|with)|plans?|planning|threatens?|threatened|threatening|threats? to|would|could|(?<!\b(?:on|in|since|of|by|until|early|late|mid)[\s-])may(?!\s+\d)|might|considering|weighs|mulls|proposes?|wants?|urges?|calls? for|vows?|warns?|no choice|if)\b/i;
// Reactions and hopes before the event word: the event happened earlier, or
// hasn't happened ("Nepalis demand Israel 'answer for the attack'",
// "Ukraine hopes holiday ceasefire will also cover Black Sea"; 19 Dec 2026;
// "Kremlin calls U.S. strike on Cuba an 'unprovoked act of aggression'"; 28 Dec 2026).
const REACTION_RE = /\b(?:calls?(?! (?:for|off|up|in)\b)|amid|preced(?:ed|es)|(?:deeply |gravely )?concern(?:ed|s)?|alarm(?:ed)? (?:at|by|over)|celebrat\w+|defends?|defended|justif(?:y|ies|ied)|demands?|demanding|hopes?|hoping|hopeful|condemns?|condemned|mourns?|mourning|criticizes|criticises|criticized|slams|denounces|welcomes?|welcomed|reacts?|reaction|protests?|protesting|outrage|accountability|investigat\w+|probe|pays? tribute|remembers?|vigil|funeral|aftermath|after|following)\b/i;
// What an earlier event did to money or trade, whether it was lawful, or that nothing changed (28 Dec
// 2026): "Tanker attacks cost Iraq $700 million", "Christmas ceasefire is holding". Nor what it
// means for others (29 Dec 2026): "Cuba strikes sharpen Vance-Rubio rivalry", "will only embolden Putin".
const EFFECT_RE = /\b(?:embolden\w*|rais(?:e|es|ed|ing) (?:\w+ )?(?:questions?|doubts?)|(?:strikes?|attacks?|raids?|bombings?)(?: on [\w.]+)? (?:will |has |have )?(?:deepen|sharpen|harden|expose|divide|stoke|test(?! (?:sites?|ranges?|facilit|cent))|serve)(?:s|d|ed)?\b|(?:oil|crude|gold) (?:gain|rise|fall|drop|slip|jump|climb|rall(?:y|ie)|slide|surge|tumble|sink|plunge|edge|dip)\w*|(?:violat\w+|breach\w*) (?:of )?international law|without (?:consulting|notifying|informing|(?:the )?approval)|(?:limited|little|no|minimal|economic) impact|(?:strikes?|attacks?|raids?|bombings?) (?:has |have )?costs?\b(?!.{0,20}\blives\b)|(?:shares|stocks|markets?|oil prices?|futures) (?:gain|rise|fall|drop|slip|jump|climb|rally|slide|surge|tumble|sink|plunge|edge|dip)\w*|(?:shares|stocks|markets?|oil prices?|futures) (?:open|close|end|finish|trade|start)\w* (?:\w+ )?(?:higher|lower|flat|mixed|up|down)|(?:ceasefire|truce)(?: is| appears to be| largely)* (?:holding|holds))\b/i;
// Follow-ups and explainers: not the first word on anything.
const FOLLOWUP_RE = /\b(?:what (?:to|we) know|what we don't know|what (?:the|it) \w+ shows?|explained|explainer|analysis|opinion|live updates?|q&a|timeline|in pictures|in photos|how \w+ (?:happened|unfolded)|what happens next|why it matters)\b|^\s*(?:why|how|what|who)\b/i;
/** An explainer, a round-up or a live page, not a report of something new. */
export const isExplainer = (text) => FOLLOWUP_RE.test(String(text || ''));
// The outlet's own "this is breaking" mark at the start of a post.
const TAG_RE = /^[^\p{L}\p{N}]*(?:breaking(?: news)?|just in|flash|urgent|developing)\b\s*[:\-–—|]?\s*/iu;

/** True when the post opens with the outlet's own BREAKING / JUST IN mark. */
export function taggedBreaking(text) {
  return TAG_RE.test(String(text || ''));
}

// Old news and anniversaries.
const OLD_RE = /\b(?:last (?:week|month|year)|yesterday|earlier this (?:week|month|year)|years? ago|anniversary|posthumous\w*)\b/i;
// "in 2024", "in March 2025": old news only when the year is past ("first
// attack in 2026" is this year's news; project review C3).
const YEAR_RE = /\bin (?:(?:january|february|march|april|may|june|july|august|september|october|november|december) )?(20\d\d)\b/gi;

/** The headline-ish text of a post (an article's title, a link card's title, or the post itself). */
function eventText(p) {
  if (p.source === 'news') return stripLinks(p.title || p.text).slice(0, 300);
  // Keep the outlet's own BREAKING / JUST IN mark in front, where isEventText looks for it.
  const tag = String(p.text || '').match(TAG_RE)?.[0] || '';
  return stripLinks(`${tag}${p.linkTitle || ''} ${String(p.text || '').slice(tag.length)}`).slice(0, 300);
}

// A headline that weighs the news instead of telling it: an explainer, what an event
// means for others, or one expert's view. Never an alert's headline (30 Dec 2026).
export const isAnalysis = (t) => FOLLOWUP_RE.test(t) || EFFECT_RE.test(t) || /\b(?:experts?|analysts?) (?:says?|said|warns?|believes?)\b/i.test(t);

/** Does this text report a concrete event that just happened? */
export function isEventText(text, now = new Date()) {
  const raw = String(text || '');
  const tagged = TAG_RE.test(raw);
  const t = raw.replace(TAG_RE, '');
  if (OLD_RE.test(t) || FOLLOWUP_RE.test(t) || EFFECT_RE.test(t)) return false;
  if ([...t.matchAll(YEAR_RE)].some((m) => Number(m[1]) < now.getUTCFullYear())) return false;
  if (isVolley(t)) return true;
  const m = EVENT_RE.exec(t);
  // The outlet itself says BREAKING or JUST IN (19 Dec 2026): that counts
  // without an event word, unless all it reports is a statement, a plan or a reaction.
  if (!m) return tagged && !SAYS_RE.test(t) && !MAYBE_RE.test(t) && !REACTION_RE.test(t);
  const before = t.slice(0, m.index);
  return !MAYBE_RE.test(before) && !REACTION_RE.test(before);
}
// Statements: "X says", "X told reporters".
const SAYS_RE = /\b(?:says?|said|saying|tells?|told|according to|claims?|insists?|announces? plans?)\b/i;

const timeOf = (p) => Date.parse(p.createdAt);

/**
 * Breaking? Returns {at (ms, when it broke), witnesses} or null.
 * `s` must be built over the last day of posts, so an older story isn't new.
 */
export function breakingOf(s, now, rules = BREAKING) {
  if (s.status === 'disputed' && !deniedBy(s)) return null;
  const t = now.getTime();
  const byTime = s.posts.filter((p) => !Number.isNaN(timeOf(p))).sort((a, b) => timeOf(a) - timeOf(b));
  const conflict = s.conflict;
  // A strike its own side announced counts from the outlets' first report of
  // it; if that alone didn't break, the independent reports still can.
  const at = brokeAt(byTime, conflict, breakingWitness, now, rules) ?? brokeAt(byTime, conflict, witnessOf, now, rules);
  if (at == null || at > t + 5 * 60_000 || t - at >= rules.lastsMinutes * 60_000) return null;
  return { at, witnesses: new Set(s.posts.map((p) => breakingWitness(p, conflict)).filter(Boolean)).size };
}

/** When enough of `witness`'s sources had reported the event, or null. */
function brokeAt(byTime, conflict, witness, now, rules) {
  // The first independent report anchors it; a side's claims may come before.
  const first = byTime.find((p) => witness(p, conflict));
  if (!first) return null;
  const start = timeOf(first);
  const seen = new Set();
  let reported = false;
  for (const p of byTime) {
    if (timeOf(p) < start) continue;
    if (timeOf(p) - start > rules.withinMinutes * 60_000) break;
    const w = witness(p, conflict);
    if (!w) continue;
    // A reaction naming the strike backs up a report of it, never stands in for one.
    const event = isEventText(eventText(p), now);
    if (!event && !answersStrike(eventText(p))) continue;
    reported ||= event;
    seen.add(w);
    if (reported && seen.size >= rules.witnesses) return timeOf(p);
  }
  // One early report, or one outlet's wrong clock, must not hide a burst (28 Dec
  // 2026: a story stamped an hour early kept the strike on Cuba from Breaking):
  // each source's first report of the event, the earliest left out, 4 of them in the window.
  const firsts = new Map();
  for (const p of byTime) {
    const w = witness(p, conflict);
    if (w && !firsts.has(w) && isEventText(eventText(p), now)) firsts.set(w, timeOf(p));
  }
  const burst = [...firsts.values()].slice(1, 1 + rules.burst);
  return burst.length === rules.burst && burst.at(-1) - burst[0] <= rules.withinMinutes * 60_000 ? burst.at(-1) : null;
}

/**
 * Hot? Returns {witnesses} or null. Hot means still developing (19 Dec 2026,
 * the editor picked it from how outlets use "Developing"): an independent source
 * reported a new event in the last 2 hours (the same event rules as
 * Breaking: no statements, plans, reactions or explainers), and enough
 * independent sources covered it in the last 6 hours. `need` is that bar for
 * the story's area (hotBar: a share of the outlets active there, at least 4);
 * at twice its topic's usual pace one fewer will do. `topicPace` is how fast
 * the storyline's topic runs against its usual (null when unknown).
 */
export function hotOf(s, now, { topicPace = null, rules = HOT, need = rules.witnesses } = {}) {
  if ((s.status === 'disputed' && !deniedBy(s)) || s.status === 'claimed') return null;
  const t = now.getTime();
  const recent = s.posts.filter((p) => t - timeOf(p) < rules.windowHours * HOUR && timeOf(p) <= t + 5 * 60_000);
  const fresh = recent.filter((p) => t - timeOf(p) < rules.activeHours * HOUR);
  if (!fresh.some((p) => witnessOf(p, s.conflict) && isEventText(eventText(p), now))) return null;
  const n = new Set(recent.map((p) => witnessOf(p, s.conflict)).filter(Boolean)).size;
  const paceNeed = Math.max(rules.paceWitnesses, need - 1);
  if (n >= need || (n >= paceNeed && topicPace != null && topicPace >= rules.pace)) return { witnesses: n };
  return null;
}

/**
 * How many independent sources make a story Hot in an area: a share of the
 * independent sources active there in the last 6 hours, at least 4 (19 Dec
 * 2026: 4 was a lot for East Asia and very little for US politics).
 */
export function hotBar(active, rules = HOT) {
  return Math.max(rules.witnesses, Math.round((active || 0) * rules.share));
}

/** 'breaking' | 'hot' | null, with the independent sources reporting it. */
export function alertOf(s, now, { topicPace = null, need } = {}) {
  const b = breakingOf(s, now);
  if (b) return { kind: 'breaking', outlets: b.witnesses, at: b.at };
  const hot = hotOf(s, now, { topicPace, need });
  return hot ? { kind: 'hot', outlets: hot.witnesses } : null;
}

/**
 * Who has reported a storyline, in the order they came in (30 Nov 2026,
 * from the Inspora review): one entry per independent source ('source', counts
 * toward Breaking/Hot), per side making a claim ('claim', never counts) and per
 * other voice ('other': analysts, partisan or state media from outside the
 * conflict; shows reach, doesn't count). Drawn as a row of squares.
 */
export function tallyOf(s, max = 12) {
  const byTime = s.posts.filter((p) => !Number.isNaN(timeOf(p))).sort((a, b) => timeOf(a) - timeOf(b));
  const seen = new Set();
  const out = [];
  for (const p of byTime) {
    const r = roleOf(p, s.conflict);
    const name = p.voice?.affiliation || p.voice?.name || p.handle || 'Unknown';
    const [kind, key] = r.witness ? ['source', r.witness] : r.claim ? ['claim', r.claim] : ['other', name];
    if (seen.has(`${kind}:${key}`)) continue;
    seen.add(`${kind}:${key}`);
    out.push({ kind, name, at: p.createdAt, ...(p.voice?.stateAffiliated && p.voice.country ? { country: p.voice.country } : {}), ...(r.claim ? { side: r.claim } : {}) });
  }
  // Sources first if we must cut, so the count never drops.
  if (out.length <= max) return out;
  const keep = new Set([...out.filter((x) => x.kind === 'source'), ...out.filter((x) => x.kind !== 'source')].slice(0, max));
  return out.filter((x) => keep.has(x));
}

/**
 * Every outlet on a storyline with all its reports, in the order they came in
 * (28 Dec 2026): `{ name, kind, country?, reports: [{ at, url, kind, text, side?, says?, as?, telegram?, early? }] }`.
 * `kind` as in tallyOf; an outlet with any independent report counts as
 * independent. `early`: before the story starts (storyStart), never "first".
 */
export function outletsOf(s) {
  const start = storyStart(s.posts).at;
  const rows = new Map();
  for (const p of s.posts.filter((x) => !Number.isNaN(timeOf(x))).sort((a, b) => timeOf(a) - timeOf(b))) {
    const r = roleOf(p, s.conflict);
    const name = p.voice?.affiliation || p.voice?.name || p.handle || 'Unknown';
    const kind = r.witness ? 'source' : r.claim ? 'claim' : 'other';
    const text = cleanHeadline(headlineOf(p), p) || headlineOf(p);
    // An outlet quoting Hezbollah or Hamas passes on their claim, not their country's.
    const says = { LB: /\bhezbollah\b/i.test(text) && 'Hezbollah', PS: /\bhamas\b/i.test(text) && 'Hamas' }[r.claim];
    const rep = {
      at: p.createdAt, url: p.url, kind, text,
      ...(r.claim ? { side: r.claim } : {}), ...(says ? { says } : {}),
      ...(r.witness && r.witness !== name ? { as: r.witness } : {}),
      ...(p.telegram ? { telegram: true } : {}),
      ...(timeOf(p) < start ? { early: true } : {}),
    };
    const o = rows.get(name) || { name, kind, ...(p.voice?.stateAffiliated && p.voice.country ? { country: p.voice.country } : {}), reports: [] };
    if (kind === 'source' || o.kind === 'other') o.kind = kind;
    if (!o.reports.some((x) => x.url === rep.url)) o.reports.push(rep);
    rows.set(name, o);
  }
  // By each one's first report on the story; one with only stray reports goes last.
  const key = (o) => Date.parse((o.reports.find((r) => !r.early) || { at: '9999-01-01' }).at);
  return [...rows.values()].sort((a, b) => key(a) - key(b));
}

/**
 * Who is covering a set of storylines: one row per source with the status of
 * the story behind each of its items, most items first ("coverage bars",
 * 30 Nov 2026). A side's own posts count as 'claimed'.
 */
export function coverageOf(stories, { top = 6 } = {}) {
  const rows = new Map();
  for (const s of stories) {
    for (const p of [...s.posts].sort((a, b) => timeOf(a) - timeOf(b))) {
      if (!p.voice) continue;
      const name = p.voice.affiliation || p.voice.name;
      if (!name) continue;
      const r = rows.get(name) || { name, items: [], ...(p.voice.stateAffiliated && p.voice.country ? { country: p.voice.country } : {}), ...(p.voice.lean ? { lean: p.voice.lean } : {}) };
      r.items.push(roleOf(p, s.conflict).claim ? 'claimed' : s.status);
      rows.set(name, r);
    }
  }
  return [...rows.values()].sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name)).slice(0, top);
}


/** How fast each topic under a node runs: posts in the last `paceHours` per hour against the rest of the day. */
function topicPaces(posts, h, now, rules = HOT, lookbackHours = BREAKING.lookbackHours) {
  const t = now.getTime();
  const counts = new Map();
  for (const p of posts) {
    const age = t - timeOf(p);
    if (!(age < lookbackHours * HOUR)) continue;
    for (const id of [p.topicId, ...h.ancestors(p.topicId)]) {
      const c = counts.get(id) || { recent: 0, earlier: 0 };
      if (age < rules.paceHours * HOUR) c.recent++; else c.earlier++;
      counts.set(id, c);
    }
  }
  const pace = new Map();
  for (const [id, c] of counts) {
    if (c.recent < rules.paceMinPosts) continue;
    const usual = c.earlier / (lookbackHours - rules.paceHours);
    pace.set(id, usual > 0 ? c.recent / rules.paceHours / usual : Infinity);
  }
  return pace;
}

/**
 * Breaking and hot updates under a node: breaking first, then most sources.
 * Each has `kind` ('breaking' | 'hot') and names the node its posts are mostly
 * about (a story, else a topic or region) so the map can point at it.
 */
export function alertNews({ posts, hierarchy: h, node, now, lookbackHours = BREAKING.lookbackHours, stories = dayStories({ posts, hierarchy: h, node, now, lookbackHours }) }) {
  const scope = new Set([node, ...h.descendants(node)]);
  const t = now.getTime();
  const recent = posts.filter((p) => scope.has(p.topicId) && t - timeOf(p) < lookbackHours * HOUR && timeOf(p) <= t + 5 * 60_000);
  const paces = topicPaces(recent, h, now);
  // The Hot bar per area: a region's own outlets (Middle East, US politics…), else the whole node's.
  const regions = regionsOf(h, node);
  const areaOf = (topicId) => regions.find((r) => r === topicId || h.descendants(r).includes(topicId)) || node;
  const active = new Map();
  for (const p of recent) {
    if (t - timeOf(p) >= HOT.windowHours * HOUR) continue;
    const w = witnessOf(p);
    if (!w) continue;
    const a = areaOf(p.topicId);
    if (!active.has(a)) active.set(a, new Set());
    active.get(a).add(w);
  }
  const needOf = (topicId) => hotBar(active.get(areaOf(topicId))?.size || 0);
  return stories
    .filter((s) => topicIn(s, scope))
    .map((s) => ({ s, a: alertOf(s, now, { topicPace: paces.get(mainTopic(s.posts)) ?? null, need: needOf(mainTopic(s.posts)) }) }))
    .filter((x) => x.a)
    .sort((x, y) => Number(y.a.kind === 'breaking') - Number(x.a.kind === 'breaking') || y.a.outlets - x.a.outlets || Date.parse(y.s.firstSeen) - Date.parse(x.s.firstSeen))
    .map(({ s, a }) => {
      const topicId = mainTopic(s.posts);
      const headline = alertHeadline(s, { kind: a.kind, now });
      return {
        id: s.lead.uri,
        kind: a.kind,
        headline,
        url: s.lead.url,
        outlets: a.outlets,
        // independent sources by name, for push notifications ("including Reuters and BBC")
        names: [...new Set(s.posts.filter((p) => (a.kind === 'breaking' ? breakingWitness : witnessOf)(p, s.conflict) && !p.voice.stateAffiliated).map((p) => p.voice.affiliation || p.voice.name).filter(Boolean))].slice(0, 3),
        uris: s.posts.map((p) => p.uri),
        tally: tallyOf(s),
        status: s.status,
        ...deniedOf(s, headline),
        firstSeen: startOf(s).firstSeen,
        ...(a.at ? { brokeAt: new Date(a.at).toISOString() } : {}),
        topicId,
        topicLabel: h.get(topicId).label,
        trail: trail(h, topicId).map((x) => x.id),
        // the story itself, for the panel the alert's Open button leads to
        // with the alert's headline, so the panel says what the pill said
        story: { ...storyCard(s), denied: undefined, ...deniedOf(s, headline), headline },
      };
    })
    // Nothing in the story but analysis to put on the alert: it isn't one.
    .filter((b) => !isAnalysis(b.headline));
}



/**
 * A segment's alerts plus the world's (src/world-news.js, 26 Dec 2026): those
 * filed under this segment that it doesn't already list, Breaking first.
 */
export function mergeAlerts(list, more, h, node) {
  if (!more.length) return list;
  const scope = new Set([node, ...h.descendants(node)]);
  const have = new Set(list.flatMap((b) => b.uris));
  const add = more.filter((b) => scope.has(b.topicId) && !b.uris.some((u) => have.has(u)) && !list.some((x) => sameHeadline(x.headline, b.headline)));
  return [...list, ...add.map(({ s: _s, reports: _r, ...b }) => b)]
    .sort((x, y) => Number(y.kind === 'breaking') - Number(x.kind === 'breaking') || y.outlets - x.outlets);
}

/**
 * The alert pill's list with a big event (src/big-events.js) at its head
 * (28 Dec 2026: on the day the US struck Cuba the pill led with "Polymarket
 * bets preceded Cuba strikes"). An event comes in once one of its own stories
 * is Breaking or Hot, and takes the stronger of the two. Breaking news from
 * elsewhere still comes first: it is new. The alerts themselves, and so the
 * pushes and posts, don't change.
 */
export function leadWithEvent(alerts, events = []) {
  // A sudden event (e.surge) leads for its whole first day: its Breaking ends after an hour, the event doesn't.
  const found = events.map((e) => ({ e, mine: alerts.filter((b) => isAboutEvent(b, e)) })).filter((x) => (x.mine.length || x.e.surge) && x.e.lines.length);
  if (!found.length) return alerts;
  const own = new Set(found.flatMap((x) => x.mine));
  const heads = found.map(({ e, mine }) => ({
    id: `event:${e.id}`, event: true, kind: mine.some((b) => b.kind === 'breaking') ? 'breaking' : 'hot',
    headline: e.name || `${e.label}: what's happening`, topicId: e.id, topicLabel: e.label, ...(e.surge ? { sudden: true } : {}), outlets: e.sources,
    since: e.lines.at(-1).at, latest: e.lines[0].at,
  // A sudden event's first day goes above an older one, however many sources that has gathered (Iran over Cuba).
  })).sort((a, b) => Number(Boolean(b.sudden)) - Number(Boolean(a.sudden)) || Number(b.kind === 'breaking') - Number(a.kind === 'breaking') || b.outlets - a.outlets);
  const elsewhere = alerts.filter((b) => b.kind === 'breaking' && !own.has(b));
  return [...elsewhere, ...heads, ...alerts.filter((b) => !elsewhere.includes(b))];
}

/** Whether an alert ({ topicId, headline }) is part of a big event: in its place, or naming it. */
export function isAboutEvent(b, e) {
  return b.topicId === e.id || Boolean(e.topics?.includes(b.topicId)) || new RegExp(`(?<![\\p{L}\\p{N}])${e.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(b.headline);
}

/**
 * A story's status and counts, said one way everywhere (UI review S1): the
 * alert pill, the summary, the story panel, Today's loop, the resting sheet
 * and the share card. Independent sources come from the story's source tally
 * (`tallyOf`); a side's own claims and outside voices are counted apart and
 * never as confirmation. `line` is the words: "Confirmed by 8 independent
 * sources", "2 independent sources", "1 side's claim". A story confirmed by a
 * side's claim plus one witness says exactly that, never "Confirmed by 1".
 */
export function storyFacts(x) {
  const t = x?.tally || [];
  const independent = t.filter((k) => k.kind === 'source').length;
  const claims = t.filter((k) => k.kind === 'claim').length;
  const other = t.filter((k) => k.kind === 'other').length;
  const n = `${independent} independent source${independent === 1 ? '' : 's'}`;
  const confirmed = x?.status === 'corroborated' || x?.status === 'official';
  const claimed = `${claims} side${claims === 1 ? "'s claim" : "s' claims"}`;
  let line = '';
  if (independent > 1) line = confirmed ? `Confirmed by ${n}` : n;
  else if (independent) line = confirmed && claims ? `${claimed} and ${n}` : n;
  else if (claims) line = claimed;
  else if (other) line = 'No independent source yet';
  return { status: x?.status || null, independent, claims, other, line };
}

/** Regions under a node that have their own map (Middle East, Eastern Europe…). */
export function regionsOf(h, root) {
  const under = new Set([root, ...h.descendants(root)]);
  // In the order the hierarchy file lists them.
  return [...h.nodes.keys()].filter((id) => under.has(id) && h.get(id).map && h.get(id).place);
}

/**
 * The world map: one bubble per region, adding up its places.
 * Same shape as liveView, so the page draws both the same way.
 */
export function worldView({ posts, hierarchy: h, node, now, windowHours = 1, lookbackHours = 24, stories = dayStories({ posts, hierarchy: h, node, now, lookbackHours }) }) {
  const areas = regionsOf(h, node).map((id) => {
    const v = liveView({ posts, hierarchy: h, node: id, now, windowHours, lookbackHours, stories });
    const count = v.areas.reduce((s, a) => s + a.count, 0);
    const perHour = v.areas.reduce((s, a) => s + a.perHour, 0);
    const usual = v.areas.reduce((s, a) => s + a.usualPerHour, 0);
    // a region takes the colour of its busiest place's top story (S3)
    const busiest = v.areas.filter((a) => a.count && a.status !== 'quiet').sort((a, b) => b.count - a.count)[0];
    const status = !count ? 'quiet' : busiest ? busiest.status : 'reported';
    return {
      id,
      region: true,
      label: h.get(id).label,
      place: h.get(id).place,
      count,
      perHour: Math.round(perHour * 10) / 10,
      usualPerHour: Math.round(usual * 10) / 10,
      pace: usual > 0 ? Math.round((perHour / usual) * 10) / 10 : null,
      status,
      busiest: v.areas.filter((a) => a.count).slice(0, 3).map((a) => a.label),
      storylines: [],
    };
  });
  const scope = new Set([node, ...h.descendants(node)]);
  const regionOf = (topicId) => regionsOf(h, node).find((r) => r === topicId || h.descendants(r).includes(topicId)) || null;
  const lookStart = now.getTime() - lookbackHours * HOUR;
  const feed = posts
    .filter((p) => scope.has(p.topicId) && Date.parse(p.createdAt) >= lookStart)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 30)
    .map((p) => ({ ...postLine(p, h), area: regionOf(p.topicId) }));
  return {
    generatedAt: now.toISOString(),
    node: { id: node, label: 'the world' },
    windowHours,
    links: [],
    areas: areas.sort((a, b) => b.count - a.count),
    other: 0,
    feed,
  };
}

/**
 * A view built on the server (views.json) with the posts that reached the
 * page live since then added on top: each one goes to the top of the feed and
 * counts towards its bubble, so it shows and flashes at once. The stories
 * themselves are regrouped by the server's next views (every 3 minutes).
 * `view` is left as it is.
 */
export function overlayLive(view, posts, { hierarchy: h, node, world, since, now = new Date() }) {
  const t = now.getTime();
  const scope = new Set([node, ...h.descendants(node)]);
  const regionOf = (topicId) => regionsOf(h, node).find((r) => r === topicId || h.descendants(r).includes(topicId)) || null;
  const known = new Set(view.feed.map((p) => p.uri));
  const added = posts
    .filter((p) => !known.has(p.uri) && scope.has(p.topicId) && Date.parse(p.createdAt) > since && Date.parse(p.createdAt) <= t + 5 * 60_000)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  if (!added.length) return view;
  const lines = added.map((p) => ({ ...postLine(p, h), area: world ? regionOf(p.topicId) : childOf(h, p.topicId, node) }));
  const areas = view.areas.map((a) => {
    const mine = lines.filter((p) => p.area === a.id);
    if (!mine.length) return a;
    const latest = [a.latest, ...mine.map((p) => p.at)].filter(Boolean).sort().at(-1);
    return { ...a, count: a.count + mine.length, latest, status: a.status === 'quiet' ? 'reported' : a.status };
  });
  return { ...view, areas, feed: [...lines, ...view.feed].slice(0, 30) };
}

/**
 * A pause for long loops: after about 30 ms of work it waits for the next
 * turn of the event loop, so a browser can draw and answer taps while a
 * day of posts is matched (one long task froze phones for seconds).
 */
export function breather(sliceMs = 30, clock = () => performance.now()) {
  let start = clock();
  return async () => {
    if (clock() - start < sliceMs) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
    start = clock();
  };
}

/**
 * Keeps the posts for a topic and takes new ones as they arrive.
 * @param {object} o
 * @param {import('./bsky.js?v=542277c95f').BskyClient} o.client
 * @param {ReturnType<import('./hierarchy.js?v=542277c95f').makeHierarchy>} o.hierarchy
 * @param {import('./voices.js?v=542277c95f').Voice[]} o.voices
 * @param {string} o.node
 */
export function makeLive({ client, hierarchy: h, voices, node = 'geopolitics', lookbackHours = 24, loadNews = async () => null, loadViews = null, moreAlerts = [] }) {
  let posts = [];
  let voiceIndex = new Map();
  let meta = { voices: 0, articles: 0, outlets: 0, newsUpdatedAt: null, missingVoices: [], errors: [] };
  let alertCache = { key: null, list: [] };
  // The segment's storylines, grouped once for every view of the same posts and minute.
  let storyCache = { key: null, list: [] };
  const storiesFor = (now) => {
    const key = `${posts.length}|${posts.at(-1)?.uri}|${Math.floor(now.getTime() / 60_000)}`;
    if (storyCache.key !== key) storyCache = { key, list: dayStories({ posts, hierarchy: h, node, now, lookbackHours }) };
    return storyCache.list;
  };
  // Each post's topic matches, kept between reloads: the 10-minute reload
  // only has to match the posts that are new since the last one.
  const matches = new Map();
  // The server's views for this segment (src/views.js), while they are fresh:
  // then the page needs neither the day's posts nor the grouping, only the
  // posts that arrive live. null: the page builds its own views.
  let served = null;
  let fullAt = 0;
  // A full reload builds every view on this device; with the server's views
  // in use it isn't needed, and without them once every 10 minutes is enough.
  const FULL_EVERY_MS = 9 * 60_000;
  const recentLive = (now) => posts.filter((p) => p.source === 'live' && Date.parse(p.createdAt) >= now - lookbackHours * HOUR);

  return {
    /**
     * Load the day: the server's views when they are fresh (views.json),
     * otherwise the posts themselves (snapshot or Bluesky), at most once
     * every 9 minutes unless `force`.
     */
    async load(now = new Date(), { force = false } = {}) {
      if (loadViews) {
        let doc = null;
        try {
          doc = await loadViews();
        } catch {
          doc = null;
        }
        const seg = servedSegment(doc, node, now);
        if (seg) {
          served = seg;
          fullAt = 0; // if the views go stale, the next load is a full one
          // Jetstream needs the voices' DIDs: views.json carries them (the snapshot's profiles).
          if (!voiceIndex.size) {
            const known = new Map((doc.profiles || []).map((p) => [String(p.handle).toLowerCase(), p]));
            voiceIndex = byDid(voicesFor(voices, h, node).map((v) => {
              const p = v.did ? null : known.get(String(v.handle).toLowerCase());
              return v.did || p ? { ...v, did: v.did || p.did, verified: Boolean(p?.verified) } : v;
            }));
          }
          // Keep only what arrived live; the day's posts are in the views.
          posts = recentLive(now);
          const any = viewOf(seg, 'world', '1h');
          if (any) meta = { ...meta, voices: any.voices, articles: any.articles, outlets: any.outlets, newsUpdatedAt: any.newsUpdatedAt, missingVoices: any.missingVoices || [], errors: [] };
          return;
        }
        served = null;
      }
      if (loadViews && !force && fullAt && now - fullAt < FULL_EVERY_MS) return;
      fullAt = now.getTime();
      let news = null;
      const newsErrors = [];
      try {
        news = await loadNews();
      } catch (err) {
        newsErrors.push(`news: ${err.message}`);
      }
      const brief = await buildBrief({
        news: news || undefined,
        client,
        hierarchy: h,
        node,
        voices,
        now,
        since: new Date(now - lookbackHours * HOUR),
        search: false,
        perVoice: KEEP_PER_VOICE,
        cache: matches,
        pause: breather(),
        storylines: false, // view() groups its own stories
      });
      voiceIndex = byDid(brief.voices);
      // Posts that arrived live and the reload didn't bring back: kept while
      // they are inside the look-back window (a tab left open for days drops them).
      const known = new Set(brief.posts.map((q) => q.uri));
      const live = recentLive(now).filter((p) => !known.has(p.uri));
      posts = [...brief.posts, ...live];
      const articles = brief.posts.filter((p) => p.source === 'news');
      meta = {
        voices: brief.voices.length,
        articles: articles.length,
        outlets: new Set(articles.map((p) => p.did)).size,
        newsUpdatedAt: news?.generatedAt || null,
        missingVoices: brief.missingVoices,
        errors: [...newsErrors, ...brief.errors],
      };
    },
    /** True while the views come from the server (views.json). */
    served: () => Boolean(served),
    /** DIDs to ask Jetstream for. */
    dids: () => [...voiceIndex.keys()],
    /** A post from Jetstream. Returns true if it's on topic and was added. */
    add(post) {
      const voice = voiceIndex.get(post.did);
      if (!voice || posts.some((p) => p.uri === post.uri)) return false;
      const hits = h.classify(post, node, voice);
      if (!hits.length) return false;
      const [ranked] = rankPosts([{ ...post, handle: post.handle || voice.handle, displayName: post.displayName || voice.name }], {
        voices: voiceIndex,
      });
      posts.push({ ...ranked, topicId: hits[0].id, conflict: conflictOfNode(h, hits[0].id), topicIds: hits.map((m) => m.id), matchedTerms: hits.flatMap((m) => m.terms) });
      return true;
    },
    /** Regions with a map, for the view switcher. */
    regions: () => regionsOf(h, node).map((id) => ({ id, label: h.get(id).label, map: h.get(id).map })),
    /** Broad topics in a region, with their stories (for links and checking URLs). */
    // A segment with its own home map (US politics) has topics right on it
    // (Elections, States); their region is "world", the home view.
    topics: () => [...(h.get(node).map ? [node] : []), ...regionsOf(h, node)]
      .flatMap((r) => mapChildren(h, r).filter((id) => isTopic(h, id))
        .map((id) => ({ id, label: h.get(id).label, region: r === node ? 'world' : r, stories: mapChildren(h, id) }))),
    /** The home map's id: the world for Geopolitics, the US for US politics. */
    home: () => h.get(node).map || 'world',
    /** The day's biggest stories under the segment (three, or `n`), one per place, for the guided tour and "Today's loop". */
    tour: ({ now = new Date(), n = 3 } = {}) => {
      if (served?.tour) return served.tour.slice(0, n);
      const seen = new Set();
      return regionSummary({ posts, hierarchy: h, node, now, lookbackHours, topN: n * 3, stories: storiesFor(now) }).top
        .filter((x) => x.topicId && x.topicId !== node && !seen.has(x.topicId) && seen.add(x.topicId))
        .slice(0, n);
    },
    /**
     * The outlets on each of the day's stories, by the story's lead post:
     * { uri: outletsOf(story) }. Null while the views come from the server, which
     * writes the same in reports.json (server/views-run.js).
     */
    reports: ({ now = new Date() } = {}) => (served ? null : Object.fromEntries([
      ...storiesFor(now).map((s) => [s.lead.uri, outletsOf(s)]),
      ...moreAlerts.filter((b) => b.reports && (b.topicId === node || h.descendants(node).includes(b.topicId))).map((b) => [b.id, b.reports]),
    ])),
    /** The segment's storylines, for the server's big events (src/big-events.js); null while the views come from the server. */
    stories: ({ now = new Date() } = {}) => (served ? null : storiesFor(now)),
    /**
     * The page for a big event in a place (src/big-events.js), or null. Only from
     * the server's views: a phone building its own shows the place's stories as before.
     */
    event: (id) => served?.events?.find((e) => e.id === id) || null,
    /** A view's Breaking and Hot, the big event first (leadWithEvent). */
    withEvent: (alerts) => leadWithEvent(alerts, served?.events || []),
    /** Strikes several channels name before outlets confirm them (src/early-reports.js), from the server's views; an hour at most. */
    early: (now = new Date()) => (served?.early || []).filter((e) => now - Date.parse(e.latest) < 3_600_000),
    /** Region > topic > story for a node, for breadcrumbs. */
    trail: (id) => trail(h, id),
    /** The 3D model a node is drawn as (the White House…), or null. */
    iconOf: (id) => (h.nodes.has(id) ? h.get(id).icon : null),
    /** A story's status and counts in words (storyFacts). */
    facts: storyFacts,
    /** Lon/lat of a node on the map, or null. */
    placeOf: (id) => (h.nodes.has(id) ? h.get(id).place : null),
    /** Where a view's bubbles sit (lon/lat): a node's mapped children, or each region on the world map. */
    bubblePlaces(view) {
      const ids = view === 'world' ? (h.get(node).map ? mapChildren(h, node) : regionsOf(h, node)) : h.nodes.has(view) ? mapChildren(h, view) : [];
      return ids.map((id) => h.get(id).place).filter(Boolean);
    },
    /**
     * region: a region node id, a broad topic id (one bubble per story),
     * or "world" for one bubble per region.
     */
    view({ now = new Date(), windowHours = 1, region = 'world' } = {}) {
      const world = region === 'world' || !h.nodes.has(region) || !(h.get(region).map || isTopic(h, region));
      // A segment with its own map (US politics) shows its own children at
      // home; Geopolitics shows one bubble per region on the world map.
      const home = world && h.get(node).map;
      // Built on the server: draw it, with the posts that came in live since.
      const ready = served && viewOf(served, world ? 'world' : region, windowKey(windowHours));
      // Live posts from up to 5 minutes before the views were built may not be
      // in them yet (the server builds them after each 3-minute poll); one that
      // is will be in the feed, which overlayLive checks.
      if (ready) return overlayLive(ready, posts, { hierarchy: h, node: world ? node : region, world: world && !home, since: Date.parse(served.generatedAt) - 5 * 60_000, now });
      const stories = storiesFor(now);
      const args = { posts, hierarchy: h, now, windowHours, lookbackHours, stories };
      const v = world && !home ? worldView({ ...args, node }) : liveView({ ...args, node: world ? node : region });
      const summary = world && !home ? null : regionSummary({ posts, hierarchy: h, node: world ? node : region, now, lookbackHours, stories });
      // Breaking and hot news anywhere we follow (the live pill), and which bubbles
      // they sit under. Worked out over the last day, so kept for a minute.
      const key = `${posts.length}|${posts.at(-1)?.uri}|${Math.floor(now.getTime() / 60_000)}`;
      if (alertCache.key !== key) alertCache = { key, list: mergeAlerts(alertNews({ posts, hierarchy: h, node, now, stories }), moreAlerts, h, node) };
      // On the world map the pill lists everything; inside a region or topic
      // only what sits under it (30 Nov 2026).
      const here = (b) => world || b.trail.includes(region);
      const breaking = alertCache.list.filter((b) => b.kind === 'breaking' && here(b));
      const hot = alertCache.list.filter((b) => b.kind === 'hot' && here(b));
      for (const a of v.areas) {
        a.breaking = breaking.filter((b) => b.trail.includes(a.id)).length;
        a.hot = hot.filter((b) => b.trail.includes(a.id)).length;
      }
      return { ...v, summary, breaking, hot, ...meta };
    },
  };
}
