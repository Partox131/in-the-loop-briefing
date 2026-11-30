// A "topic" is what a user wants to stay in the loop on: a set of keywords,
// phrases and hashtags to include, optional ones to exclude, and optional
// language filters. The same matcher is used for search results and for the
// live Jetstream feed, so both paths agree on what counts as "on topic".

/**
 * @typedef {Object} Topic
 * @property {string} id
 * @property {string} label
 * @property {string[]} include  keywords, "multi word phrases" or #hashtags
 * @property {string[]} exclude
 * @property {string[]} langs    BCP-47 language prefixes, e.g. ["en"]; empty = any
 * @property {string[]} require  optional context terms: if set, a post must ALSO
 *                               match one of these (e.g. "Iran" AND "strike")
 */

/** Build a topic from loose input, normalising and validating fields. */
export function makeTopic({ id, label, include = [], exclude = [], langs = [], require = [] }) {
  const clean = (xs) => [...new Set(xs.map((s) => String(s).trim()).filter(Boolean))];
  const inc = clean(include);
  if (inc.length === 0) throw new Error('A topic needs at least one include term.');
  return {
    id: id || slug(inc[0]),
    label: label || inc.join(', '),
    include: inc,
    exclude: clean(exclude),
    langs: clean(langs).map((l) => l.toLowerCase()),
    require: clean(require),
  };
}

function slug(s) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Scripts written without spaces between words: plain substring match.
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

// The regex body for a word or phrase: whitespace-tolerant, and a word ending
// in "*" matches any ending ("атак*" = атака, атаки, атакував), for inflected
// languages like Ukrainian and Russian.
function wordBody(t) {
  return t
    .split(/\s+/)
    .map((w) => (w.length > 1 && w.endsWith('*') ? `${escapeRe(w.slice(0, -1))}[\\p{L}\\p{N}'’ʼ]*` : escapeRe(w)))
    .join('\\s+');
}

// Compiled terms, shared: the hierarchy repeats many terms across nodes, and
// Unicode-aware regexes are slow to build (site audit, 29 Nov 2026: building
// them was ~1.5 s of a phone's start-up).
const termCache = new Map();

/**
 * Compile a term into a predicate over (lowercased text, set of lowercased tags).
 * - "#tag"   matches the hashtag facet/tag list, or "#tag" in the text.
 * - "phrase" matches on word boundaries, case-insensitive, whitespace-tolerant;
 *   a word ending in "*" matches any ending (word prefix)
 *   (substring match for Chinese/Japanese/Thai, which don't separate words).
 */
export function compileTerm(term) {
  const t = term.toLowerCase();
  let test = termCache.get(t);
  if (test) return test;
  // Regexes are built on first use, and only tried when a plain substring the
  // match can't do without is in the text: most terms never meet a post that
  // could match them, so most are never built.
  if (t.startsWith('#')) {
    const tag = t.slice(1);
    let re;
    test = (text, tags) => tags.has(tag) || (text.includes(`#${tag}`) && (re ??= new RegExp(`(^|[^\\p{L}\\p{N}_])#${escapeRe(tag)}(?![\\p{L}\\p{N}_])`, 'u')).test(text));
  } else if (NO_SPACES.test(t)) {
    test = (text) => text.includes(t);
  } else {
    const lit = literalOf(t);
    let re;
    test = (text) => text.includes(lit) && (re ??= new RegExp(`(^|[^\\p{L}\\p{N}_])${wordBody(t)}(?![\\p{L}\\p{N}_])`, 'u')).test(text);
  }
  termCache.set(t, test);
  return test;
}

// The longest plain piece a term's match must contain: its longest word,
// without a trailing "*".
function literalOf(t) {
  return t.split(/\s+/).map((w) => (w.length > 1 && w.endsWith('*') ? w.slice(0, -1) : w)).sort((x, y) => y.length - x.length)[0] || t;
}

/**
 * One predicate for "does any of these terms match?": the plain words and
 * phrases go into a single regex (one compile and one scan instead of one per
 * term), built on first use and only tried when one of the terms' plain
 * pieces is in the text; hashtags and no-space scripts are checked as
 * compileTerm would. Same answer as terms.some((t) => compileTerm(t)(text, tags)).
 */
export function anyTerm(terms) {
  const words = [], lits = [], others = [];
  for (const term of terms) {
    const t = term.toLowerCase();
    if (t.startsWith('#') || NO_SPACES.test(t)) others.push(compileTerm(t));
    else { words.push(wordBody(t)); lits.push(literalOf(t)); }
  }
  let re;
  const wordHit = (text) => lits.some((l) => text.includes(l))
    && (re ??= new RegExp(`(^|[^\\p{L}\\p{N}_])(?:${words.join('|')})(?![\\p{L}\\p{N}_])`, 'u')).test(text);
  return (text, tags) => (words.length > 0 && wordHit(text)) || others.some((test) => test(text, tags));
}

// A post's lowercased text and tags, worked out once however many topics test it.
const prepared = new WeakMap();
function prep(post) {
  let p = prepared.get(post);
  if (!p) {
    p = { text: (post.text || '').toLowerCase(), tags: new Set((post.tags || []).map((t) => t.toLowerCase())) };
    if (post && typeof post === 'object') prepared.set(post, p);
  }
  return p;
}

/**
 * Returns a function (post) => { matched: boolean, terms: string[] }.
 * `post` is a normalised post (see normalize.js): { text, tags, langs }.
 * Most posts match none of a topic's terms, so one combined check runs first
 * and the terms are only tested one by one when something matched.
 */
export function compileMatcher(topic) {
  const anyInc = anyTerm(topic.include);
  const anyExc = topic.exclude.length ? anyTerm(topic.exclude) : null;
  const anyReq = topic.require?.length ? anyTerm(topic.require) : null;
  const langs = topic.langs;
  let inc = null; // compiled on first use

  return (post) => {
    if (langs.length && post.langs?.length) {
      const ok = post.langs.some((l) => langs.some((want) => l.toLowerCase().startsWith(want)));
      if (!ok) return { matched: false, terms: [] };
    }
    const { text, tags } = prep(post);
    if (!anyInc(text, tags)) return { matched: false, terms: [] };
    if (anyExc?.(text, tags)) return { matched: false, terms: [] };
    if (anyReq && !anyReq(text, tags)) return { matched: false, terms: [] };
    inc ??= topic.include.map((term) => ({ term, test: compileTerm(term) }));
    const terms = inc.filter(({ test }) => test(text, tags)).map(({ term }) => term);
    return { matched: terms.length > 0, terms };
  };
}
