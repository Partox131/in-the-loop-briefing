// The evening video never repeats a story the morning video told (25 Dec 2026, the
// editor's rule). Both pick the biggest stories of the last 24 hours, so until then
// every evening video told one to four of the morning's again.
//
// The morning run writes the stories it told beside the video (<name>.told.json,
// `toldOf`); the evening run (tools/news-video.cjs) reads it and leaves out
//   - a story in the same storyline on our server (stories.json), whatever its headline now, and
//   - a story whose headline shares enough distinctive words with one it told (`sameWords`).
// The next biggest stories take their places; a video with fewer new stories is shorter,
// never topped up with a repeat. Pure functions: test/told.test.js.

import { wordsOf } from './similar.js?v=e22c590166';
import { distinctWords } from './story-video.js?v=e22c590166';

/** Two words for one thing, that told-apart headlines used: "2020 port explosion" and "port blast", "Crimean Bridge" and "Crimea bridge". */
const SAME = { explosion: 'blast', crimean: 'crimea', cuban: 'cuba' };
const fold = (text) => String(text || '').replace(/\b(?:explosion|crimean|cuban)\b/gi, (w) => SAME[w.toLowerCase()]);

/**
 * Do two headlines tell the same story? At least two distinctive words in common
 * (names, places, things; not "Iran" or "attack") and half the shorter one's words.
 * Set on the morning and evening videos of 19 to 25 Dec 2026.
 */
export function sameWords(x, y) {
  const a = fold(x), b = fold(y);
  const da = distinctWords(a), db = distinctWords(b);
  if ([...da].filter((w) => db.has(w)).length < 2) return false;
  const wa = new Set(wordsOf(a)), wb = new Set(wordsOf(b));
  return [...wa].filter((w) => wb.has(w)).length / Math.min(wa.size, wb.size) >= 0.5;
}

/** What a video told, to keep beside it: each story's headline, the words it was told in, and its post. */
export const toldOf = (spec) => spec.segs.filter((s) => s.kind === 'story')
  .map((s) => ({ headline: s.card.text, said: s.show.replace(/\*/g, ''), uri: s.uri || null }));

/** The same from a video's script (<name>.script.txt), for a video made without a told list: the lines between the opening and the end. */
export const toldFromScript = (text) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(1, -1)
  .map((l) => ({ headline: l.replace(/ (?:Not yet confirmed|That's one side's claim|Sources disagree)\.$/, ''), said: null, uri: null }));

/**
 * The stories a second video can tell: those the first one didn't, biggest first, one per
 * topic (so when a topic's top story was told, its next one gets its place).
 * @param {object[]} stories     window.itlClipStories
 * @param {object[]} told        `toldOf` or `toldFromScript` of the earlier video
 * @param {object[]} storylines  stories.json's storylines ([] when it can't be read)
 * @returns {{ fresh: object[], repeats: { headline: string, told: string }[] }}
 */
export function withoutTold(stories, told, storylines = []) {
  const lineOf = new Map();
  for (const s of storylines) for (const u of [s.id, ...(s.items || [])]) lineOf.set(u, s.id);
  const line = (uri) => (uri ? lineOf.get(uri) || uri : null);
  const repeats = [], topics = new Set();
  const fresh = [...stories].sort((a, b) => (b.sources || []).length - (a.sources || []).length).filter((s) => {
    const mine = line(s.uri);
    const was = told.find((t) => (mine && mine === line(t.uri)) || [t.headline, t.said].some((x) => x && sameWords(s.headline, x)));
    if (was) { repeats.push({ headline: s.headline, told: was.headline }); return false; }
    // Telegram-led stories can't be told, so they don't take their topic's place
    if (!s.topicId || s.telegram) return true;
    return !topics.has(s.topicId) && topics.add(s.topicId);
  });
  return { fresh, repeats };
}
