#!/usr/bin/env node
// Rewrite the region and segment pages (/middle-east/, /us-politics/, …) and
// the sitemap with the last 24 hours, from the server's snapshot.json. Run by
// the public site's Pages workflow every 15 minutes (deploy/pages.yml) from
// the site folder, after the news collector:
//
//   node tools/make-pages.js [--dir .] [--snapshot <url>] [--archive <stories-archive.json.gz>] [--older <url>]
//
// Story pages (/story/<key>/) come from the server's stories.json, which keeps
// 7 days. With --archive, storylines two or more sources reported are also kept
// in that file for ARCHIVE_DAYS, so their pages (and search results) stay up
// after the server lets them go; the workflow stores the file on the public
// repo's "story-archive" branch between runs (12 Dec 2026 SEO review). The
// server's stories-older.json (90 days of such storylines, written hourly)
// is added to the archive too, so pages of stories that ended before the
// archive began, or while this job wasn't running, come back (15 Dec 2026).
//
// If the snapshot is missing or stale, it leaves the pages as built (the
// backgrounder and topics, no live summary) and exits cleanly: it never calls
// Bluesky directly. Pages and plan: tools/region-pages.js, docs/design/seo.md.

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeHierarchy } from '../src/hierarchy.js?v=930f6e361c';
import { makeLive } from '../src/live.js?v=930f6e361c';
import { newsPosts } from '../src/news.js?v=930f6e361c';
import { SnapshotClient } from '../src/snapshot.js?v=930f6e361c';
import { makeVoice } from '../src/voices.js?v=930f6e361c';
import { PAGES, renderPage, renderStoryPage, sitemap, storyIndexable } from './region-pages.js';
import { storyKey, storyOfItem } from '../src/story-links.js?v=930f6e361c';

const SNAPSHOT_URL = 'https://api.inthelooplive.com/snapshot.json';

// Stands in for Bluesky behind the snapshot: this job reads the snapshot only.
const noDirect = {
  profileCache: new Map(),
  authorFeed: async () => { throw new Error('snapshot only'); },
  query: async () => { throw new Error('snapshot only'); },
  searchPosts: async () => { throw new Error('snapshot only'); },
  profiles: async () => [],
};

/**
 * Render every region and segment page with live data. Returns
 * { [path]: html }, or null when the data client has nothing usable.
 */
export async function livePages({ client, loadNews, hierarchy: h, voices, backgrounders, happening = null, now = new Date(), analytics = '', stories = null }) {
  const out = {};
  const bySegment = new Map();
  for (const page of PAGES) {
    if (!bySegment.has(page.segment)) {
      const live = makeLive({ client, hierarchy: h, voices, node: page.segment, loadNews });
      await live.load(now);
      bySegment.set(page.segment, live);
    }
    const live = bySegment.get(page.segment);
    const v = live.view({ now, region: page.node === page.segment ? 'world' : page.node });
    // Most covered stories link to their own pages when the server keeps them (project review D4).
    const summary = v.summary && stories ? { ...v.summary, top: v.summary.top.map((t) => { const st = storyOfItem(stories, t.uri); return st ? { ...t, page: `/story/${storyKey(st.id)}/` } : t; }) } : v.summary;
    out[`${page.slug}/index.html`] = renderPage({
      page,
      h,
      bg: backgrounders?.regions?.[page.node] || null,
      reviewed: backgrounders?.reviewed,
      happening: happening?.summaries?.[page.slug] || null,
      summary,
      now,
      analytics,
    });
  }
  return out;
}

