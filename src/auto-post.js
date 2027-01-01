// Auto-posting breaking and hot news to our social channels (Studio, server/studio.js).
//
// 2 Dec 2026: "whatever we post on push notification can also be posted on
// our channels, this way we cover hot and breaking news in real time (this
// excludes channels that require video). Then, we just can tune the content we
// post or push notif all in one place."
//
// The push service (server/push.js) records every breaking or hot storyline in
// push.db (`stories`). Studio reads that table every minute, picks what to post
// under the settings below, holds each post for a few minutes so the editor can cancel
// it, then publishes it to Bluesky, Threads and X, and its share card as an
// Instagram Story (3 Dec 2026).
// Both services read the same settings file (alert-settings.json): Studio edits
// it, and push.js uses its `push` switches.
//
// Pure functions only, so the rules are tested in test/auto-post.test.js.

import { lengthFor, LIMITS } from './social-publish.js?v=fb1f7abd01';
import { isJustIn } from './just-in.js?v=fb1f7abd01';
import { deniedLine } from './credibility.js?v=fb1f7abd01';
import { tagUrl } from './utm.js?v=fb1f7abd01';
import { cleanStorySettings, STORY_DEFAULTS } from './story-video.js?v=fb1f7abd01';
import { cleanLeanSettings, LEAN_DEFAULTS } from './lean-video.js?v=fb1f7abd01';
import { BALANCE_DEFAULTS, cleanBalance, fairShares, rank } from './post-score.js?v=fb1f7abd01';

const MIN = 60_000;
const HOUR = 60 * MIN;

/**
 * The channels alerts may go to: text posts, plus the story's share card as an
 * Instagram Story (`igstory`, 3 Dec 2026), drawn on the server by
 * src/card-render.js, and that card animated as an Instagram Reel (`igreel`,
 * 19 Dec 2026, made by the public repo's Card video workflow). No TikTok or YouTube.
 */
export const ALERT_CHANNELS = ['bluesky', 'threads', 'x', 'igstory', 'igreel'];

/** Defaults (2 Dec 2026). The editor tunes them in Studio's Alerts section. */
export const DEFAULT_SETTINGS = {
  autopost: true,          // master switch for social posts (Pause in Studio turns it off)
  holdMinutes: 5,          // a post waits this long in Studio, with Cancel, before it goes out
  gapMinutes: 20,          // at least this long between two hot posts (breaking never waits)
  maxPerDay: 12,           // Hot posts in 24 hours, a second cap beside hot.maxPerDay (Breaking is never capped or counted)
  maxAgeMinutes: 60,       // only stories first seen alerting this recently
  breaking: { push: true, post: true },
  hot: { push: true, post: true, maxPerDay: 6 },
  // igstory: the alert's share card as an Instagram Story. Off for the editor's test on 3 Dec 2026, on since
  // 4 Dec 2026 ("I want breaking news and hot news cards to be automatically be posted on instagram's stories").
  // igreel: the card animated as an Instagram Reel (19 Dec 2026). Built on, posting off: the same night the
  // editor paused every video but the morning and evening ones ("for now").
  channels: { bluesky: true, threads: true, x: true, igstory: true, igreel: false },
  // The morning video (the daily clip in the drafts) goes to Instagram (as a Reel),
  // TikTok and YouTube on its own after the same hold (2 Dec 2026: "tiktok and
  // youtube can be the morning one for now"; Instagram added 3 Dec 2026 once its
  // connection worked: "make sure instagram posts also upload automatically").
  video: { instagram: true, tiktok: true, youtube: true },
  // The morning brief (the "Last 24 hours" text post in the drafts) goes to Bluesky, Threads and X
  // on its own at 8 AM Toronto, like the morning video (7 Dec 2026).
  brief: { bluesky: true, threads: true, x: true },
  // The evening video ("The last 24 hours", up to 8 stories), made at 6 PM Toronto and posted to the
  // video channels above after the same hold (19 Dec 2026, after the Fort Emergency review).
  evening: { on: true },
  // Story videos made from the news and posted on their own (src/story-video.js; 5 Dec 2026).
  story: { ...STORY_DEFAULTS, on: false }, // paused 19 Dec 2026 (see v below)
  // US and Canadian lean videos, a pipeline of their own with their own cap (src/lean-video.js; 15 Dec 2026).
  lean: { ...LEAN_DEFAULTS, on: false },   // paused 19 Dec 2026 (see v below)
  // Which Hot card or story video goes next: a score for how big the story is, balanced across regions and
  // video types (src/post-score.js; 6 Dec 2026). Breaking never waits for it.
  balance: BALANCE_DEFAULTS,
  // Settings version: files before 2 predate Instagram Stories being on; files before 3 predate the
  // video pause (19 Dec 2026, the editor: "only the morning video and the evening video... For the rest
  // of the videos, let's pause them for now"), so story and lean videos turn off once. Studio's switches
  // turn them back on, and a file saved since keeps that choice.
  v: 3,
};

