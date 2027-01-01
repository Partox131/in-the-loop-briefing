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
//   surge    a sudden event opens its page within the hour (1 Jan 2027, the US and
//            Israeli strikes on Iran): 10 independent sources reporting something
//            that happened there within an hour, 4 times its usual hour, and
//            headlines that share a name for it. It stays
//            for its first day, then by the bar above. The only way in for a broad
//            topic with its own map ("War in Iran"), which is busy every day.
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

import { clearHeadline as lineOf, headOf, isEventText, isExplainer, isTopic, outletsOf, placeOf, plainHeadline, startOf, storyCard, topicIn, witnessOf } from './live.js?v=4d5ef2c1e5';
import { USA, WORLD } from './places.js?v=4d5ef2c1e5';
import { strikePlaces } from './same-strike.js?v=4d5ef2c1e5';
import { wordsOf } from './similar.js?v=4d5ef2c1e5';
import { storyOf } from './storylines.js?v=4d5ef2c1e5';

const MIN = 60_000;
const HOUR = 60 * MIN;
const NAME_SHARE = 0.25;
const SAME_SHARE = 0.4;
const OTHER_START_SHARE = 0.6;
const COMMON_SHARE = 0.08;
const BROAD_SHARE = 0.015;
const EARLY_SHARE = 0.15;
export const BIG_EVENT = { wide: 6, multi: 12, stay: { wide: 3, multi: 6 }, burst: 5, burstMinutes: 30, firstHours: 2, lookbackHours: 24, days: 7, keyLines: 8, max: 60, surge: { sources: 10, minutes: 60, times: 4, usualHours: 12, staysHours: 24 } };

const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const anyOf = (list) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'iu');
const US_RE = anyOf([...USA, 'us', 'rubio', 'hegseth', 'vance', 'senate', 'senator', 'khanna', 'lawmakers', 'miami', 'america']);
const WORLD_RE = anyOf([...WORLD, 'un', 'un chief', 'guterres', 'world', 'global', 'mexico', 'canada', 'carney', 'turkey', 'nato']);
const LIFE_RE = /\b(?:stocks?|markets?|dollar|oil prices?|gold|futures|investors?|shares|flights?|airlines?|airspace|travel(?:l?ers?)?|tourists?|shelter in place|evacuat\w*|lufthansa|skies|companies|economy|economic)\b/i;
// Pages that sum up the event rather than add to it.
const ROUNDUP_RE = /\b(?:live(?: updates?| blog)?|replay|watch|podcast|what (?:we|to) know|at a glance|in maps|key (?:points|takeaways)|recap|newsletter|(?:a |the )?(?:brief )?history of|world (?:governments |leaders )?reacts?|reactions? to|briefing|opinion|editorial)\b\s*[:|–-]?|\?$/i;

const timeOf = (p) => Date.parse(p.createdAt);
const witnesses = (s) => new Set(s.posts.map((p) => witnessOf(p, s.conflict)).filter(Boolean)).size;
/** The first two independent outlets on a story, in the order they reported. */
const namesOf = (s) => [...new Set([...s.posts].sort((a, b) => timeOf(a) - timeOf(b)).filter((p) => witnessOf(p, s.conflict)).map((p) => p.voice.affiliation || p.voice.name))].slice(0, 2);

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

/**
 * When a place suddenly got busy: the start of the first hour in which enough
 * independent sources reported something that happened there, far more than in
 * its usual hour; or null.
 */