/** A JSON document from a URL, or null. */
async function getJson(url, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Story pages from the server's stories.json: { 'story/<key>/index.html': html }. */
export async function storyPages({ url, doc = null, hierarchy, now = new Date(), analytics = '', dir = null, fetchImpl = fetch }) {
  if (!doc && url) doc = await getJson(url, fetchImpl);
  if (doc?.version !== 1 || !Array.isArray(doc.storylines)) return {};
  const out = {};
  for (const st of doc.storylines) {
    const key = storyKey(st.id);
    // the region's own preview image when the build made one (build/make-og-regions.cjs)
    const image = dir && existsSync(join(dir, `og/${st.region}.png`)) ? `og/${st.region}.png` : 'og-image.png';
    out[`story/${key}/index.html`] = renderStoryPage({ st, key, h: hierarchy, now, analytics, image });
  }
  return out;
}

// How long a story page stays up after the story was last reported.
export const ARCHIVE_DAYS = 90;

/**
 * The archive after this run: every storyline worth a search result (two or
 * more sources) from the last archive and from stories.json, the server's copy
 * winning, minus those not reported for ARCHIVE_DAYS. Items (post ids for the
 * map's story links) are dropped: the pages don't need them.
 */
export function mergeArchive(previous = [], current = [], now = new Date()) {
  const byId = new Map();
  for (const st of [...previous, ...current]) if (st?.id) byId.set(st.id, st);
  const cutoff = now.getTime() - ARCHIVE_DAYS * 86_400_000;
  return [...byId.values()]
    .filter((st) => storyIndexable(st) && Date.parse(st.lastSeen || st.firstSeen) >= cutoff)
    .map(({ items, ...rest }) => rest);
}

/** The archive file's storylines, [] if there is none yet, null if it can't be read. */
export function readArchive(file) {
  if (!existsSync(file)) return [];
  try {
    const doc = JSON.parse(gunzipSync(readFileSync(file)));
    return doc?.version === 1 && Array.isArray(doc.storylines) ? doc.storylines : null;
  } catch {
    return null;
  }
}

export const writeArchive = (file, storylines, now = new Date()) =>
  writeFileSync(file, gzipSync(JSON.stringify({ version: 1, savedAt: now.toISOString(), storylines })));

/** Story pages from the server's copy plus the archive; the sitemap lists those worth a search result. */
export async function writeStories({ dir, storiesDoc, olderDoc = null, archiveFile, hierarchy, now, analytics }) {
  const current = storiesDoc?.version === 1 && Array.isArray(storiesDoc.storylines) ? storiesDoc.storylines : [];
  const older = olderDoc?.version === 1 && Array.isArray(olderDoc.storylines) ? olderDoc.storylines : [];
  let all = current;
  if (archiveFile) {
    const previous = readArchive(archiveFile);
    if (previous === null) {
      console.log('Story archive unreadable: left as it was, only the server\'s stories written.');
    } else {
      const kept = mergeArchive([...previous, ...older], current, now);
      writeArchive(archiveFile, kept, now);
      const live = new Set(current.map((s) => s.id));
      all = [...current, ...kept.filter((s) => !live.has(s.id))];
      console.log(`Story archive: ${kept.length} kept (${previous.length} before).`);
    }
  }
  const pages = await storyPages({ doc: { version: 1, storylines: all }, hierarchy, now, analytics, dir });
  for (const [path, html] of Object.entries(pages)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), html);
  }
  // A story the archive has but the server no longer does was folded into
  // another story (the server deletes the spare copy): its page stays up, but
  // the sitemap leaves it out, so Google isn't sent to the same news twice
  // (1 Jan 2027 SEO check: 2,911 of 8,499). Without the server's 90-day list
  // there is no telling, so everything kept is listed.
  const known = older.length ? new Set([...older, ...current].map((s) => s.id)) : null;
  const listed = all.filter((st) => storyIndexable(st) && (!known || known.has(st.id))).map((st) => ({ loc: `https://inthelooplive.com/story/${storyKey(st.id)}/`, lastmod: st.lastSeen || st.firstSeen }));
  writeFileSync(join(dir, 'sitemap.xml'), sitemap(now, listed));
  return { pages: Object.keys(pages).length, listed: listed.length };
}

async function main() {
  const argv = process.argv.slice(2);
  const opt = { dir: '.', snapshot: SNAPSHOT_URL };
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i];
  const dir = resolve(opt.dir);
  const json = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const hierarchy = makeHierarchy(json('topics.hierarchy.example.json'));
  const vs = json('voices.example.json');
  const voices = (Array.isArray(vs) ? vs : vs.voices).map(makeVoice);
  const backgrounders = json('backgrounders.json');
  const happening = json('region-summaries.json');
  // The pages load analytics.js like the others; the build stamped its version into index.html.
  // And the sign-up card's script (signup.js), stamped the same way.
  const home = readFileSync(join(dir, 'index.html'), 'utf8');
  const analytics = [/<script src="analytics\.js\?v=[0-9a-f]+"><\/script>/, /<script src="signup\.js\?v=[0-9a-f]+" defer><\/script>/]
    .map((re) => (home.match(re)?.[0] || '').replace('src="', 'src="/')).filter(Boolean).join('\n') + '\n';
  const client = new SnapshotClient({ url: opt.snapshot, fallback: noDirect, timeoutMs: 20_000 });
  const now = new Date();
  const storiesDoc = await getJson(opt.stories || opt.snapshot.replace(/snapshot\.json$/, 'stories.json'));
  const olderDoc = opt.archive ? await getJson(opt.older || opt.snapshot.replace(/snapshot\.json$/, 'stories-older.json')) : null;
  // Story pages and the sitemap first: they don't need a fresh snapshot, and
  // the archive keeps them up even when the server is down.
  const st = await writeStories({ dir, storiesDoc, olderDoc, archiveFile: opt.archive ? resolve(opt.archive) : null, hierarchy, now, analytics });
  console.log(`Wrote ${st.pages} story pages; ${st.listed} in the sitemap.`);
  if (!(await client.usable(new Date(now - 24 * 3_600_000)))) {
    console.log('Snapshot missing or stale: region pages left as built.');
    return;
  }
  const loadNews = async () => {
    const n = await client.news();
    return n ? newsPosts(n) : null;
  };
  const pages = await livePages({ client, loadNews, hierarchy, voices, backgrounders, happening, now, analytics, stories: storiesDoc });
  for (const [path, html] of Object.entries(pages)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), html);
  }
  console.log(`Wrote ${Object.keys(pages).length} region pages.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    // Never fail the deploy over these pages: the built ones stay.
    console.error(`make-pages: ${err.message}`);
  });
}
