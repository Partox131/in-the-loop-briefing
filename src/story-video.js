// Story videos that post on their own (5 Dec 2026: "I want to start adding
// videos that post automatically depending on the news we're getting", then
// three formats were picked, posted automatically after the Studio hold, at most 3 a day).
//
//   claim   Claim → Confirmed      a side's claim that independent outlets then confirmed
//   first   Who said it first      a story many outlets carry: who had it first, and how fast it spread
//   update  Update                 a story we made a video about changed: confirmed, disputed, or a new claim
//   special What we know           a Hot or Breaking story on its own: what's reported so far, by whom, and
//                                  what it means for you (travel warnings); 19 Dec 2026, Fort Emergency idea 3
//
// Studio (server/studio.js) reads stories.json every 10 minutes, picks at most one
// new video with `pickStoryVideos`, writes its script with `storyVideoSpec`, and asks
// the public repo's Story video workflow (deploy/story-video.yml) to make it
// (tools/story-video.cjs). When the video is on the clips branch, Studio holds it
// like an alert, then posts it on every connected channel.
//
// Rules (CLAUDE.md): no AI (fixed templates filled with the story's own data);
// nothing from Telegram reaches the voice or the captions (a story whose moment
// comes from Telegram is skipped); a side's claim is always "X claims" and never
// confirms anything (confirmation is an independent source's report, `witness`).
//
// Pure functions only: tested in test/story-video.test.js.

import { lengthFor, LIMITS } from './social-publish.js?v=cc7f9890a0';
import { storyKey, storyMapUrl } from './story-links.js?v=cc7f9890a0';
import { tagUrl } from './utm.js?v=cc7f9890a0';
import { wordsOf } from './similar.js?v=cc7f9890a0';
import { rank, explain } from './post-score.js?v=cc7f9890a0';
import { adviceFor } from './travel-advice.js?v=cc7f9890a0';
import { COUNTRIES } from './events.js?v=cc7f9890a0';

/** Countries (src/events.js COUNTRIES) a text names, for travel advice. */
const countriesIn = (text) => {
  const t = ` ${String(text || '').toLowerCase()} `;
  return COUNTRIES.filter((c) => c.terms.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t)));
};

const MIN = 60_000;
const HOUR = 60 * MIN;

export const FORMATS = { claim: 'Claim → Confirmed', first: 'Who said it first', update: 'Update', special: 'What we know' };
/** Which video goes first when two are due: the editor's strongest format first. */
const PRIORITY = { claim: 0, update: 1, first: 2, special: 3 };

/** Defaults (5 Dec 2026); the editor tunes them in Studio's Settings. */
export const STORY_DEFAULTS = {
  on: true,            // make and post story videos on their own
  claim: true, first: true, update: true,
  special: true,       // What we know: a Hot or Breaking story on its own, in any geopolitics region (19 Dec 2026)
  specialOutlets: 6,   // What we know: a story this many outlets carry
  maxPerDay: 3,        // videos in 24 hours
  gapMinutes: 120,     // at least this long between two
  minOutlets: 12,      // Who said it first: a story this many outlets carry
  claimOutlets: 4,     // Claim → Confirmed: a story this many outlets carry
  // Where the "who claimed it, who confirmed it, who said it first" angle fits (8 Dec 2026:
  // US and Canada news is usually confirmed, so not there; in geopolitics mostly Iran and the
  // Middle East). US and Canadian politics never get these videos; the Geopolitics regions are
  // switches in Studio's Settings.
  areas: { 'middle-east': true, 'eastern-europe': false, 'east-asia': false, 'latin-america': false },
};
/** Geopolitics regions a story video can be about, with their names for Studio. */
export const STORY_AREAS = { 'middle-east': 'Middle East', 'eastern-europe': 'Ukraine and Russia', 'east-asia': 'East Asia', 'latin-america': 'Latin America' };

const int = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
export function cleanStorySettings(o = {}) {
  const d = STORY_DEFAULTS;
  return {
    on: bool(o.on, d.on), claim: bool(o.claim, d.claim), first: bool(o.first, d.first), update: bool(o.update, d.update), special: bool(o.special, d.special),
    specialOutlets: int(o.specialOutlets, 3, 100, d.specialOutlets),
    maxPerDay: int(o.maxPerDay, 0, 10, d.maxPerDay), gapMinutes: int(o.gapMinutes, 0, 720, d.gapMinutes), minOutlets: int(o.minOutlets, 3, 100, d.minOutlets), claimOutlets: int(o.claimOutlets, 2, 100, d.claimOutlets),
    areas: Object.fromEntries(Object.keys(STORY_AREAS).map((a) => [a, bool(o.areas?.[a], d.areas[a])])),
  };
}

// ---------- reading a storyline ----------

/** A moment that came from Telegram (its link is t.me): its words may not reach the voice or a caption. */
export const fromTelegram = (e) => /(^|\/\/|\.)t\.me\//i.test(String(e?.url || '')) || e?.telegram === true;