export function surgeAt(posts, now, rules = BIG_EVENT) {
  const { sources, minutes, times, usualHours } = rules.surge;
  const seen = posts.map((p) => ({ at: timeOf(p), w: witnessOf(p), h: headOf(p) }))
    .filter((x) => x.w && x.h && x.at <= now.getTime() + 5 * MIN && isEventText(x.h, now)).sort((a, b) => a.at - b.at);
  const count = (from, to) => new Set(seen.filter((x) => x.at >= from && x.at < to).map((x) => x.w)).size;
  for (const { at } of seen) {
    const n = count(at, at + minutes * MIN);
    if (n < sources) continue;
    let before = 0;
    for (let k = 1; k <= usualHours; k++) before += count(at - k * HOUR, at - (k - 1) * HOUR);
    if (n >= times * Math.max(1, before / usualHours)) return at;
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
  const out = old.map((line) => ({ parts: [], line, news: newsOf(wordsOf(line.headline)), main: line.main }));
  // The line repeats join: a sudden event's own (`main`), else the first.
  const main = list.find((x) => x.main);
  const kept = out.find((o) => o.main);
  if (main && !kept) out.push({ parts: [main], news: newsOf(main.words), main: true });
  for (const x of list) {
    if (x === main && !kept) continue;
    const news = newsOf(x.words);
    // In the first hours outlets word one event many ways; a quote is somebody's answer to it.
    const spare = x.at < firstEnd && !/[:"“‘]/.test(x.head) ? 3 : 2;
    const again = news.size < 2 || (isEventText(x.head, now) && new Set(x.words.filter((w) => !broad.has(w))).size < spare);
    const same = again && !x.local ? out.find((o) => o.main) || out[0] : out.find((o) => {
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
    if (!id || h.get(id).map) continue;
    if (!byPlace.has(id)) byPlace.set(id, []);
    byPlace.get(id).push(s);
  }
  const out = [];
  for (const [id, mine] of byPlace) {
    const old = previous.find((e) => e.event.id === id && now - Date.parse(e.event.since) < rules.days * 24 * HOUR);
    const n = mine.map(witnesses);
    const wide = n.filter((x) => x >= 3).length, multi = n.filter((x) => x >= 2).length;
    const bar = old ? rules.stay : rules;
    const posts = mine.flatMap((s) => s.posts);
    const big = wide >= bar.wide && multi >= bar.multi && (old || !isTopic(h, id));
    const surge = old ? null : surgeAt(posts, now, rules);
    const young = old?.event.surge && now - Date.parse(old.event.since) < rules.surge.staysHours * HOUR;
    if (!big && !surge && !young) continue;
    const since = old ? Date.parse(old.event.since) : (surge && beganAt(posts.filter((p) => timeOf(p) >= surge), now, rules)) || surge || beganAt(posts, now, rules);
    if (!since) continue;
    const e = eventOf({ id, mine, extra, h, isPlace: place(h, id), since, old, now, rules, posts, sudden: Boolean(surge || old?.event.sudden) });
    if (!e.event.lines.length || (!old && !big && !e.event.name)) continue;
    // Everything filed under the place without a place of its own ("Strikes on Iranian sites").
    e.event.topics = [...h.descendants(id)].filter((t) => t !== id && placeOf(h, t, under) === id);
    if (surge || old?.event.sudden) e.event.sudden = true;
    if (surge || young) e.event.surge = true; // leads the alert pill for its first day
    out.push(e);
  }
  return out;
}

function eventOf({ id, mine, extra, h, isPlace, since, old, now, rules, posts, sudden }) {
  // A first word from Telegram or a side can come minutes before the first independent source.
  const from = since - rules.burstMinutes * MIN;
  const mineSince = posts.filter((p) => timeOf(p) >= from);
  const heads = mineSince.map(headOf).filter(Boolean);
  let known, broad;
  // Early on there are few headlines to learn from, so the words and the name are worked out again until the first hours are over.
  const early = sudden && now - since < rules.firstHours * HOUR;
  const settled = old && now - since >= rules.firstHours * HOUR;
  if (settled) [known, broad] = [new Set(old.known), new Set(old.broad)];
  else {
    let first = mineSince.filter((p) => timeOf(p) < since + rules.firstHours * HOUR).map(headOf).filter(Boolean);
    // A handful of headlines so far: what happened only, and a wire's headline on three sites is one.
    if (early) first = [...new Set(first.filter((t) => isEventText(t, now)))];
    const freq = new Map();
    for (const t of first) for (const w of new Set(wordsOf(t))) freq.set(w, (freq.get(w) || 0) + 1);
    const over = (share, least) => new Set([...freq].filter(([, c]) => c >= Math.max(least, first.length * share)).map(([w]) => w));
    // Minutes in, two headlines sharing a word ("Mashhad") says nothing about the event as a whole.
    [known, broad] = early ? [over(EARLY_SHARE, 3), over(EARLY_SHARE, 3)] : [over(COMMON_SHARE, 2), over(BROAD_SHARE, 2)];
  }
  const ids = new Set(posts.map((p) => p.uri));
  const others = extra.filter((s) => !s.posts.some((p) => ids.has(p.uri)) && isPlace.test(plainHeadline(s) || ''));
  const list = [];
  for (const s0 of [...mine, ...others]) {
    const own = s0.posts.filter((p) => timeOf(p) >= from);
    if (!own.length) continue;
    const s = own.length === s0.posts.length ? s0 : storyOf([...own], s0.matchedByText);
    const start = Date.parse(startOf(s).firstSeen);
    // In the first hours one source's words can still be the same event as another's: joined below, or dropped.
    if (witnesses(s) < (start < since + rules.firstHours * HOUR ? 1 : 2)) continue;
    const head = lineOf(s, now);
    if (!head || isExplainer(head) || ROUNDUP_RE.test(head)) continue;
    // Said in the minutes before anyone knew: "Iran renews threats to hit global economy if US strikes again".
    if (sudden && start < since + rules.burstMinutes * MIN && !isEventText(head, now)) continue;
    // One city's part of it, by two sources: a line of its own.
    const local = sudden && strikePlaces(head).length > 0 && witnesses(s) >= 2;
    list.push({ s, local, own: s !== s0 || others.includes(s0), head, words: wordsOf(head), at: start });
  }
  list.sort((a, b) => a.at - b.at);
  // A sudden event's own line: among its first reports, the one with most of the words the others use, and no city.
  if (sudden) {
    const whole = (x) => witnesses(x.s) + x.words.reduce((n, w) => n + (known.has(w) ? 1 : -0.5), 0);
    const main = list.filter((x) => x.at < since + 2 * rules.burstMinutes * MIN && !strikePlaces(x.head).length && isEventText(x.head, now)).sort((a, b) => whole(b) - whole(a))[0];
    if (main) main.main = true;
  }
  // A line about to leave the last day would lose its first reports: from here it is kept as it was.
  const leaving = now - (rules.lookbackHours - 1) * HOUR;
  const oldLines = (old?.event.lines || []).filter((l) => Date.parse(l.at) < leaving).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const reports = {};
  let lines = joinRepeats(list, { known, broad, old: oldLines, firstEnd: since + rules.firstHours * HOUR, now })
    .filter(({ parts, line }) => line || new Set(parts.flatMap((x) => x.s.posts.map((p) => witnessOf(p, x.s.conflict))).filter(Boolean)).size >= 2)
    .map(({ parts, line, main }) => {
    if (!parts.length) return { ...line, story: undefined }; // no longer among the day's stories: its headline and link stay
    const best = parts.find((x) => x.main) || [...parts].sort((a, b) => witnesses(b.s) - witnesses(a.s))[0];
    const s = parts.length > 1 ? storyOf([...new Map(parts.flatMap((x) => x.s.posts).map((p) => [p.uri, p])).values()], true) : best.s;
    const n = witnesses(s);
    const mixed = parts.length > 1 || best.own;
    const rep = mixed ? `event:${s.lead.uri}` : s.lead.uri;
    if (mixed) reports[rep] = outletsOf(s);
    const link = s.posts.filter((p) => !p.telegram).find((p) => headOf(p) === best.head) || s.posts.find((p) => !p.telegram);
    const now1 = { at: startOf(s).firstSeen, headline: best.head, url: link.url, group: groupOf(best.head, isPlace), independent: n, names: namesOf(s), status: s.status, ...(s.claimedBy?.length ? { claimedBy: s.claimedBy } : {}) };
    const kept = line && line.independent >= n ? { ...now1, ...line } : { ...now1, ...(line ? { at: line.at } : {}) };
    return { ...kept, ...(main ? { main: true } : {}), key: undefined, story: { ...storyCard(s), headline: kept.headline, rep } };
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
    name: (settled && old.event.name) || nameOf(heads, (t) => isPlace.test(t)) || old?.event.name || null,
    since: new Date(since).toISOString(),
    posts: day.length,
    sources: new Set(day.map((p) => p.voice?.affiliation).filter(Boolean)).size,
    // newest first
    lines: lines.reverse().map((l) => (key.has(l) ? { ...l, key: true } : l)),
  };
  return { event, reports, known: [...known], broad: [...broad] };
}