/** Video channels the morning clip may go to on its own. */
export const VIDEO_CHANNELS = ['instagram', 'tiktok', 'youtube'];
/** Where the morning brief posts on its own (7 Dec 2026). */
export const BRIEF_CHANNELS = ['bluesky', 'threads', 'x'];

const int = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);

/** Story and lean videos are off in a file saved before the 19 Dec 2026 video pause (version 3). */
const paused = (x, o, key) => (o.v >= 3 && typeof o[key]?.on === 'boolean' ? x : { ...x, on: false });

/** Settings from a file or a form, with every value in range and defaults filled in. */
export function cleanSettings(o = {}) {
  const d = DEFAULT_SETTINGS;
  const b = o.breaking || {}, h = o.hot || {}, c = o.channels || {}, v = o.video || {}, br = o.brief || {}, ev = o.evening || {};
  return {
    autopost: bool(o.autopost, d.autopost),
    holdMinutes: int(o.holdMinutes, 0, 60, d.holdMinutes),
    gapMinutes: int(o.gapMinutes, 0, 240, d.gapMinutes),
    maxPerDay: int(o.maxPerDay, 0, 50, d.maxPerDay),
    maxAgeMinutes: int(o.maxAgeMinutes, 10, 360, d.maxAgeMinutes),
    breaking: { push: bool(b.push, d.breaking.push), post: bool(b.post, d.breaking.post) },
    hot: { push: bool(h.push, d.hot.push), post: bool(h.post, d.hot.post), maxPerDay: int(h.maxPerDay, 0, 50, d.hot.maxPerDay) },
    // A file saved before version 2 (4 Dec 2026) had Instagram Story off only for the test, so it turns on.
    channels: Object.fromEntries(ALERT_CHANNELS.map((ch) => [ch, ch === 'igstory' && !(o.v >= 2) ? true : bool(c[ch], d.channels[ch])])),
    video: Object.fromEntries(VIDEO_CHANNELS.map((ch) => [ch, bool(v[ch], d.video[ch])])),
    brief: Object.fromEntries(BRIEF_CHANNELS.map((ch) => [ch, bool(br[ch], d.brief[ch])])),
    evening: { on: bool(ev.on, d.evening.on) },
    story: paused(cleanStorySettings(o.story), o, 'story'),
    lean: paused(cleanLeanSettings(o.lean), o, 'lean'),
    balance: cleanBalance(o.balance),
    v: 3,
  };
}

/**
 * The settings from alert-settings.json's text (project review, 2 Dec 2026, A5a).
 * No file yet (`text` null): the defaults. A file that exists but can't be read
 * or isn't valid JSON: the defaults with autoposting **off** and `unreadable`
 * set, so a broken file never posts on its own; Studio shows it and the editor saves
 * the settings again.
 */
