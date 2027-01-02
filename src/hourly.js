// "Hour by hour" on a big event's page, written by AI (the editor asked for it
// on 1 January 2027, the evening of the strikes on Iran).
//
// An hourly Claude task writes it (docs/research/hourly-entries.md) through
// checks/hourly.js. This module decides what the task may read and which of its
// lines are kept:
//
//   reads    the event's reports of one hour. Never Telegram (its terms ban AI),
//            nor partisan or unverified sources.
//   keeps    a line only if it names its reports (by number, so a link can't be
//            made up), and every number, quote and name in it is in them (names:
//            in any report of that hour). The rest is dropped.

import { strikePlaces } from './same-strike.js?v=31078e1e77';
import { anyTerm } from './topic.js?v=31078e1e77';

const HOUR = 3_600_000;
export const HOURLY = { maxItems: 90, maxLines: 4, maxUnclear: 3, maxChars: 240, keepHours: 24, catchUp: 6 };
export const HOURLY_VERSION = 1;

export const hourOf = (at) => new Date(Math.floor(new Date(at).getTime() / HOUR) * HOUR).toISOString();
const textOf = (p) => [p.text, p.linkTitle].filter(Boolean).join(' | ').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();

/** May the AI read this report? */
export function readable(p) {
  if (!p?.voice || !p.url || p.telegram || p.voice.telegram) return false;
  if ([p.url, ...(p.links || [])].some((u) => /^https?:\/\/(?:[\w-]+\.)*(?:t\.me|telegram\.\w+)(?:\/|$)/i.test(u))) return false;
  return !['partisan', 'unverified'].includes(p.voice.independence);
}

/** The event's readable reports published in the hour starting `from`, oldest first, numbered from 1. */
export function itemsIn(posts, from, inEvent, rules = HOURLY) {
  const t0 = Date.parse(from);
  const seen = new Set();
  return posts
    .filter((p) => { const t = Date.parse(p.createdAt); return t >= t0 && t < t0 + HOUR; })
    .filter((p) => readable(p) && inEvent(p))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .map((p) => ({ at: p.createdAt, by: p.voice.affiliation || p.voice.name, state: p.voice.independence === 'state-controlled', url: p.url, text: textOf(p).slice(0, 400) }))
    // The same story on two of an outlet's feeds is one report.
    .filter((x) => { const k = `${x.by}|${x.text}`; return x.text && !seen.has(k) && seen.add(k); })
    .slice(-rules.maxItems)
    .map((x, i) => ({ ...x, n: i + 1 }));
}

/**
 * Is a report about this event's place? Its topics, and anything that names the
 * place: the map also asks for a word like "strike" or "war", which leaves out
 * "Iran under near-total internet blackout" and "Explosions heard in Mashhad,
 * Iran". What has nothing to do with the event, the writer leaves out.
 */
export function eventTest(hierarchy, id, segment = 'geopolitics') {
  const under = new Set([id, ...hierarchy.descendants(id)]);
  const { include = [], exclude = [] } = hierarchy.get(id).topic || {};
  const named = anyTerm(include), not = anyTerm(exclude);
  return (p) => {
    const text = [p.text, p.linkTitle].filter(Boolean).join(' ').toLowerCase();
    const tags = new Set((p.tags || []).map((t) => t.toLowerCase()));
    return (named(text, tags) && !not(text, tags)) || hierarchy.classify(p, segment, p.voice).some((t) => under.has(t.id));
  };
}

/**
 * The hours to write now, oldest first: this one so far, the one that just
 * ended (for its last reports), and any the task missed since the event began,
 * `catchUp` at most.
 */
export function hoursToWrite(since, page, now, rules = HOURLY) {
  const current = Date.parse(hourOf(now));
  const done = new Set((page?.hours || []).filter((h) => Date.parse(h.writtenAt) >= Date.parse(h.from) + HOUR).map((h) => h.from));
  const out = [];
  for (let k = rules.catchUp; k >= 0; k--) {
    const t = current - k * HOUR;
    const from = new Date(t).toISOString();
    if (t + HOUR > Date.parse(since) && !done.has(from)) out.push(from);
  }
  return out;
}

const plain = (t) => String(t).toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\u00a0/g, ' ');
const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const HARM_RE = /\b(?:kill\w*|dead|deaths?|die[sd]?|injur\w*|wound\w*|missing|hostages?)\b/i;
const has = (hay, n) => new RegExp(`(?<![\\d.,])${n.replace(/[.,]/g, '\\$&')}(?![\\d]|[.,]\\d)`).test(hay);

