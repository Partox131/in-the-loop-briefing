// A stable address for every storyline (project review D4, 3 Dec 2026).
//
// The server keeps storylines over days in stories.json (scripts/stories.js),
// each with an id that never changes (the uri of its earliest post). Its page
// lives at /story/<key>/, where the key is a short hash of that id, so links
// stay short and the same for as long as the storyline is kept. The live map
// opens the storyline's panel from ?story=<key>.
//
// Browser-safe: no Node imports.

export const SITE = 'https://inthelooplive.com';

/** A short, stable key for a storyline id: 8 base-36 characters (FNV-1a, 40 bits). */
export function storyKey(id) {
  // two 32-bit FNV-1a hashes with different seeds, so 8 characters carry ~41 bits
  const fnv = (seed) => {
    let h = seed >>> 0;
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h;
  };
  const a = fnv(0x811c9dc5).toString(36).padStart(7, '0').slice(-5);
  const b = fnv(0x01000193).toString(36).padStart(7, '0').slice(-3);
  return a + b;
}

/** The page of a storyline: /story/<key>/ (relative to the site, or absolute with `site`). */
export const storyPath = (id) => `story/${storyKey(id)}/`;
export const storyUrl = (id, site = SITE) => `${site}/${storyPath(id)}`;

/** The site segment a stored storyline's region sits in: 'us', 'ca' or null (Geopolitics). */
export const SEGMENT_OF_REGION = { 'us-politics': 'us', 'ca-politics': 'ca' };
const segQuery = (seg) => (seg === 'us' || seg === 'ca' ? `segment=${seg}&` : '');

/** A stored storyline on the live map, its panel open: /?story=<key> (with its segment). */
export const storyMapUrl = (st, site = SITE) => `${site}/?${segQuery(SEGMENT_OF_REGION[st.region])}story=${storyKey(st.id)}`;

/**
 * The deep link of a Breaking or Hot alert (push, social post) the server
 * doesn't keep yet: the map opens that exact story while it is Breaking or
 * Hot, then the stored storyline holding its post, else the place it is about.
 * `id` is the alert's lead post uri (src/live.js alertNews), `segment` 'geo', 'us' or 'ca'.
 */
export function alertUrl({ id, topicId, segment }, site = SITE) {
  const topic = topicId ? `&topic=${encodeURIComponent(topicId)}` : '';
  return `${site}/?${segQuery(segment)}alert=${storyKey(id)}${topic}`;
}

/** The stored storyline holding a post whose key is `key` (an alert link), or null. */
export function storyByItemKey(doc, key) {
  if (!doc?.storylines || !key) return null;
  return doc.storylines.find((s) => storyKey(s.id) === key || (s.items || []).some((u) => storyKey(u) === key)) || null;
}

/** The stored storyline (stories.json) with this key, or null. */
export function storyByKey(doc, key) {
  if (!doc?.storylines || !key) return null;
  return doc.storylines.find((s) => storyKey(s.id) === key) || null;
}

/** The stored storyline that holds a post or article (by uri), or null. */
export function storyOfItem(doc, uri) {
  if (!doc?.storylines || !uri) return null;
  let index = ITEMS.get(doc);
  if (!index) {
    index = new Map();
    for (const s of doc.storylines) for (const u of s.items || []) index.set(u, s);
    ITEMS.set(doc, index);
  }
  return index.get(uri) || null;
}
const ITEMS = new WeakMap();