export function settingsFromText(text) {
  if (text == null) return cleanSettings({});
  try {
    const o = JSON.parse(text);
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('not an object');
    return cleanSettings(o);
  } catch {
    return { ...cleanSettings({}), autopost: false, unreadable: true };
  }
}

/** Read alert-settings.json with settingsFromText. `read` is readFileSync (tests pass a fake). */
export function readSettingsFile(file, read) {
  let text;
  try { text = read(file, 'utf8'); } catch (err) { text = err?.code === 'ENOENT' ? null : undefined; }
  return text === undefined ? { ...cleanSettings({}), autopost: false, unreadable: true } : settingsFromText(text);
}

/** Which kinds push (for server/push.js). */
export const pushKinds = (s) => new Set(['breaking', 'hot'].filter((k) => cleanSettings(s)[k].push));

/** The map link for a post (its story, else its region), tagged so GA4 shows which channel brought the visit. */
export function alertLink(item, channel) {
  // the story's own panel on the map when the server keeps it (project review D4),
  // else the alert's deep link to the same story (5 Dec 2026), else its region
  return tagUrl(item.storyUrl || item.alertUrl || item.mapUrl || item.url || 'https://inthelooplive.com/', channel, { campaign: 'alert' });
}

/** "Reported by Reuters, AP and 2 more outlets" (never "confirmed": alerts are reports). */
export function reportedBy(item) {
  const names = (item.names || []).filter(Boolean).slice(0, 3);
  const n = Math.max(Number(item.outlets) || 0, names.length);
  if (!names.length) return n > 1 ? `Reported by ${n} outlets.` : '';
  const more = n - names.length;
  if (more > 0) return `Reported by ${names.join(', ')} and ${more} more outlet${more > 1 ? 's' : ''}.`;
  if (names.length === 1) return `Reported by ${names[0]}.`;
  return `Reported by ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`;
}

/** What follows the headline: who denies it (27 Dec 2026), then who reported it. */
const underHeadline = (item) => [deniedLine(item.denied), reportedBy(item)].filter(Boolean).join('\n\n');

/**
 * The label on top: "JUST IN · Middle East" in a breaking story's first 15
 * minutes, then "BREAKING · Middle East" (19 Dec 2026, like the outlets), or
 * "Developing · Middle East" for Hot.
 */
export const alertLabel = (item, now = new Date()) => `${item.kind === 'hot' ? 'Developing' : isJustIn(item.brokeAt, now) ? 'JUST IN' : 'BREAKING'} · ${item.areaLabel || item.topicLabel || 'World'}`;

/** Cut `s` at a word so it fits in `n` units of `channel`'s count, with an ellipsis. */
function fit(channel, s, n) {
  if (lengthFor(channel, s) <= n) return s;
  let out = s;
  while (out && lengthFor(channel, `${out}…`) > n) out = out.slice(0, Math.max(0, out.lastIndexOf(' ', out.length - 2))) || out.slice(0, -1);
  return `${out.replace(/[\s,;:–—-]+$/, '')}…`;
}

/**
 * The post for one channel: {text} for Bluesky and Threads (link in the text, so
 * Bluesky shows a card), {text, reply} for X (link in the reply: X buries links).
 */
export function composeAlert(item, channel, now = new Date()) {
  if (channel === 'igstory') return { text: '' }; // the card alone: Stories take no caption
  if (channel === 'igreel') { // an Instagram caption: links don't work there, the bio link does
    const by = underHeadline(item);
    return { text: `${alertLabel(item, now)}\n\n${String(item.headline || '').trim()}${by ? `\n\n${by}` : ''}\n\nFull story: link in bio` };
  }
  const head = alertLabel(item, now);
  const by = underHeadline(item);
  const link = alertLink(item, channel);
  const tail = channel === 'x' ? (by ? `\n\n${by}` : '') : `${by ? `\n\n${by}` : ''}\nLive map: ${link}`;
  const room = LIMITS[channel] - lengthFor(channel, `${head}\n\n${tail}`);
  const text = `${head}\n\n${fit(channel, String(item.headline || '').trim(), room)}${tail}`;
  return channel === 'x' ? { text, reply: `Live map: ${link}` } : { text };
}

