// snapshot.json: everything the pages need, fetched once on our server for
// every visitor (server/worker.js), instead of each browser calling
// Bluesky once per voice (about 70 requests) and loading news.json.
//
// The snapshot holds the raw inputs, not finished views: the voices' posts
// from the last 48 hours (with engagement counts), the voices' resolved
// profiles, and the news collector's output. The pages still run the same
// pipeline (brief.js, live.js) in the browser, so every node and time window
// works from one file.
//
// SnapshotClient stands in for BskyClient: author feeds and profile lookups
// are answered from the snapshot when it is fresh and covers the window,
// otherwise they go to Bluesky directly as before. So if the server is down
// or late, the page quietly falls back to browser-only mode.
//
// Browser-safe: no Node imports. No AI.

export const SNAPSHOT_VERSION = 1;
/** Older than this, the snapshot is ignored and the page reads Bluesky directly. */
export const MAX_AGE_MS = 20 * 60_000;

/**
 * Build the snapshot document (server side).
 * @param {object} o
 * @param {Iterable<object>} o.posts     normalised posts (normalize.js), any order
 * @param {Array<{handle:string,did:string,verified?:boolean}>} o.profiles  resolved voices
 * @param {object|null} o.news           the news collector's document (collect-news.js)
 * @param {Date} o.now
 * @param {number} [o.hours]             how far back the posts go
 * @param {number} [o.perVoice]          newest posts kept per account
 * @param {object} [o.status]            worker health, shown for debugging
 */
/**
 * Newest posts kept per voice: 48 hours of the busiest voice (Reuters posts
 * ~250 a day on Bluesky), with room to spare. The pages ask for the same.
 */
export const KEEP_PER_VOICE = 600;

export function buildSnapshot({ posts, profiles, news, now, hours = 48, perVoice = KEEP_PER_VOICE, status = {} }) {
  const cutoff = now.getTime() - hours * 3_600_000;
  const byDid = new Map();
  for (const p of posts) {
    const at = Date.parse(p.createdAt);
    if (!(at >= cutoff)) continue;
    if (!byDid.has(p.did)) byDid.set(p.did, []);
    byDid.get(p.did).push(p);
  }
  const kept = [];
  for (const list of byDid.values()) {
    list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    kept.push(...list.slice(0, perVoice));
  }
  kept.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return {
    version: SNAPSHOT_VERSION,
    generatedAt: now.toISOString(),
    about: 'In the Loop snapshot: posts from tracked Bluesky voices plus news articles (RSS, Telegram), fetched once by the In the Loop server. No AI. Telegram content must not be used with AI (Telegram terms).',
    hours,
    status,
    profiles: profiles.map(({ handle, did, verified }) => ({ handle, did, ...(verified ? { verified: true } : {}) })),
    posts: kept,
    news: news || null,
  };
}

/**
 * How far back home.json goes: the live map looks back 24 hours, plus an
 * hour so a page left open a while (or a late write) still has the whole day.
 */
export const HOME_HOURS = 25;

/**
 * home.json (project review, 2 Dec 2026, A1 step 1 and A2): the live map's
 * own copy of the snapshot, with only what it can show. The full snapshot
 * carries 48 hours of every voice's posts for the Briefing's longer windows
 * and the server's own jobs; the map looks back 24 hours and drops posts that
 * match no topic, so most of the file was downloaded and thrown away.
 *
 * `keep(post)` decides which posts stay (the worker passes the pages' own
 * topic rule, hierarchy.classify, so the map ends up with the same posts it
 * would have kept itself). News articles are already on topic (the collector
 * keeps only those); they are cut to the same time.
 */
export function buildHome(snap, { keep = () => true, keepArticle = () => true, hours = HOME_HOURS } = {}) {
  const cutoff = Date.parse(snap.generatedAt) - hours * 3_600_000;
  const recent = (t) => Date.parse(t) >= cutoff;
  const posts = snap.posts.filter((p) => recent(p.createdAt) && keep(p));
  const news = snap.news ? { ...snap.news, articles: (snap.news.articles || []).filter((a) => a.published && recent(a.published) && keepArticle(a)) } : null;
  return {
    ...snap,
    about: `${snap.about} This is the live map's copy: the last ${hours} hours, on-topic posts only; snapshot.json has everything.`,
    hours,
    home: true,
    posts,
    news,
  };
}

/** Is this snapshot fresh, and does it reach back to `since`? */
export function snapshotCovers(snap, { now = new Date(), since } = {}) {
  if (!snap || snap.version !== SNAPSHOT_VERSION || !Array.isArray(snap.posts)) return false;
  const at = Date.parse(snap.generatedAt);
  if (!(now.getTime() - at <= MAX_AGE_MS)) return false;
  if (since && since.getTime() < at - snap.hours * 3_600_000) return false;
  return true;
}

