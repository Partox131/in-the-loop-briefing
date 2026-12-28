// One page for a whole big event (28 Dec 2026, the day the US struck Cuba).
//
// A tap on Cuba opened one story, the announcement, while 54 stories about the
// strikes had two or more independent sources. When one place has that many,
// it gets an event: a name, when it began, and one line per development,
// newest first, with near-identical stories joined into one.
//
//   big      6+ stories in the place with 3 independent sources and 12+ with 2,
//            in the last day. The next busiest place that day had 4 and 8. Once
//            open it stays until it drops under 3 and 6 (`stay`), a week at most.
//   began    the first of 5 independent sources reporting something that
//            happened there within 30 minutes.
//   repeats  a headline that adds nothing to the first reports ("Trump says US
//            has carried out strike on Cuba") joins them; two that share their
//            new words join each other.
//   key      the 8 best covered lines and the first one: "How it unfolded" shows
//            these, and the rest on request.
//   older    lines from before the last day are kept from the run before
//            (`previous`, a small file on the server).
//   name     the phrase the event's headlines use most ("US strikes on Cuba").
//
// Rules only, no AI. Headlines never come from Telegram (its terms). Browser-safe.

import { alertHeadline, cleanHeadline, firstSentence, isEventText, isExplainer, isTopic, looksLikeHeadline, outletsOf, placeOf, plainHeadline, startOf, storyCard, topicIn, witnessOf } from './live.js?v=c3e0820bc7';
import { USA, WORLD } from './places.js?v=c3e0820bc7';
import { wordsOf } from './similar.js?v=c3e0820bc7';
import { isOpinion, storyOf } from './storylines.js?v=c3e0820bc7';

const MIN = 60_000;
const HOUR = 60 * MIN;
const NAME_SHARE = 0.25;
const SAME_SHARE = 0.4;
const OTHER_START_SHARE = 0.6;
const COMMON_SHARE = 0.08;
const BROAD_SHARE = 0.015;
export const BIG_EVENT = { wide: 6, multi: 12, stay: { wide: 3, multi: 6 }, burst: 5, burstMinutes: 30, firstHours: 2, lookbackHours: 24, days: 7, keyLines: 8, max: 60 };

const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const anyOf = (list) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'iu');
const US_RE = anyOf([...USA, 'us', 'rubio', 'hegseth', 'vance', 'senate', 'senator', 'khanna', 'lawmakers', 'miami', 'america']);
const WORLD_RE = anyOf([...WORLD, 'un', 'un chief', 'guterres', 'world', 'global', 'mexico', 'canada', 'carney', 'turkey', 'nato']);
const LIFE_RE = /\b(?:stocks?|markets?|dollar|oil prices?|gold|futures|investors?|shares|flights?|airlines?|airspace|travel(?:l?ers?)?|tourists?|shelter in place|evacuat\w*|lufthansa|skies|companies|economy|economic)\b/i;
// Pages that sum up the event rather than add to it.
const ROUNDUP_RE = /\b(?:live(?: updates?| blog)?|replay|watch|podcast|what (?:we|to) know|at a glance|in maps|key (?:points|takeaways)|recap|newsletter|(?:a |the )?(?:brief )?history of|world (?:governments |leaders )?reacts?|reactions? to|briefing|opinion|editorial)\b\s*[:|–-]?|\?$/i;

const timeOf = (p) => Date.parse(p.createdAt);
const witnesses = (s) => new Set(s.posts.map((p) => witnessOf(p, s.conflict)).filter(Boolean)).size;
/** An item's own headline, null for Telegram's and for text that doesn't read like one. */
function headOf(p) {
  if (p.telegram) return null;
  const h = cleanHeadline(firstSentence(p.title || p.linkTitle || String(p.text || '').split('\n')[0]), p);
  return looksLikeHeadline(h) ? h : null;
}

/** The first two independent outlets on a story, in the order they reported. */
const namesOf = (s) => [...new Set([...s.posts].sort((a, b) => timeOf(a) - timeOf(b)).filter((p) => witnessOf(p, s.conflict)).map((p) => p.voice.affiliation || p.voice.name))].slice(0, 2);