/**
 * Which stories to queue now.
 * @param {object[]} stories  from push.db: {key, firstAt (ms), lastAt (ms), item}
 * @param {object[]} queued   alerts already queued in the last 24 hours: {key, kind, status, createdAt (ms)}
 * @param {object}   settings cleanSettings() output
 * @param {number}   now      ms
 * @param {object}   ctx      for the balance (src/post-score.js): { posted: [{area, at}] our automatic posts
 *                            (cards and videos) of the last 24 hours, videos: [{format, at}], status(story) → its
 *                            storyline's status }
 * Breaking is never capped, never counts toward a cap and never waits (3 Dec 2026):
 * the daily limits are for Hot only. With the balance on, one Hot story at a time goes out:
 * the best post score, however low (the score sets the order, never blocks; 10 Dec 2026); the rest wait for the next slot.
 * @returns {{post: object[], capped: object[], scored: {key, score, ...}[]}} stories to post, hot ones held
 *   back by a daily cap, and every Hot story scored this round (for Studio)
 */
export function pickAlerts(stories, queued, settings, now, ctx = {}) {
  const s = cleanSettings(settings);
  const out = { post: [], capped: [], scored: [] };
  if (!s.autopost) return out;
  const seen = new Set(queued.map((q) => q.key));
  const counted = queued.filter((q) => ['held', 'sending', 'sent'].includes(q.status) && now - q.createdAt < 24 * HOUR);
  let hot = counted.filter((q) => q.kind === 'hot').length; // Breaking never counts (3 Dec 2026)
  let last = Math.max(0, ...counted.map((q) => q.createdAt));
  const fresh = stories
    .filter((x) => !seen.has(x.key) && isCurrent(x, now) && now - x.firstAt <= s.maxAgeMinutes * MIN && s[kindOf(x)]?.post)
    .sort((a, b) => Number(kindOf(a) === 'hot') - Number(kindOf(b) === 'hot') || a.firstAt - b.firstAt);
  const capHot = Math.min(s.maxPerDay, s.hot.maxPerDay);
  if (s.balance.on) {
    for (const x of fresh.filter((y) => kindOf(y) === 'breaking')) { out.post.push(x); last = now; }
    const hots = fresh.filter((y) => kindOf(y) === 'hot');
    if (!hots.length) return out;
    if (hot >= capHot) { out.capped.push(...hots); return out; }
    const posted = [...(ctx.posted || []), ...out.post.map((x) => ({ area: x.item?.area, at: now }))];
    const { best, scored } = rank(hots.map((x) => ({ x, kind: 'hot', outlets: x.item?.outlets, status: ctx.status?.(x) ?? 'corroborated', at: x.firstAt, area: x.item?.area })),
      { fair: fairShares(stories.map((y) => ({ area: y.item?.area, firstAt: y.firstAt })), now), posted, strength: s.balance.strength }, now);
    out.scored = scored.map(({ c, s: sc }) => ({ key: c.x.key, area: c.area, ...sc }));
    if (best && now - last >= s.gapMinutes * MIN) out.post.push(best.c.x); // else: wait for the gap
    return out;
  }
  for (const x of fresh) {
    const isHot = kindOf(x) === 'hot';
    if (isHot && hot >= capHot) { out.capped.push(x); continue; }
    if (isHot && now - last < s.gapMinutes * MIN) continue; // try again next round
    out.post.push(x);
    if (isHot) hot++; last = now;
  }
  return out;
}

const kindOf = (x) => (x.item?.kind === 'hot' ? 'hot' : 'breaking');
/** Still breaking or hot at the push service's latest rounds (every 3 minutes). */
export const isCurrent = (x, now) => now - x.lastAt <= 15 * MIN;