/**
 * A BskyClient look-alike backed by snapshot.json, falling back to `fallback`
 * (a real BskyClient) when the snapshot is missing, stale or too short.
 *
 * `url` may be a list: each is tried in turn until one answers (the live map
 * asks for home.json, then snapshot.json, then goes to Bluesky).
 *
 * Time limits (since 2 Dec 2026): `timeoutMs` is how long the server may take
 * to start answering; once it has, the download may take up to `bodyTimeoutMs`.
 * A single 6-second limit on the whole download cut off phones on slow
 * connections once the file passed 1 MB, and they fell back to about 77
 * requests to Bluesky instead.
 */
export class SnapshotClient {
  constructor({ url, fallback, fetchImpl = globalThis.fetch, cacheMs = 60_000, timeoutMs = 6_000, bodyTimeoutMs = 45_000, now = () => new Date() }) {
    this.url = url;
    this.urls = [url].flat().filter(Boolean);
    this.bodyTimeoutMs = bodyTimeoutMs;
    this.fallback = fallback;
    this.fetch = fetchImpl === globalThis.fetch ? fetchImpl.bind(globalThis) : fetchImpl;
    this.cacheMs = cacheMs;
    this.timeoutMs = timeoutMs;
    this.now = now;
    this.cached = null; // { at, snap, index }
    this.pending = null;
    /** 'server' when the last answer came from the snapshot, 'direct' when from Bluesky. */
    this.mode = null;
  }

  get profileCache() {
    return this.fallback.profileCache;
  }

  /** The snapshot, fetched at most once per `cacheMs`; null if unavailable. */
  async snapshot() {
    const t = this.now().getTime();
    if (this.cached && t - this.cached.at < this.cacheMs) return this.cached.snap;
    if (!this.pending) {
      this.pending = (async () => {
        let snap = null;
        for (const url of this.urls) {
          snap = await this.download(url);
          if (snap) break;
        }
        // A failed fetch keeps the last good snapshot; snapshotCovers drops it once it's too old.
        if (!snap && this.cached?.snap) snap = this.cached.snap;
        const index = new Map();
        for (const p of snap?.posts || []) {
          if (!index.has(p.did)) index.set(p.did, []);
          index.get(p.did).push(p);
        }
        // The accounts the server follows: a voice added since its last deploy isn't one.
        const known = new Set((snap?.profiles || []).map((p) => p.did));
        this.cached = { at: this.now().getTime(), snap, index, known };
        this.pending = null;
        return snap;
      })();
    }
    return this.pending;
  }

  /** One file: null if the server doesn't start answering in time, says no, or the download stalls. */
  async download(url) {
    const ctrl = new AbortController();
    let timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await this.fetch(url, { cache: 'no-cache', signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) return null;
      timer = setTimeout(() => ctrl.abort(), this.bodyTimeoutMs);
      const doc = await res.json();
      return doc && typeof doc === 'object' ? doc : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** The snapshot if it is fresh and reaches back to `since`, else null. */
  async usable(since) {
    const snap = await this.snapshot();
    return snapshotCovers(snap, { now: this.now(), since }) ? snap : null;
  }

  async authorFeed(actor, { since, max = 50 } = {}) {
    if (await this.usable(since)) {
      // A voice the server doesn't follow yet (added after its last deploy):
      // read that one account straight from Bluesky.
      if (this.cached.known.size && !this.cached.known.has(actor) && !this.cached.index.has(actor)) return this.fallback.authorFeed(actor, { since, max });
      this.mode = 'server';
      const list = this.cached.index.get(actor) || [];
      return list.filter((p) => !since || new Date(p.createdAt) >= since).slice(0, max);
    }
    this.mode = 'direct';
    return this.fallback.authorFeed(actor, { since, max });
  }

  async query(nsid, params, opts) {
    // Voice lookups (resolveVoices) come from the snapshot when it knows every handle asked for.
    if (nsid === 'app.bsky.actor.getProfiles') {
      const snap = await this.usable();
      if (snap) {
        const byHandle = new Map(snap.profiles.map((p) => [p.handle, p]));
        const actors = [params.actors].flat();
        if (actors.every((a) => byHandle.has(String(a).toLowerCase()))) {
          return {
            profiles: actors.map((a) => {
              const p = byHandle.get(String(a).toLowerCase());
              return { did: p.did, handle: p.handle, ...(p.verified ? { verification: { verifiedStatus: 'valid' } } : {}) };
            }),
          };
        }
      }
    }
    return this.fallback.query(nsid, params, opts);
  }

  searchPosts(o) {
    return this.fallback.searchPosts(o);
  }

  profiles(dids) {
    return this.fallback.profiles(dids);
  }

  /** The news collector's document from a usable snapshot, or null. */
  async news() {
    const snap = await this.usable();
    return snap?.news || null;
  }
}
