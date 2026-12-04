#!/usr/bin/env node
// Rewrite the region and segment pages (/middle-east/, /us-politics/, …) and
// the sitemap with the last 24 hours, from the server's snapshot.json. Run by
// the public site's Pages workflow every 15 minutes (deploy/pages.yml) from
// the site folder, after the news collector:
//
//   node tools/make-pages.js [--dir .] [--snapshot <url>]
//
// If the snapshot is missing or stale, it leaves the pages as built (the
// backgrounder and topics, no live summary) and exits cleanly: it never calls
// Bluesky directly. Pages and plan: scripts/region-pages.js, docs/research/seo.md.

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeHierarchy } from '../src/hierarchy.js?v=afc2e5cf86';
import { makeLive } from '../src/live.js?v=afc2e5cf86';
import { newsPosts } from '../src/news.js?v=afc2e5cf86';
import { SnapshotClient } from '../src/snapshot.js?v=afc2e5cf86';
import { makeVoice } from '../src/voices.js?v=afc2e5cf86';
import { PAGES, renderPage, renderStoryPage, sitemap } from './region-pages.js';
import { storyKey, storyOfItem } from '../src/story-links.js?v=afc2e5cf86';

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
export async function livePages({ client, loadNews, hierarchy: h, voices, backgrounders, now = new Date(), analytics = '', stories = null }) {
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
    // the region's own preview image when the build made one (scripts/make-og-regions.cjs)
    const image = dir && existsSync(join(dir, `og/${st.region}.png`)) ? `og/${st.region}.png` : 'og-image.png';
    out[`story/${key}/index.html`] = renderStoryPage({ st, key, h: hierarchy, now, analytics, image });
  }
  return out;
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
  // The pages load analytics.js like the others; the build stamped its version into index.html.
  // And the sign-up card's script (signup.js), stamped the same way.
  const home = readFileSync(join(dir, 'index.html'), 'utf8');
  const analytics = [/<script src="analytics\.js\?v=[0-9a-f]+"><\/script>/, /<script src="signup\.js\?v=[0-9a-f]+" defer><\/script>/]
    .map((re) => (home.match(re)?.[0] || '').replace('src="', 'src="/')).filter(Boolean).join('\n') + '\n';
  const client = new SnapshotClient({ url: opt.snapshot, fallback: noDirect, timeoutMs: 20_000 });
  const now = new Date();
  if (!(await client.usable(new Date(now - 24 * 3_600_000)))) {
    console.log('Snapshot missing or stale: pages left as built.');
    return;
  }
  const loadNews = async () => {
    const n = await client.news();
    return n ? newsPosts(n) : null;
  };
  const storiesDoc = await getJson(opt.stories || opt.snapshot.replace(/snapshot\.json$/, 'stories.json'));
  const pages = await livePages({ client, loadNews, hierarchy, voices, backgrounders, now, analytics, stories: storiesDoc });
  for (const [path, html] of Object.entries(pages)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), html);
  }
  // A page per storyline the server keeps (project review D4).
  const stories = await storyPages({ doc: storiesDoc, hierarchy, now, analytics, dir });
  for (const [path, html] of Object.entries(stories)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), html);
  }
  writeFileSync(join(dir, 'sitemap.xml'), sitemap(now, Object.keys(stories).map((p) => `https://inthelooplive.com/${p.replace(/index\.html$/, '')}`)));
  console.log(`Wrote ${Object.keys(pages).length} pages, ${Object.keys(stories).length} story pages and the sitemap.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    // Never fail the deploy over these pages: the built ones stay.
    console.error(`make-pages: ${err.message}`);
  });
}