/** Names of the sides (src/credibility.js SIDE_NAMES codes). */
export const SIDE_LABEL = {
  IR: 'Iran', IL: 'Israel', US: 'the US', RU: 'Russia', UA: 'Ukraine', BY: 'Belarus', CN: 'China', TW: 'Taiwan',
  PS: 'Hamas', LB: 'Hezbollah', QA: 'Qatar', SA: 'Saudi Arabia', AE: 'the UAE', BH: 'Bahrain', Houthis: 'the Houthis',
};
const sideName = (code) => SIDE_LABEL[code] || code || 'one side';
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A post's words fit to be read out: no links, emoji, hashtags or "BREAKING:"; one sentence, at most `n` characters. */
export function sayable(text, n = 130) {
  let t = String(text || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/(?:^|\s)(?:[\w-]+\.)+[a-z]{2,}\/\S*/gi, ' ') // bare short links ("reut.rs/3XSAeEw", 19 Dec 2026)
    .replace(/\p{Extended_Pictographic}|️/gu, '')
    .replace(/#(\w)/g, '$1')
    .replace(/^\W*(?:breaking|just in|update|developing|urgent)\s*(?:news)?\s*[:|—–-]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const first = t.split(/(?<=[a-z0-9”"')][.!?])\s+(?=[A-Z“"])/)[0];
  if (first.length >= 25) t = first;
  if (t.length > n) {
    t = t.slice(0, n);
    t = t.slice(0, Math.max(t.lastIndexOf(' '), 20)).replace(/[\s,;:–—-]+$/, '');
    // not on a word that needs the next one ("... ambassador to Britain, according to…", 19 Dec 2026)
    for (let k = 0; k < 4 && /\s(?:according to|to|of|the|a|an|as|and|or|in|on|at|for|with|by|from|that|its|his|her|their|says|said)$/i.test(t); k++) t = t.replace(/\s+\S+(?: to)?$/i, '').replace(/[\s,;:–—-]+$/, '');
    t += '…';
  }
  return t.replace(/[.]+$/, '');
}
const spoken = (s) => s.replace(/…$/, '');
/** Ends a headline as a sentence, unless it already ends on … ? or !. */
const dot = (s) => (/[.…?!]$/.test(s) ? s : `${s}.`);

/**
 * People our headlines name without saying who they are (video research, 6 Dec 2026: a
 * scroller doesn't know "Araghchi"). The first mention gets its role: "Iran's foreign
 * minister Abbas Araghchi". Keep to names that come up often; a name not here stays as it is.
 */
export const WHO = {
  Araghchi: "Iran's foreign minister", Pezeshkian: "Iran's president", Khamenei: "Iran's supreme leader",
  Qassem: "Hezbollah's leader", Aoun: "Lebanon's president", Salam: "Lebanon's prime minister",
  Netanyahu: "Israel's prime minister", Katz: "Israel's defence minister", 'Sa’ar': "Israel's foreign minister", "Sa'ar": "Israel's foreign minister",
  Zelensky: "Ukraine's president", Zelenskyy: "Ukraine's president", Sybiha: "Ukraine's foreign minister",
  Peskov: "the Kremlin's spokesman", Lavrov: "Russia's foreign minister", Medvedev: "Russia's ex-president",
  Rutte: "NATO's chief", Ratcliffe: "the CIA director", Hegseth: "the US defence secretary", Rubio: "the US secretary of state",
  Witkoff: "Trump's envoy", Erdogan: "Turkey's president", 'al-Sharaa': "Syria's president", Lai: "Taiwan's president",
};
const ROLE = /\b(?:chief|leader|head|president|minister|premier|PM|spokes\w+|envoy|secretary|director|general|commander|chancellor|king|emir|prince)\b/i;
const WHO_RE = new RegExp(`\\b(?:[A-Z][\\w'’-]+ )?(${Object.keys(WHO).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`);

/**
 * A wire headline in plain words for a feed (fix 5 of the video research, 6 Dec 2026), rule-based:
 * drops what outlets tack on (" | Reuters", "LIVE:", "Exclusive:"), says who a known name is
 * the first time, and turns a "Name: quote" headline into "Name says quote". No AI.
 */
export function plainHead(text) {
  let t = String(text || '').replace(/\s+/g, ' ').trim()
    .replace(/^(?:live|exclusive|analysis|explainer|watch|video|opinion)\s*[:|—–-]\s*/i, '')
    .replace(/\s+\|\s+[^|]{2,60}$/, '')
    .replace(/,?\s+according to [^,.;—–]{2,60}(?:\s+[–—]\s+[^–—]{2,40})?$/i, '') // "..., according to Ukrainska Pravda — Meduza"
    .replace(/\s+[–—]\s+(?:[A-Z][\w'’.&-]*\s?){1,4}$/, '') // "... — Meduza": an outlet's name after a dash
    .replace(/\s+[–—-]\s+(?:Reuters|AP|AP News|BBC News|CBC News|CNN|Al Jazeera|The Guardian|NPR|Politico|Axios|Bloomberg|Times of Israel|Kyiv Independent)$/i, '');
  // "Araghchi: Lasting end to war requires diplomacy" -> "Araghchi says lasting end to war requires diplomacy"
  const said = t.match(/^((?:[A-Z][\w'’-]+ ){0,2}[A-Z][\w'’-]+):\s+(.+)$/);
  if (said && WHO_RE.test(said[1])) t = `${said[1]} says ${said[2].replace(/^['‘"“](.*)['’"”]$/, '$1').replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase())}`;
  const m = t.match(WHO_RE);
  // not when the words before it already say who it is ("Hezbollah chief Naim Qassem")
  if (m && !ROLE.test(t.slice(0, m.index).split(' ').slice(-4).join(' '))) {
    t = `${t.slice(0, m.index)}${WHO[m[1]]} ${t.slice(m.index)}`;
  }
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const tz = 'America/Toronto';
/** "5:59 PM" in Toronto. */
export const clock = (iso) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
/** "4 Dec" in Toronto. */
export const dayOf = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short' }).format(new Date(iso));
/** "9.5 hours", "45 minutes", "2 days" (for the screen) and the same for the voice. */
export function span(ms) {
  const m = Math.max(1, Math.round(ms / MIN));
  if (m < 60) return { show: `${m} min`, say: `${m} minutes` };
  const h = ms / HOUR;
  if (h < 48) {
    const r = h < 10 ? Math.round(h * 2) / 2 : Math.round(h);
    const say = r === 1 ? 'one hour' : Number.isInteger(r) ? `${r} hours` : r < 1 ? 'half an hour' : `${Math.floor(r)} and a half hours`;
    return { show: `${r} ${r === 1 ? 'hour' : 'hours'}`, say };
  }
  const d = Math.round(h / 24);
  return { show: `${d} days`, say: `${d} days` };
}

const ev = (s, kind) => (s.events || []).filter((e) => e.kind === kind);
/**
 * Words of a statement rather than a claim about something that happened ("Hezbollah chief
 * announces campaign", "vows", "calls for"): nothing to confirm, so no Claim → Confirmed
 * (first real video, 5 Dec 2026).
 */
export const STATEMENT = /\b(?:announc\w*|vows?|vowed|pledg\w*|calls? (?:for|on)|urg\w*|warns?|warned|threat\w*|condemn\w*|reject\w*|denies|denied|demands?|appeals?|promis\w*|speech|address(?:es)?|interview|statement)\b/i;
/** The first claim that isn't from Telegram or a statement, and the first independent report after it. */
function claimPair(s) {
  const claim = ev(s, 'claim').find((e) => !fromTelegram(e) && e.text && !STATEMENT.test(e.text));
  if (!claim) return null;
  const witness = ev(s, 'witness').find((e) => !fromTelegram(e) && e.text && Date.parse(e.at) > Date.parse(claim.at));
  return witness ? { claim, witness } : null;
}
const outlets = (s) => (s.sources || []).length;

// ---------- not the same story twice ----------

/**
 * How long a video keeps its story off the story videos (6 Dec 2026: the F-16 near Hormuz
 * went out as an approved video on 5 Dec, then as a Claim → Confirmed video 14 hours later
 * from another storyline about the same crash).
 */
export const COVER_HOURS = 48;
/** Words too common in our news to tell two stories apart. */
const COMMON = new Set(wordsOf(
  'Iran Israel Gaza Lebanon Russia Ukraine China Taiwan America United States Hamas Hezbollah Houthis ' +
  'war attack attacks strike strikes military army forces official officials government claim claims confirmed ' +
  'side sides minister president Trump Putin Netanyahu Zelensky talks deal killed security region regional crisis'));
/** A text's distinctive words (names, places, things), for matching it against earlier videos. */
export function distinctWords(text) {
  return new Set(wordsOf(text).filter((w) => !COMMON.has(w)));
}
/** The words that say what a storyline's video would be about: its headline and the moments it would read out. */
function storyWords(st) {
  const moments = (st.events || []).filter((e) => ['first', 'claim', 'witness'].includes(e.kind) && e.text && !fromTelegram(e)).map((e) => e.text);
  return distinctWords([st.headline, ...moments].join('. '));
}
/**
 * Is this storyline about something an earlier video already covered? `covered` holds the
 * texts of videos posted in the last COVER_HOURS (title, caption): three distinctive words
 * in common ("F-16", "Hormuz", "pilot") means the same story.
 */
export function alreadyCovered(st, covered = [], min = 3) {
  return coveredBy(st, covered, min) !== null;
}
/** The earlier video text that already told this storyline (see `alreadyCovered`), or null. */
export function coveredBy(st, covered = [], min = 3) {
  if (!covered.length) return null;
  const mine = storyWords(st);
  return covered.find((text) => {
    let n = 0;
    for (const w of distinctWords(text)) if (mine.has(w) && ++n >= min) return true;
    return false;
  }) ?? null;
}
/** Is a storyline in a region where story videos tell who claimed, confirmed or said it first? Never US or Canadian politics. */
export const videoArea = (st, s) => Boolean(st?.region && STORY_AREAS[st.region] && s.areas?.[st.region]);
/** "Middle East", "Middle East and East Asia", or "no region" (for Studio's reasons). */
const areaNames = (s) => {
  const on = Object.keys(STORY_AREAS).filter((a) => s.areas?.[a]).map((a) => STORY_AREAS[a]);
  return on.length ? on.join(on.length > 2 ? ', ' : ' and ').replace(/, ([^,]*)$/, ' and $1') : 'no region';
};

// ---------- which videos to make ----------

/**
 * The next video to make, or null.
 * @param {object[]} storylines  stories.json `storylines`
 * @param {object[]} past        story videos already made or tried: {storyId, format, status, createdAt (ms)}
 * @param {object}   settings    cleanStorySettings() output
 * @param {number}   now         ms
 * @param {string[]} covered     texts (title, caption) of every video posted in the last COVER_HOURS: Claim → Confirmed
 *                               and Who said it first skip a story one of them already told (`alreadyCovered`)
 * @param {object}   balance     the post score (src/post-score.js; 6 Dec 2026), from Studio:
 *                               { on, strength, hot: Map(storyKey → {kind, outlets, lastAt}) of stories
 *                               Breaking or Hot in the last 12 hours, fair, posted }. With it on, those stories go
 *                               first and the best post score wins, however low; when none of them fits a format,
 *                               the other stories a format fits still get one, in PRIORITY order (the score sets the
 *                               order, never blocks: 10 Dec 2026). Without it (or off), PRIORITY order, as before.
 * @param {object}   report      optional, filled in for Studio (6 Dec 2026: a busy day went by with no story
 *                               video and nobody could see why): `blocked` says why nothing could be made at all,
 *                               `items` lists each Breaking or Hot story (and each story a format fits) with `why`
 * @returns {{format, story, since?, score?}|null}
 */
export function pickStoryVideo(storylines, past, settings, now, covered = [], balance = null, report = null) {
  const s = cleanStorySettings(settings);
  const rep = report || { items: [] };
  rep.items = rep.items || [];
  rep.blocked = null;
  if (!s.on) { rep.blocked = 'Story videos are switched off.'; return null; }
  const counted = past.filter((p) => !['failed', 'cancelled', 'dropped'].includes(p.status) && now - p.createdAt < 24 * HOUR);
  if (counted.length >= s.maxPerDay) { rep.blocked = `${counted.length} story videos in the last 24 hours, the most allowed (${s.maxPerDay}).`; return null; }
  if (counted.length) {
    const next = Math.max(...counted.map((p) => p.createdAt)) + s.gapMinutes * MIN;
    if (now < next) { rep.blocked = `Waiting ${s.gapMinutes} minutes after the last story video (next one from ${new Date(next).toLocaleTimeString('en-CA', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' })} Toronto).`; return null; }
  }
  const hotOf = (st) => (balance?.on ? balance.hot?.get(storyKey(st.id)) || null : null);
  const note = (st, why, extra = {}) => rep.items.push({ storyId: st.id, headline: st.headline, hot: hotOf(st)?.kind || null, why, ...extra });
  const done = new Set(past.map((p) => `${p.format}|${p.storyId}`));
  // one Claim → Confirmed or Who said it first per story: never both formats on the same story
  const told = new Set(past.filter((p) => p.format !== 'update' && !['failed', 'cancelled', 'dropped'].includes(p.status) && now - p.createdAt < COVER_HOURS * HOUR).map((p) => p.storyId));
  const out = [];
  for (const st of storylines || []) {
    if (!st?.id || !st.headline) continue;
    const isHot = !!hotOf(st);
    if (fromTelegram({ url: st.url })) { if (isHot) note(st, 'Led by a Telegram post: no AI voice or captions on Telegram text.'); continue; }
    // What we know: a Hot or Breaking story in any geopolitics region, not only the regions switched on
    // for the claim formats (it only reports what's known, so it fits everywhere but US and Canadian politics)
    const hotNow = balance?.hot?.get(storyKey(st.id)) || null;
    const special = s.special && hotNow && !GEO_OUT.has(st.region) && !done.has(`special|${st.id}`) && !told.has(st.id)
      && outlets(st) >= s.specialOutlets && coveredBy(st, covered) === null && knownOf(st).length >= 2;
    if (special) out.push({ format: 'special', story: st, at: hotNow.lastAt || Date.parse(st.lastSeen || st.firstSeen) });
    if (!videoArea(st, s)) {
      if (special) { if (balance?.on && !isHot) note(st, `${FORMATS.special} fits.`, { format: 'special' }); continue; }
      if (isHot) note(st, `Story videos (who claimed it, who confirmed it, who had it first) are for ${areaNames(s)} stories only${['us-politics', 'ca-politics'].includes(st.region) ? ': US and Canadian news is usually confirmed' : ''}.`);
      continue;
    }
    const firstEv = ev(st, 'first')[0];
    const coverText = told.has(st.id) ? null : coveredBy(st, covered);
    const fresh = !told.has(st.id) && coverText === null;
    const before = out.length - (special ? 1 : 0);
    // Claim → Confirmed: confirmed in the last 6 hours, at least 30 minutes after a claim of something that happened, 4+ outlets.
    if (s.claim && fresh && !done.has(`claim|${st.id}`) && st.status === 'corroborated' && outlets(st) >= s.claimOutlets) {
      const pair = claimPair(st);
      const confirmedAt = ev(st, 'status').filter((e) => e.to === 'corroborated').map((e) => Date.parse(e.at)).pop();
      if (pair && confirmedAt && now - confirmedAt <= 6 * HOUR && Date.parse(pair.witness.at) - Date.parse(pair.claim.at) >= 30 * MIN) out.push({ format: 'claim', story: st, at: confirmedAt });
    }
    // Who said it first: many outlets within 12 hours of the first report, which was not a side's claim.
    if (s.first && fresh && !done.has(`first|${st.id}`) && st.status === 'corroborated' && outlets(st) >= s.minOutlets && firstEv
      && !fromTelegram(firstEv) && firstEv.text && now - Date.parse(firstEv.at) <= 12 * HOUR
      && !ev(st, 'claim').some((c) => c.at === firstEv.at && c.by === firstEv.by)) out.push({ format: 'first', story: st, at: Date.parse(st.lastSeen || firstEv.at) });
    // Update: a story we made a video about 6 to 48 hours ago that has changed since.
    const made = past.filter((p) => p.storyId === st.id && p.status === 'sent' && p.format !== 'update' && now - p.createdAt >= 6 * HOUR && now - p.createdAt <= 48 * HOUR);
    if (s.update && made.length && !done.has(`update|${st.id}`)) {
      const since = Math.max(...made.map((p) => p.createdAt));
      const change = changeSince(st, since);
      if (change) out.push({ format: 'update', story: st, at: Date.parse(change.at), since });
    }
    // a story another format fits gets that one: What we know is for Hot stories nothing else tells
    if (special && out.length > before + 1) out.splice(before, 1);
    if (out.length > before) {
      if (balance?.on && !isHot) for (const p of out.slice(before)) note(st, `${FORMATS[p.format]} fits; not Breaking or Hot in the last 12 hours, so it goes only when no Breaking or Hot story fits.`, { format: p.format });
    } else if (isHot) {
      note(st, told.has(st.id) ? 'A story video already told it in the last 48 hours.'
        : coverText !== null ? `Already told by a video in the last 48 hours: "${coverText.split('\n')[0].slice(0, 90)}".`
          : whyNoFormat(st, s, now));
    }
  }
  if (balance?.on) {
    const cands = out.flatMap((p) => {
      const h = balance.hot?.get(storyKey(p.story.id));
      return h ? [{ p, kind: h.kind, outlets: h.outlets, status: p.story.status, at: h.lastAt, area: p.story.region, format: p.format }] : [];
    });
    const videos = past.filter((p) => !['failed', 'cancelled', 'dropped'].includes(p.status)).map((p) => ({ format: p.format, at: p.createdAt }));
    const { best, scored } = rank(cands, { fair: balance.fair || {}, posted: balance.posted || [], videos, strength: balance.strength }, now);
    for (const x of scored) {
      const why = x === best ? `Picked: ${FORMATS[x.c.format]}, score ${explain(x.s)}.`
        : `${FORMATS[x.c.format]} fits, score ${explain(x.s)}; a higher score went first.`;
      note(x.c.p.story, why, { format: x.c.format, score: x.s.score });
    }
    if (best) return { ...best.c.p, score: best.s };
    // no Breaking or Hot story fits: the score never blocks a post, so the best of the rest goes (10 Dec 2026)
  }
  out.sort((a, b) => PRIORITY[a.format] - PRIORITY[b.format] || b.at - a.at);
  if (balance?.on && out[0]) {
    const st = out[0].story;
    const i = rep.items.findIndex((x) => x.storyId === st.id && x.format === out[0].format);
    if (i >= 0) rep.items[i] = { ...rep.items[i], why: `Picked: ${FORMATS[out[0].format]}. No Breaking or Hot story fits a video, so the best of the rest goes.` };
  }
  return out[0] || null;
}

/** In plain words, why neither Claim → Confirmed nor Who said it first fits a storyline (for Studio). */
function whyNoFormat(st, s, now) {
  if (st.status !== 'corroborated') return `Not confirmed yet (${st.status || 'no status'}): both video types need a confirmed story.`;
  const n = outlets(st);
  const firstEv = ev(st, 'first')[0];
  const parts = [];
  if (s.claim) parts.push(n < s.claimOutlets ? `Claim → Confirmed needs ${s.claimOutlets}+ outlets (has ${n})` : 'no claim confirmed 30+ minutes later in the last 6 hours for Claim → Confirmed');
  if (s.first) {
    parts.push(n < s.minOutlets ? `Who said it first needs ${s.minOutlets}+ outlets (has ${n})`
      : !firstEv || fromTelegram(firstEv) ? 'its first report is from Telegram'
        : now - Date.parse(firstEv.at) > 12 * HOUR ? 'its first report is over 12 hours old' : 'its first report was a side\'s claim');
  }
  return parts.length ? `No video type fits: ${parts.join('; ')}.` : 'Claim → Confirmed and Who said it first are switched off.';
}

/** Regions a What we know video never covers: US and Canadian news only reports (8 Dec 2026 rule) and has its lean videos. */
const GEO_OUT = new Set(['us-politics', 'ca-politics']);

/**
 * What's reported so far, for a What we know video: up to 3 moments with words, oldest first,
 * one per outlet, never from Telegram. A side's claim is marked so the voice says "X claims".
 */
export function knownOf(st) {
  const seen = new Set();
  const out = [];
  const moments = (st.events || []).filter((e) => ['first', 'witness', 'claim'].includes(e.kind) && e.text && e.by && !fromTelegram(e))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  // the first report, then independent reports before more claims, each in time order
  const [head, ...rest] = moments;
  const order = head ? [head, ...rest.filter((e) => e.kind !== 'claim'), ...rest.filter((e) => e.kind === 'claim')] : [];
  for (const e of order) {
    const key = sayable(e.text, 60).toLowerCase();
    if (seen.has(e.by) || seen.has(key)) continue;
    seen.add(e.by); seen.add(key);
    out.push(e);
    if (out.length >= 3) break;
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** What changed in a storyline after `since` (ms): confirmed, disputed, or a new side's claim. Never from Telegram. */
export function changeSince(st, since) {
  const after = (st.events || []).filter((e) => Date.parse(e.at) > since && !fromTelegram(e));
  const disputed = after.find((e) => e.kind === 'status' && e.to === 'disputed');
  if (disputed) return { kind: 'disputed', at: disputed.at, event: disputed };
  const confirmed = after.find((e) => e.kind === 'status' && e.to === 'corroborated');
  if (confirmed) return { kind: 'confirmed', at: confirmed.at, event: after.find((e) => e.kind === 'witness' && e.text) || confirmed };
  const before = new Set((st.events || []).filter((e) => e.kind === 'claim' && Date.parse(e.at) <= since).map((e) => e.side));
  const claim = after.find((e) => e.kind === 'claim' && e.text && !before.has(e.side));
  if (claim) return { kind: 'claim', at: claim.at, event: claim };
  return null;
}

// ---------- the script ----------

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const chip = (k, t) => `<span class="chip ${k}">${esc(t)}</span>`;
const END = 'Live map: link in bio';
/** How a caption or title opens, per format, in plain words. */
const TITLE_LEAD = { claim: 'Confirmed:', first: 'Who had it first?', update: 'Update:', special: 'What we know:' };
/** A question for the comments, per format (fix 3 of the video research). */
const ASK = { claim: 'Would you have believed the first claim?', first: 'Who do you read first?', update: 'What do you think happens next?', special: 'What do you want to know next?' };

/** Which played map to draw on, and where: the topic's place on the Middle East or Ukraine map; no map elsewhere. */
/** Outlet names that pop in one by one under a count (fix 6: something new on screen every second). */
function tagsOf(st) {
  const names = [...new Set(st.sources || [])].filter(Boolean).slice(0, 6);
  return names.length ? `<div class="tags">${names.map((b, i) => `<span class="tag pop" data-d="${(0.5 + i * 0.3).toFixed(1)}">${esc(b)}</span>`).join('')}</div>` : '';
}

export function sceneOf(st, topic) {
  const slug = st.region === 'eastern-europe' ? 'russia-ukraine-war' : 'iran-war';
  const p = topic?.place;
  if (!['middle-east', 'eastern-europe'].includes(st.region) || !Number.isFinite(p?.lon) || !Number.isFinite(p?.lat)) return { slug, nomap: true, scene: null };
  return {
    slug, nomap: false,
    // Close in, with the place low enough that the cards above it never cover it (video research fix 6, 6 Dec 2026).
    scene: { cam: [p.lon - 3.6, p.lat - 1.5, p.lon + 3.6, p.lat + 3.9], acts: [{ type: 'pulse', at: [p.lon, p.lat], side: 'n', t: 0.3, label: topic.label || '', lp: 'b' }] },
  };
}

/**
 * The video's script and captions.
 * @param {{format, story, since?}} pick  from pickStoryVideo
 * @param {object} o  { topic: hierarchy node ({label, place}), now: ms, events: the server's events.json (travel advice, What we know only) }
 * @returns {{id, format, series, storyId, headline, slug, nomap, segs, captions, link}}
 */
export function storyVideoSpec(pick, { topic = null, now = Date.now(), events = null } = {}) {
  const st = pick.story;
  const { slug, nomap, scene } = sceneOf(st, topic);
  const n = outlets(st);
  const head = sayable(plainHead(st.headline), 110);
  const end = (q, f) => ({ q, f, u: END });
  let segs, hook;
  if (pick.format === 'claim') {
    const { claim, witness } = claimPair(st);
    const gap = span(Date.parse(witness.at) - Date.parse(claim.at));
    const who = sideName(claim.side);
    // The news first, then our angle (video research, 6 Dec 2026: the first 3 seconds say what happened).
    hook = `At first only ${who} said so. It took ${gap.show} for anyone independent to confirm it.`;
    segs = [
      { say: `${dot(spoken(head))} At first only ${who} said so. Was it true? It took ${gap.say} to find out.`, show: `${dot(head)} At first only ${who} said so. Was it true? It took ${gap.show} to find out.`,
        big: `<em>${esc(gap.show.split(' ')[0])}</em> ${esc(gap.show.split(' ').slice(1).join(' '))}`, small: 'from claim to confirmation', chip: chip('claimed', `${cap(who)} claims`), scene },
      { say: `${clock(claim.at)}. ${claim.by}: ${spoken(sayable(claim.text))}.`, show: `${clock(claim.at)}. ${claim.by}: ${sayable(claim.text)}`,
        big: `<em>${esc(clock(claim.at))}</em>`, small: `${dayOf(claim.at)} · ${claim.by}`, chip: chip('claimed', `${cap(who)} claims`), scene: 'same',
        panel: `<div class="card pop" data-d=".4"><b>First to report</b><span>${esc(claim.by)}</span><i>“${esc(sayable(claim.text))}”</i></div>` },
      { say: `${clock(witness.at)}. ${witness.by} reports it too. That's independent confirmation.`, show: `${clock(witness.at)}. ${witness.by} reports it too. That's independent confirmation.`,
        big: `<em>${esc(clock(witness.at))}</em>`, small: `${dayOf(witness.at)} · ${witness.by}`, chip: chip('confirmed', 'Confirmed'), chipFlip: true, scene: 'same',
        panel: `<div class="card ok pop" data-d=".5"><b>Independent confirmation</b><span>${esc(witness.by)}</span><i>“${esc(sayable(witness.text))}”</i></div>` },
    ];
    if (n >= 3) segs.push({ say: `Now ${n} outlets carry the story.`, big: `<em data-count="2,${n}" data-dur="2">2</em> outlets`, small: 'carry it now', chip: chip('confirmed', 'Confirmed'), scene: 'same',
      panel: `<div class="big pop" data-d=".2"><strong data-count="2,${n}" data-dur="2">2</strong><span>outlets carrying it</span></div>${tagsOf(st)}` });
    segs.push({ say: 'Would you have believed the first claim? Follow In the Loop to see what gets confirmed.',
      end: end('Claimed <span class="arrow">→</span> <em>Confirmed.</em>', 'We show you which is which, live, for every story.') });
  } else if (pick.format === 'first') {
    const first = ev(st, 'first')[0];
    const next = [...new Set([...ev(st, 'witness').map((e) => e.by), ...(st.sources || [])])].filter((b) => b && b !== first.by).slice(0, 4);
    const took = span(Math.max(Date.parse(st.lastSeen || 0), now - 1) - Date.parse(first.at));
    hook = `${n} outlets covered it. Only one had it first.`;
    segs = [
      { say: `${dot(spoken(head))} ${hook}`, show: `${dot(head)} ${hook}`, big: `<em>${n}</em> outlets`, small: `one story · ${dayOf(first.at)}`, chip: chip('confirmed', 'Confirmed'), scene },
      { say: `${clock(first.at)}. ${first.by}: ${spoken(sayable(first.text))}.`, show: `${clock(first.at)}. ${first.by}: ${sayable(first.text)}`,
        big: `<em>${esc(clock(first.at))}</em>`, small: `${dayOf(first.at)} · first report`, chip: chip('reported', 'Reported once'), scene: 'same',
        panel: `<div class="first pop" data-d=".3"><span class="n">1st</span><div><b>${esc(first.by)}</b><i>“${esc(sayable(first.text))}”</i></div></div>` },
    ];
    if (next.length) {
      const names = next.length > 1 ? `${next.slice(0, -1).join(', ')} and ${next.at(-1)}` : next[0];
      segs.push({ say: `Then ${names} followed.`, big: `<em data-count="2,${n}" data-dur="3.5">2</em> outlets`, small: 'and counting', chip: chip('confirmed', 'Confirmed'), chipFlip: true, scene: 'same',
        panel: `<div class="list">${next.map((b, i) => `<div class="row pop" data-d="${(0.2 + i * 0.7).toFixed(1)}"><span>${i + 2}</span>${esc(b)}</div>`).join('')}${n > next.length + 1 ? `<div class="row pop" data-d="${(0.2 + next.length * 0.7).toFixed(1)}"><span>…</span>${n - next.length - 1} more</div>` : ''}</div>` });
    }
    segs.push({ say: `${n} outlets in ${took.say}. Who do you read first? Follow In the Loop to see who breaks the news.`, show: `${n} outlets in ${took.show}. Who do you read first? Follow In the Loop to see who breaks the news.`,
      big: `<em>${n}</em> in ${esc(took.show)}`, small: `since ${clock(first.at)}`, chip: chip('confirmed', 'Confirmed'),
      end: end('Who had it <em>first?</em>', 'Every story on our map shows who reported it first, and who followed.') });
  } else if (pick.format === 'special') {
    const known = knownOf(st);
    const ok = st.status === 'corroborated';
    const advice = adviceFor(countriesIn(`${st.headline} ${known.map((e) => e.text).join(' ')}`).map((c) => c.name), events, { now });
    hook = `${n} outlets are reporting it. Here's what we know so far.`;
    segs = [{ say: `${dot(spoken(head))} Here's what we know so far.`, show: `${dot(head)} Here's what we know so far.`,
      big: `<em data-count="1,${n}" data-dur="1.6">1</em> outlets`, small: `on it · since ${clock(st.firstSeen || known[0].at)}`, chip: chip(ok ? 'confirmed' : 'reported', ok ? 'Confirmed' : 'Reported'), scene }];
    known.forEach((e, i) => {
      const claim = e.kind === 'claim' && !!e.side;
      const side = sideName(e.side);
      const who = claim ? `${e.by} reports ${side}${/s$/.test(side) ? "'" : "'s"} claim` : e.by;
      segs.push({ say: `${i === 0 ? 'First' : 'Then'}, at ${clock(e.at)}. ${who}: ${spoken(sayable(e.text))}.`, show: `${clock(e.at)}. ${who}: ${sayable(e.text)}`,
        big: `<em>${esc(clock(e.at))}</em>`, small: `${dayOf(e.at)} · ${e.by}`, chip: claim ? chip('claimed', `${cap(sideName(e.side))} claims`) : chip(ok ? 'confirmed' : 'reported', ok ? 'Confirmed' : 'Reported'), scene: 'same',
        panel: `<div class="card${claim ? '' : ' ok'} pop" data-d=".3"><b>${i === 0 ? 'First report' : claim ? `${esc(cap(sideName(e.side)))} claims` : 'Also reported'}</b><span>${esc(e.by)}</span><i>“${esc(sayable(e.text))}”</i></div>` });
    });
    if (advice) segs.push({ say: advice.say, big: '<em>Travel</em>', small: `${advice.country} · US and UK advice`, scene: 'same',
      panel: `<div class="card pop" data-d=".3"><b>What this means for you</b><span>${esc(advice.chip)}</span><i>${esc(advice.say.replace(/^If you're travelling: /, ''))}</i></div>` });
    segs.push({ say: 'What do you want to know next? Follow In the Loop to see how it develops.',
      end: end('What we <em>know.</em>', 'Every story on our map shows who reported what, and when.') });
  } else {
    const change = changeSince(st, pick.since);
    const first = ev(st, 'first')[0];
    const e = change.event;
    const earlier = first && !fromTelegram(first) && first.text ? first : null;
    hook = change.kind === 'confirmed' ? 'Now it’s confirmed by an independent source.' : change.kind === 'disputed' ? 'Now the sources disagree.' : `A new claim from ${sideName(change.event.side)}.`;
    segs = [{ say: `Update on a story we covered: ${spoken(head)}.`, show: `Update on a story we covered: ${head}`, big: 'Update', small: `on a story from ${dayOf(earlier?.at || st.firstSeen)}`, scene,
      ...(earlier ? { panel: `<div class="reply pop" data-d=".2"><b>Earlier · ${esc(clock(earlier.at))}, ${esc(dayOf(earlier.at))}</b><i>${esc(sayable(earlier.text))}</i><span>${esc(earlier.by)}</span></div>` } : {}) }];
    if (change.kind === 'confirmed') {
      segs.push({ say: `Now it's confirmed. ${e.by} reports it too, at ${clock(e.at)}.`, big: '<em>Confirmed</em>', small: `${dayOf(e.at)} · ${e.by}`, chip: chip('confirmed', 'Confirmed'), chipFlip: true, scene: 'same',
        panel: `<div class="card ok pop" data-d=".4"><b>Independent report</b><span>${esc(e.by)}</span>${e.text ? `<i>“${esc(sayable(e.text))}”</i>` : ''}</div>` });
    } else if (change.kind === 'disputed') {
      segs.push({ say: 'Now the sources disagree. The story is disputed.', big: '<em>Disputed</em>', small: `since ${clock(e.at)}, ${dayOf(e.at)}`, chip: chip('disputed', 'Disputed'), chipFlip: true, scene: 'same' });
    } else {
      const who = sideName(e.side);
      segs.push({ say: `A new claim, at ${clock(e.at)}. ${e.by}: ${spoken(sayable(e.text))}.`, show: `A new claim, at ${clock(e.at)}. ${e.by}: ${sayable(e.text)}`,
        big: '<em>New</em> claim', small: `${dayOf(e.at)} · ${e.by}`, chip: chip('claimed', `${cap(who)} claims`), scene: 'same',
        panel: `<div class="card pop" data-d=".4"><b>${esc(cap(who))} claims</b><span>${esc(e.by)}</span><i>“${esc(sayable(e.text))}”</i></div>` });
    }
    if (n >= 3) segs.push({ say: `${n} outlets carry it now.`, big: `<em data-count="1,${n}" data-dur="2">1</em> outlets`, small: 'carry it now', scene: 'same',
      panel: `<div class="big pop" data-d=".2"><strong data-count="1,${n}" data-dur="2">1</strong><span>outlets carrying it</span></div>${tagsOf(st)}` });
    segs.push({ say: 'What do you think happens next? Follow so you don\'t miss what changes.', end: end(change.kind === 'confirmed' ? 'Now it’s <em>confirmed.</em>' : change.kind === 'disputed' ? 'Now it’s <em>disputed.</em>' : 'A <em>new</em> claim.', 'Every story on our map is tracked until it’s confirmed, disputed or denied.') });
  }
  const link = storyMapUrl(st);
  const id = `${pick.format}-${storyKey(st.id)}-${new Date(now).toISOString().slice(0, 10).replace(/-/g, '')}`;
  const series = FORMATS[pick.format];
  const extra = pick.format === 'special' ? adviceFor(countriesIn(st.headline).map((c) => c.name), events, { now })?.line || null : null;
  return { id, format: pick.format, series, storyId: st.id, region: st.region || null, headline: head, slug, nomap, segs, link, captions: captionsOf({ format: pick.format, hook, head, link, extra }) };
}

/** Cut `s` at a word so it fits in `room` units of `channel`'s count. */
function fit(channel, s, room) {
  if (lengthFor(channel, s) <= room) return s;
  let out = s;
  while (out && lengthFor(channel, `${out}…`) > room) out = out.slice(0, Math.max(0, out.lastIndexOf(' ', out.length - 2))) || out.slice(0, -1);
  return `${out.replace(/[\s,;:–—-]+$/, '')}…`;
}

/** Captions for every channel: links to the story on the map, tagged per channel. */
export function captionsOf({ format, series, hook, head, link, extra = null }) {
  // Plain words, not our format names (video research, 6 Dec 2026: "Claim → Confirmed: …" means nothing to a scroller).
  const lead = TITLE_LEAD[format] ?? (series ? `${series}:` : '');
  const text = (ch) => {
    const tail = `\n\nFull story: ${tagUrl(link, ch, { campaign: 'story-video' })}`;
    const top = `${lead} ${head}`.trim();
    const room = LIMITS[ch] - lengthFor(ch, `${top}\n\n${tail}`);
    return room > 20 ? `${top}\n\n${fit(ch, hook, room)}${tail}` : `${fit(ch, top, LIMITS[ch] - lengthFor(ch, tail))}${tail}`;
  };
  const short = [`${lead} ${head}`.trim(), hook, extra, ASK[format], END].filter(Boolean).join('\n');
  const youtubeTitle = fit('youtubeTitle', `${lead} ${head}`.trim(), LIMITS.youtubeTitle - 9); // room for " #Shorts"
  return {
    bluesky: { text: text('bluesky') },
    threads: { text: text('threads') },
    x: { text: text('x') },
    tiktok: { text: short },
    instagram: { text: short },
    youtube: { title: youtubeTitle, text: `${hook}${extra ? `\n\n${extra}` : ''}\n\nFollow the story live: ${tagUrl(link, 'youtube', { campaign: 'story-video' })}` },
  };
}