/** Why a text can't be kept, or null. `cited`: the reports it names; `all`: every report of the hour. */
export function problemWith(text, cited, all, rules = HOURLY) {
  if (!text || typeof text !== 'string') return 'empty';
  if (text.length > rules.maxChars) return 'too long';
  if (/https?:|www\.|[<>]/.test(text)) return 'markup or a link';
  const own = plain(cited.map((x) => `${x.by} ${x.text}`).join(' \n '));
  const any = plain(all.map((x) => `${x.by} ${x.text}`).join(' \n '));
  for (const n of text.match(/\d+(?:[.,]\d+)*/g) || []) if (!has(own, n)) return `number ${n}`;
  if (HARM_RE.test(text)) {
    for (const w of plain(text).match(/[a-z]+/g) || []) {
      const i = NUMBER_WORDS.indexOf(w);
      // "one" is also a pronoun; the others are counts.
      if (i > 0 && !new RegExp(`\\b${w}\\b`).test(own) && !has(own, String(i + 1))) return `number ${w}`;
    }
  }
  for (const [, q] of plain(text).matchAll(/"([^"]+)"/g)) if (!own.includes(q.replace(/[.,]$/, ''))) return `quote "${q}"`;
  // A name no report of the hour has: the AI's own knowledge, or a slip.
  for (const m of text.matchAll(/(?<=[\p{Ll}\d,;:)"'”’] )\p{Lu}[\p{L}-]+/gu)) if (!any.includes(plain(m[0]))) return `name ${m[0]}`;
  return null;
}

/**
 * The AI's answer as the page shows it, without what fails the checks:
 * { hour, unclear, dropped }, or hour null. `places`: cities a line names, for the map.
 */
export function checked(answer, { from, items, rules = HOURLY }) {
  const dropped = [];
  const keep = (list, max) => (Array.isArray(list) ? list : []).slice(0, max).flatMap((l) => {
    const cited = [...new Set(Array.isArray(l?.reports) ? l.reports : [])].map((n) => items[n - 1]).filter(Boolean).slice(0, 3);
    const why = cited.length ? problemWith(l.text, cited, items, rules) : 'no report';
    if (why) { dropped.push({ text: String(l?.text).slice(0, 300), why }); return []; }
    const places = strikePlaces(l.text);
    return [{ text: l.text.trim(), sources: cited.map((x) => [x.by, x.url]), ...(places.length ? { places } : {}) }];
  });
  const lines = keep(answer?.lines, rules.maxLines);
  const unclear = keep(answer?.unclear, rules.maxUnclear);
  const bad = problemWith(answer?.headline, items, items, rules);
  if (bad) dropped.push({ text: String(answer?.headline).slice(0, 300), why: bad });
  return { hour: lines.length && !bad ? { from, headline: answer.headline.trim().replace(/\.$/, ''), lines } : null, unclear, dropped };
}

/** The page with this hour added or replaced, newest first. */
export function withHour(hours, hour, rules = HOURLY) {
  return [hour, ...hours.filter((h) => h.from !== hour.from)].sort((a, b) => (a.from < b.from ? 1 : -1)).slice(0, rules.keepHours);
}

const https = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };
const str = (s, max) => (typeof s === 'string' && s.trim() && s.length <= max ? s : null);
const linesOf = (list, max) => (Array.isArray(list) ? list : []).slice(0, max).flatMap((l) => {
  const sources = (Array.isArray(l?.sources) ? l.sources : [])
    .filter((s) => Array.isArray(s) && str(s[0], 80) && https(s[1]) && readable({ voice: {}, url: s[1] })).slice(0, 3).map(([n, u]) => [n, u]);
  const places = (Array.isArray(l?.places) ? l.places : []).filter((p) => str(p, 60)).slice(0, 8);
  return str(l?.text, HOURLY.maxChars) && sources.length ? [{ text: l.text, sources, ...(places.length ? { places } : {}) }] : [];
});

/** The published file as our server passes it on: known fields and https links only, or null if it isn't one. */
export function cleanPage(doc, rules = HOURLY) {
  if (doc?.version !== HOURLY_VERSION || !doc.events || typeof doc.events !== 'object') return null;
  const time = (t) => Number.isFinite(Date.parse(t));
  const events = {};
  for (const [id, e] of Object.entries(doc.events).slice(0, 20)) {
    if (!/^[\w-]{1,80}$/.test(id) || !time(e?.since)) continue;
    const hours = (Array.isArray(e.hours) ? e.hours : []).slice(0, rules.keepHours).flatMap((h) => {
      const lines = linesOf(h?.lines, rules.maxLines);
      return time(h?.from) && time(h.writtenAt) && str(h.headline, rules.maxChars) && lines.length ? [{ from: h.from, headline: h.headline, lines, writtenAt: h.writtenAt }] : [];
    });
    events[id] = { ...(str(e.name, 80) ? { name: e.name } : {}), since: e.since, hours, unclear: linesOf(e.unclear, rules.maxUnclear), ...(time(e.writtenAt) ? { writtenAt: e.writtenAt } : {}) };
  }
  return { version: HOURLY_VERSION, events };
}

/**
 * Is this line, unclear point or whole hour hidden? `hidden`: what the editor hid
 * in Studio: [{ event, kind: 'line' | 'unclear' | 'hour', from, text, urls, at }].
 * The task writes an hour more than once, so a later version that cites one of
 * the same reports stays hidden too.
 */
export function isHidden(hidden, { event, kind, from, text, sources = [], writtenAt }) {
  return hidden.some((x) => x.event === event && x.kind === kind && (kind === 'unclear' || x.from === from)
    && (kind === 'hour' || x.text === text || (writtenAt > x.at && sources.some(([, u]) => x.urls.includes(u)))));
}

/** The page without what is hidden. An hour with no line left goes too. */
export function withoutHidden(doc, hidden) {
  const events = Object.fromEntries(Object.entries(doc.events).map(([event, e]) => [event, {
    ...e,
    hours: e.hours.filter((h) => !isHidden(hidden, { event, kind: 'hour', from: h.from }))
      .map((h) => ({ ...h, lines: h.lines.filter((l) => !isHidden(hidden, { event, kind: 'line', from: h.from, writtenAt: h.writtenAt, ...l })) }))
      .filter((h) => h.lines.length),
    unclear: e.unclear.filter((l) => !isHidden(hidden, { event, kind: 'unclear', writtenAt: e.writtenAt, ...l })),
  }]));
  return { ...doc, events };
}
