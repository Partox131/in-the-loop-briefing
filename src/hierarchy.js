// Topic hierarchy: Politics > Geopolitics > Middle East > Iran war.
//
// Each node can have its own matching rules (include / require / exclude),
// and one or more parents (a "polyhierarchy": the Iran war also lives under
// Energy > Oil). Following a node means following it AND everything below
// it, but higher nodes use a longer time window and only surface the top few
// items per child. See docs/design/topic-tracking.md.

import { anyTerm, compileMatcher, compileTerm, makeTopic } from './topic.js?v=e39e058872';
import { USA, WORLD } from './places.js?v=e39e058872';

// "@world" / "@usa" in `abroad` stand for the place lists in src/places.js.
const PLACE_LISTS = { '@world': WORLD, '@usa': USA };
const expand = (terms) => (terms || []).flatMap((t) => PLACE_LISTS[t] || [t]);
/**
 * A term for `home`: lowercase terms as usual; "=US" matches exactly that case
 * in the original text, so the country "US" is not the word "us".
 */
const compileHome = (term) => {
  if (!term.startsWith('=')) return compileTerm(term);
  const word = term.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[^\\p{L}\\p{N}_])${word}(?![\\p{L}\\p{N}_])`, 'u');
  return (text, tags, raw) => re.test(raw);
};

/**
 * @typedef {Object} TopicNode
 * @property {string} id
 * @property {string} label
 * @property {string[]} parents
 * @property {import('./topic.js?v=e39e058872').Topic|null} topic  own matching rules, null for pure categories
 * @property {Record<string,string[]>} lenses         lens name -> terms
 */

/** Build a hierarchy from an object shaped like topics.hierarchy.example.json. */
export function makeHierarchy(spec) {
  const nodes = new Map();
  for (const [id, n] of Object.entries(spec)) {
    const parents = n.parents ?? (n.parent ? [n.parent] : []);
    // broad: words that also turn up in other conflicts ("energy infrastructure",
    // "refinery", "nuclear facility"). They match like `include`, but a post
    // matched by broad words alone only counts here if it also names this
    // story's own conflict: one of `anchor`, or a word from a parent topic's
    // `include` ("Ukraine"). Keeps an Iranian commander's threat to hit
    // regional energy infrastructure off "Strikes on Ukrainian cities".
    const include = [...(n.include || []), ...(n.broad || [])];
    const topic = include.length
      ? makeTopic({ id, label: n.label, include, exclude: n.exclude, langs: n.langs, require: n.require })
      : null;
    const broad = n.broad?.length ? new Set(n.broad.map((t) => t.toLowerCase())) : null;
    const anchor = n.anchor || [];
    // place: where it sits on the live map ({ lon, lat }), for nodes tied to a place.
    // map: the live-map view a region is drawn with (src/geo.js MAP_VIEWS).
    // gate: terms a post must also contain to count anywhere under this node
    // (Geopolitics uses it so "Taiwan" film-award news stays off the map).
    const gate = n.gate?.length ? n.gate.map(compileTerm) : null;
    // gateIgnore: phrases that contain a gate word but aren't about it ("price
    // war", "first aid"); blanked out before the gate is checked (project
    // review C3, 3 Dec 2026).
    // One regex for all of them (applied to every post, so kept cheap).
    const ignore = (n.gateIgnore || []).map((t) => t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
    const gateIgnore = ignore.length ? new RegExp(`(^|[^\\p{L}\\p{N}_])(?:${ignore.join('|')})(?![\\p{L}\\p{N}_])`, 'gu') : null;
    // abroad + home: a post that names somewhere else (the UK, Venice) only
    // counts under this gated node if it also names a `home` term, something
    // unmistakably from here ("Trump", "Congress"). Words like "immigration"
    // or "2028" pass a gate in any country; this keeps UK migration figures
    // and the 2028 Venice Biennale out of US politics. Applies to the
    // segment's own sources too (a Canadian outlet's story about Trump alone).
    const abroad = n.abroad?.length ? expand(n.abroad).map(compileTerm) : null;
    const home = (n.home || []).map(compileHome);
    // spots: the cities a story spans (strikes inside Russia hit many), each a
    // small dot on the map when posts name it: { name, lon, lat, terms }.
    const spots = (n.spots || []).map((x) => ({ name: x.name, lon: x.lon, lat: x.lat, test: (x.terms || [x.name]).map(compileTerm) }));
    // stages: the steps an ongoing fight goes through (a lawsuit, a bill),
    // each with the words reports use when it gets there: [{ label, terms }].
    const stages = (n.stages || []).map((x) => ({ label: x.label, test: (x.terms || [x.label]).map(compileTerm) }));
    // icon: a small 3D model drawn instead of a plain bubble (the White House…), see public/live.html SCULPTURES.
    // about: one hand-written line saying what a topic or story is (shown on the map and story page).
    // ownSources: a segment whose sources only cover it (Canadian outlets): their
    // posts pass its gate without naming Canada, and stay out of other segments.
    nodes.set(id, { id, label: n.label || id, about: n.about || '', spots, stages, parents, topic, gate, gateIgnore, ownSources: Boolean(n.ownSources), lenses: n.lenses || {}, abroad, home, place: n.place || null, map: n.map || null, icon: n.icon || null, broad, anchor });
  }
  const children = new Map([...nodes.keys()].map((id) => [id, []]));
  for (const n of nodes.values()) {
    for (const p of n.parents) {
      if (!nodes.has(p)) throw new Error(`Topic "${n.id}" has unknown parent "${p}".`);
      children.get(p).push(n.id);
    }
  }

  const walk = (start, next) => {
    const out = [];
    const seen = new Set([start]);
    const stack = [...next(start)];
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      stack.push(...next(id));
    }
    return out;
  };
  const get = (id) => {
    const n = nodes.get(id);
    if (!n) throw new Error(`Unknown topic "${id}". Available: ${[...nodes.keys()].join(', ')}`);
    return n;
  };
  const descendants = (id) => (get(id), walk(id, (x) => children.get(x)));
  const ancestors = (id) => walk(id, (x) => get(x).parents);

  /** Levels below this node: 0 for a leaf topic. */
  const height = (id) => {
    const kids = children.get(id);
    return kids.length ? 1 + Math.max(...kids.map(height)) : 0;
  };

  /** One canonical path for display: first parent all the way up. */
  const path = (id) => {
    const out = [get(id).label];
    for (let n = get(id); n.parents.length; n = get(n.parents[0])) out.unshift(get(n.parents[0]).label);
    return out.join(' > ');
  };

  const matchers = new Map(
    [...nodes.values()].filter((n) => n.topic).map((n) => [n.id, compileMatcher(n.topic)]),
  );

  // Nodes with broad words: the test that anchors them (own `anchor` words, or
  // any parent topic's include words), built on first use.
  const anchors = new Map();
  const anchorOf = (id) => {
    let test = anchors.get(id);
    if (!test) {
      const terms = [...get(id).anchor, ...ancestors(id).flatMap((a) => get(a).topic ? get(a).topic.include : [])];
      test = terms.length ? anyTerm(terms) : () => false;
      anchors.set(id, test);
    }
    return test;
  };
  /** Matched by broad words alone, and nothing names this story's conflict? */
  const unanchored = (id, terms, post) => {
    const { broad } = get(id);
    if (!broad || !terms.every((t) => broad.has(t.toLowerCase()))) return false;
    return !anchorOf(id)((post.text || '').toLowerCase(), new Set((post.tags || []).map((t) => t.toLowerCase())));
  };

  const gated = [...nodes.values()].filter((n) => n.gate).map((n) => n.id);
  const under = (id, top) => id === top || ancestors(id).includes(top);

  /**
   * Which nodes does this post belong to? Returns the deepest matching nodes
   * (a post about Iran strikes goes to "iran-war", not to "middle-east" too).
   *
   * With `root`, only nodes at or under `root` are returned, and a gated node
   * between them (or above `root`) must also pass its gate. A gate does not
   * apply when reading from another branch: Hormuz under Oil is not gated by
   * Geopolitics.
   *
   * `source` is who posted it (a voice or outlet, with `topics`): a segment's
   * own sources (see `ownSources`) pass its gate, and their posts only land
   * in that segment.
   */
  const classify = (post, root, source) => {
    const hits = new Map();
    for (const [id, m] of matchers) {
      const r = m(post);
      if (r.matched && !unanchored(id, r.terms, post)) hits.set(id, r.terms);
    }
    // Stories before broad topics: "Senate confirms the Fed chair nominee"
    // is about the nomination, not Congress in general. Otherwise file order.
    let out = [...hits.keys()]
      .filter((id) => !descendants(id).some((d) => hits.has(d)))
      .sort((a, b) => Number(children.get(a).length > 0) - Number(children.get(b).length > 0))
      .map((id) => ({ id, terms: hits.get(id) }));
    const own = source ? ownerOf(source) : null;
    if (own) out = out.filter((m) => under(m.id, own));
    if (root === undefined) return out;
    out = out.filter((m) => under(m.id, root));
    const gates = gated.filter((g) => under(root, g) || under(g, root));
    if (!gates.length || !out.length) return out;
    const raw = post.text || '';
    const text = raw.toLowerCase();
    const tags = new Set((post.tags || []).map((t) => t.toLowerCase()));
    const local = (g) => {
      const { abroad, home } = get(g);
      return !abroad || !abroad.some((test) => test(text, tags)) || home.some((test) => test(text, tags, raw));
    };
    const gateText = (g) => {
      const re = get(g).gateIgnore;
      return re ? text.replace(re, '$1 ') : text;
    };
    const pass = new Map(gates.map((g) => {
      const t = gateText(g);
      return [g, (ownedBy(source, g) || get(g).gate.some((test) => test(t, tags))) && local(g)];
    }));
    return out.filter((m) => gates.every((g) => !under(m.id, g) || pass.get(g)));
  };

  /**
   * Is this source (a voice or outlet, with its `topics`) one of a segment's
   * own sources? Only for segments marked `ownSources`, and only when every
   * topic the source covers sits in that segment: the Globe's Canadian
   * politics feed, not Reuters.
   */
  const ownedBy = (source, g) => {
    if (!get(g).ownSources) return false;
    const ts = source?.topics || [];
    return ts.length > 0 && ts.every((t) => nodes.has(t) && under(t, g));
  };
  /** The `ownSources` segment a source belongs to, or null. */
  const ownerOf = (source) => [...nodes.values()].find((n) => n.ownSources && ownedBy(source, n.id))?.id || null;

  /** All include terms of a node and its descendants, for search backfill. */
  const searchTopics = (id) =>
    [id, ...descendants(id)].map((x) => get(x).topic).filter(Boolean);

  /** Breadth settings: higher nodes look further back and show fewer items per child. */
  const breadth = (id) => {
    const h = height(id);
    if (h === 0) return { halfLifeHours: 6, perChild: Infinity, total: 15 };
    if (h === 1) return { halfLifeHours: 24, perChild: 3, total: 10 };
    return { halfLifeHours: 48, perChild: 2, total: 8 };
  };

  /** Lens tags (military, diplomacy…) from the node and its ancestors' lens terms. */
  const lensesFor = (id, post) => {
    const text = (post.text || '').toLowerCase();
    const tags = new Set((post.tags || []).map((t) => t.toLowerCase()));
    const out = new Set();
    for (const nid of [id, ...ancestors(id)]) {
      for (const [lens, terms] of Object.entries(get(nid).lenses)) {
        if (terms.some((t) => compileTerm(t)(text, tags))) out.add(lens);
      }
    }
    return [...out];
  };

  return { nodes, get, children: (id) => children.get(id), descendants, ancestors, height, path, classify, ownerOf, searchTopics, breadth, lensesFor };
}