/** A story's line on the page: worded like an alert, never Telegram's words, never an opinion piece; null when it has none. */
function lineOf(s, now) {
  const posts = s.posts.filter((p) => !p.telegram && !isOpinion(p) && headOf(p));
  if (!posts.length) return null;
  const t = alertHeadline({ ...s, posts, lead: posts[0] }, { kind: 'hot', now });
  return looksLikeHeadline(t) ? t : null;
}

/** When the event began: the first item of a burst of independent sources, or null. */
export function beganAt(posts, now, rules = BIG_EVENT) {
  const seen = posts.map((p) => ({ at: timeOf(p), w: witnessOf(p), h: headOf(p) }))
    .filter((x) => x.w && x.h && isEventText(x.h, now)).sort((a, b) => a.at - b.at);
  for (let i = 0; i < seen.length; i++) {
    const who = new Set();
    for (let j = i; j < seen.length && seen[j].at - seen[i].at <= rules.burstMinutes * MIN; j++) who.add(seen[j].w);
    if (who.size >= rules.burst) return seen[i].at;
  }
  return null;
}

const THING_RE = /\b(?:strikes?|airstrikes?|attacks?|war|invasion|coup|earthquake|quake|explosions?|blasts?|ceasefire|truce|election|protests?|shooting|crash|bombings?|siege|raid|blockade|hurricane|flood(?:s|ing)?|fires?|talks|assassination|resignation|offensive|incursion)\b/i;
const EDGE_RE = /^(?:the|a|an|of|on|in|at|to|and|after|as|by|for|from|with|over|its|says?|said|has|have|is|are|was|were|will|that|amid|against|following|new|latest)$/i;
const VERB_RE = /\b(?:says?|said|condemns?|warns?|after|amid|has|have|is|are|was|were|launch(?:es|ed)?|hits?|will|react\w*|follow\w*|calls?|urges?|over|by|to)\b/i;

/** The words the event's headlines use most for it: a thing that happened and the place ("US strikes on Cuba"), or null. */
export function nameOf(heads, isPlace) {
  const count = new Map();
  for (const h of heads) {
    const words = h.replace(/[’']s\b/g, '').replace(/\bU\.S\./g, 'US').split(/[\s,:;"“”‘’'()–—]+/).filter(Boolean);
    const mine = new Set();
    for (let n = 3; n <= 5; n++) for (let i = 0; i + n <= words.length; i++) {
      const w = words.slice(i, i + n);
      if (EDGE_RE.test(w[0]) || EDGE_RE.test(w[n - 1])) continue;
      const t = w.join(' ').replace(/[.!?]+$/, '');
      if (VERB_RE.test(t) || !THING_RE.test(t) || !isPlace(t)) continue;
      // "strikes on Cuba", never "strikes Cuba" cut out of a sentence
      if (!/\b(?:on|in|at|against|near)\b/i.test(t)) continue;
      mine.add(t);
    }
    for (const t of mine) {
      const k = t.toLowerCase();
      if (!count.has(k)) count.set(k, { n: 0, as: new Map() });
      const c = count.get(k);
      c.n++;
      c.as.set(t, (c.as.get(t) || 0) + 1);
    }
  }
  const all = [...count.values()].filter((c) => c.n >= 3)
    .map((c) => ({ n: c.n, t: [...c.as].sort((a, b) => b[1] - a[1])[0][0] })).sort((a, b) => b.n - a.n);
  let best = all[0];
  if (!best) return null;
  // Who did it, when a good part of them say so: "strikes on Cuba" → "US strikes on Cuba".
  for (;;) {
    const longer = all.find((x) => x.t.toLowerCase().endsWith(` ${best.t.toLowerCase()}`) && x.n >= best.n * NAME_SHARE);
    if (!longer) break;
    best = longer;
  }
  return best.t.charAt(0).toUpperCase() + best.t.slice(1);
}

const place = (h, id) => {
  const n = h.get(id);
  const inc = [n.label.toLowerCase(), ...(n.topic?.include || [])].filter((t) => !/^[#=]/.test(t) && !t.includes('*'));
  return anyOf(inc);
};

/** What a development is about, for the page's filters: 'place', 'us', 'world' or 'life' (travel and markets). */
export function groupOf(head, isPlace) {
  if (LIFE_RE.test(head)) return 'life';
  // Who acts comes first in a headline: "Mexico urges immediate halt to US military action in Cuba".
  const at = (re) => { const m = re.exec(head); return m ? m.index : Infinity; };
  const spots = [['place', at(isPlace)], ['us', at(US_RE)], ['world', at(WORLD_RE)]].sort((a, b) => a[1] - b[1]);
  // The place is in the world list too: on a tie it is the place.
  return spots[0][1] === Infinity ? 'world' : spots[0][0];
}

/**
 * Joins stories that tell the same development, oldest first. `known`: words
 * most of the first reports used, so sharing them means nothing. `broad`: every
 * word several of them used: a report of the event with nothing beyond those
 * repeats it. `old`: lines from the run before that are leaving the last day.
 */
function joinRepeats(list, { known, broad, old, firstEnd, now }) {
  const newsOf = (words) => new Set(words.filter((w) => !known.has(w)));
  const out = old.map((line) => ({ parts: [], line, news: newsOf(wordsOf(line.headline)) }));
  for (const x of list) {
    const news = newsOf(x.words);
    // In the first hours outlets word one event many ways; a quote is somebody's answer to it.
    const spare = x.at < firstEnd && !/[:"“‘]/.test(x.head) ? 3 : 2;
    const again = news.size < 2 || (isEventText(x.head, now) && new Set(x.words.filter((w) => !broad.has(w))).size < spare);
    const same = again ? out[0] : out.find((o) => {
      const common = [...news].filter((w) => o.news.has(w)).length;
      // "France says … violate international law" and "UN chief: … violation of
      // international law" start with different names: two reactions, not one.
      const [a] = news, [b] = o.news;
      const share = o.news.has(a) || news.has(b) ? SAME_SHARE : OTHER_START_SHARE;
      return common >= 2 && common / Math.min(news.size, o.news.size) >= share;
    });
    if (same) same.parts.push(x);
    else out.push({ parts: [x], news });
  }
  return out;
}

/**
 * The big events among a segment's stories.
 * @param {object} o
 * @param {Array} o.stories     the segment's storylines (dayStories)
 * @param {Array} [o.extra]     other segments' storylines: one naming the place joins ("Khanna calls for impeachment after Cuba strike")
 * @param {Array} [o.previous]  what the last run returned: its events stay open longer and keep the lines older than a day
 * @returns {Array<{ event: object, reports: object, known: string[], broad: string[] }>} `reports`: who reported each line, for reports.json
 */
export function bigEvents({ stories, extra = [], hierarchy: h, node, now, previous = [], rules = BIG_EVENT }) {
  const under = new Set([node, ...h.descendants(node)]);
  const byPlace = new Map();
  for (const s of stories) {
    const topic = topicIn(s, under);
    const id = topic && placeOf(h, topic, under);
    if (!id || isTopic(h, id) || h.get(id).map) continue;
    if (!byPlace.has(id)) byPlace.set(id, []);
    byPlace.get(id).push(s);
  }
  const out = [];
  for (const [id, mine] of byPlace) {
    const old = previous.find((e) => e.event.id === id && now - Date.parse(e.event.since) < rules.days * 24 * HOUR);
    const n = mine.map(witnesses);
    const wide = n.filter((x) => x >= 3).length, multi = n.filter((x) => x >= 2).length;
    const bar = old ? rules.stay : rules;
    if (wide < bar.wide || multi < bar.multi) continue;
    const isPlace = place(h, id);
    const posts = mine.flatMap((s) => s.posts);
    const since = old ? Date.parse(old.event.since) : beganAt(posts, now, rules);
    if (since) out.push(eventOf({ id, mine, extra, h, isPlace, since, old, now, rules, posts }));
  }
  return out;
}

function eventOf({ id, mine, extra, h, isPlace, since, old, now, rules, posts }) {
  // A first word from Telegram or a side can come minutes before the first independent source.
  const from = since - rules.burstMinutes * MIN;
  const mineSince = posts.filter((p) => timeOf(p) >= from);
  const heads = mineSince.map(headOf).filter(Boolean);
  let known, broad;
  if (old) [known, broad] = [new Set(old.known), new Set(old.broad)];
  else {
    const first = mineSince.filter((p) => timeOf(p) < since + rules.firstHours * HOUR).map(headOf).filter(Boolean);
    const freq = new Map();
    for (const t of first) for (const w of new Set(wordsOf(t))) freq.set(w, (freq.get(w) || 0) + 1);
    const over = (share) => new Set([...freq].filter(([, c]) => c >= Math.max(2, first.length * share)).map(([w]) => w));
    [known, broad] = [over(COMMON_SHARE), over(BROAD_SHARE)];
  }
  const ids = new Set(posts.map((p) => p.uri));
  const others = extra.filter((s) => !s.posts.some((p) => ids.has(p.uri)) && isPlace.test(plainHeadline(s) || ''));
  const list = [];
  for (const s0 of [...mine, ...others]) {
    const own = s0.posts.filter((p) => timeOf(p) >= from);
    if (!own.length) continue;
    const s = own.length === s0.posts.length ? s0 : storyOf([...own], s0.matchedByText);
    if (witnesses(s) < 2) continue;
    const head = lineOf(s, now);
    if (!head || isExplainer(head) || ROUNDUP_RE.test(head)) continue;
    list.push({ s, own: s !== s0 || others.includes(s0), head, words: wordsOf(head), at: Date.parse(startOf(s).firstSeen) });
  }
  list.sort((a, b) => a.at - b.at);
  // A line about to leave the last day would lose its first reports: from here it is kept as it was.
  const leaving = now - (rules.lookbackHours - 1) * HOUR;
  const oldLines = (old?.event.lines || []).filter((l) => Date.parse(l.at) < leaving).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const reports = {};
  let lines = joinRepeats(list, { known, broad, old: oldLines, firstEnd: since + rules.firstHours * HOUR, now }).map(({ parts, line }) => {
    if (!parts.length) return { ...line, story: undefined }; // no longer among the day's stories: its headline and link stay
    const best = [...parts].sort((a, b) => witnesses(b.s) - witnesses(a.s))[0];
    const s = parts.length > 1 ? storyOf([...new Map(parts.flatMap((x) => x.s.posts).map((p) => [p.uri, p])).values()], true) : best.s;
    const n = witnesses(s);
    const mixed = parts.length > 1 || best.own;
    const rep = mixed ? `event:${s.lead.uri}` : s.lead.uri;
    if (mixed) reports[rep] = outletsOf(s);
    const link = s.posts.filter((p) => !p.telegram).find((p) => headOf(p) === best.head) || s.posts.find((p) => !p.telegram);
    const now1 = { at: startOf(s).firstSeen, headline: best.head, url: link.url, group: groupOf(best.head, isPlace), independent: n, names: namesOf(s), status: s.status, ...(s.claimedBy?.length ? { claimedBy: s.claimedBy } : {}) };
    const kept = line && line.independent >= n ? { ...now1, ...line } : { ...now1, ...(line ? { at: line.at } : {}) };
    return { ...kept, key: undefined, story: { ...storyCard(s), headline: kept.headline, rep } };
  });
  lines.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const ranked = lines.slice(1).sort((a, b) => b.independent - a.independent || Date.parse(b.at) - Date.parse(a.at));
  const key = new Set([lines[0], ...ranked.slice(0, rules.keyLines)]);
  if (lines.length > rules.max) {
    const keep = new Set([lines[0], ...ranked.slice(0, rules.max - 1)]);
    lines = lines.filter((l) => keep.has(l));
  }
  const day = mineSince.filter((p) => now - timeOf(p) < rules.lookbackHours * HOUR);
  const event = {
    id, label: h.get(id).label,
    name: old?.event.name || nameOf(heads, (t) => isPlace.test(t)),
    since: new Date(since).toISOString(),
    posts: day.length,
    sources: new Set(day.map((p) => p.voice?.affiliation).filter(Boolean)).size,
    // newest first
    lines: lines.reverse().map((l) => (key.has(l) ? { ...l, key: true } : l)),
  };
  return { event, reports, known: [...known], broad: [...broad] };
}
