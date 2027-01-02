#!/usr/bin/env node
// Collect news articles from outlets' RSS/Atom feeds and public
// Telegram channels (t.me/s/<channel> web previews) into one
// news.json for the static site. Run every 15 minutes by the public site's
// GitHub Actions workflow (deploy/pages.yml), free and with no AI.
//
//   node tools/collect-news.js [--sources news.sources.json]
//     [--hierarchy topics.hierarchy.example.json] [--node politics]
//     [--previous <url or file of the last news.json>] [--out news.json]
//     [--hours 48] [--no-feeds] [--no-telegram]
//
// Feeds only carry their latest 20-50 items, so each run merges with the
// previous news.json and keeps the last `--hours`. Only articles from listed
// outlets that match the topic hierarchy (under --node) are kept.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeHierarchy } from '../src/hierarchy.js?v=31078e1e77';
import { makeOutlets, mergeArticles, parseFeed, parseTelegram, telegramOutlets } from '../src/news.js?v=31078e1e77';
import { BIG } from '../src/world-news.js?v=31078e1e77';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'InTheLoopNewsCollector/0.1 (+https://inthelooplive.com/)';
const TELEGRAM_GAP_MS = 1_000; // one channel page a second, politely

function args(argv) {
  const o = { sources: join(root, 'news.sources.json'), hierarchy: join(root, 'topics.hierarchy.example.json'), node: 'politics', out: 'news.json', hours: 48, feeds: true, telegram: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-gdelt') continue; // GDELT is gone; old callers may still pass it
    else if (a === '--no-feeds') o.feeds = false;
    else if (a === '--no-telegram') o.telegram = false;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i];
  }
  o.hours = Number(o.hours);
  return o;
}

async function get(url, { fetchImpl = fetch, timeoutMs = 20_000 } = {}) {
  const res = await fetchImpl(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** Run tasks with at most `n` at a time. */
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

// The newest articles kept, whatever `hours` says. Raised from 4,000 on 28 Dec
// 2026: it was full, so the oldest hours of the 48 fell off (41 hours held).
export const MAX_ARTICLES = 6000;

const PARKED_RETRY_MS = 7 * 24 * 3_600_000;

/**
 * Health of a news.json's sources, leaving parked feeds out of the count;
 * `back` lists parked feeds that answered on their weekly retry.
 */
export function sourceHealth(doc) {
  const live = (doc.sources || []).filter((s) => !s.parked);
  return { ok: live.filter((s) => s.ok).length, total: live.length, back: (doc.sources || []).filter((s) => s.parked && s.ok) };
}

export async function collectNews({ spec, hierarchy, node = 'politics', previous = null, now = new Date(), hours = 48, fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), feeds = true, telegram = true }) {
  const channels = spec.telegram?.channels || [];
  const tgOutlets = telegramOutlets(channels);
  const outlets = makeOutlets([...spec.outlets, ...tgOutlets]);
  const report = [];
  const found = [];

  // Parked outlets (feeds that stopped answering, project review B2) are
  // skipped, and tried again once a week to see if one has come back.
  const retry = !previous?.parkedCheckedAt || now - Date.parse(previous.parkedCheckedAt) >= PARKED_RETRY_MS;
  const parkedCheckedAt = retry ? now.toISOString() : previous.parkedCheckedAt;
  if (feeds) {
    const jobs = spec.outlets
      .filter((o) => !o.parked || retry)
      .flatMap((o) => (o.feeds || []).map((url) => ({ o, url })));
    await pool(jobs, 6, async ({ o, url }) => {
      const parked = o.parked ? { parked: true } : {};
      try {
        const skip = o.skip ? new RegExp(o.skip, 'i') : null;
        const items = parseFeed(await get(url, { fetchImpl }), { timeZone: o.timeZone }).filter((a) => !skip || !skip.test(a.title));
        found.push(...items.map((a) => ({ ...a, via: ['rss'] })));
        report.push({ kind: 'rss', outlet: o.domain, url, ok: items.length > 0, items: items.length, ...parked, ...(items.length ? {} : { error: 'no items' }) });
      } catch (err) {
        report.push({ kind: 'rss', outlet: o.domain, url, ok: false, items: 0, ...parked, error: String(err.message || err) });
      }
    });
  }

  if (telegram && channels.length) {
    for (const [i, c] of channels.entries()) {
      if (i) await sleep(TELEGRAM_GAP_MS);
      const url = `https://t.me/s/${c.channel}`;
      try {
        const { verified, posts } = parseTelegram(await get(url, { fetchImpl }));
        found.push(...posts.map((a) => ({ ...a, language: c.language, via: ['telegram'] })));
        // A channel that turns its preview off redirects to its info page: no posts.
        report.push({ kind: 'telegram', outlet: `t.me/${c.channel.toLowerCase()}`, url, ok: posts.length > 0, items: posts.length, verified, ...(posts.length ? {} : { error: 'no posts (preview off or channel gone?)' }) });
      } catch (err) {
        report.push({ kind: 'telegram', outlet: `t.me/${c.channel.toLowerCase()}`, url, ok: false, items: 0, error: String(err.message || err) });
      }
    }
  }

  // `skipUrl`: a section of an outlet we don't carry, told by the article's
  // address. Checked on stored copies too, so they go as soon as it is set.
  const wanted = (a) => {
    const o = outlets.forUrl(a.url);
    return Boolean(o) && !(o.skipUrl && new RegExp(o.skipUrl, 'i').test(a.url));
  };
  const cutoff = now.getTime() - hours * 3_600_000;
  const fresh = found
    .filter(wanted)
    // A feed item without a date: first seen now (kept stable by the merge with previous runs).
    .map((a) => ({ ...a, published: a.published || now.toISOString() }))
    .filter((a) => Date.parse(a.published) <= now.getTime() + 10 * 60_000)
    .filter((a) => {
      const o = outlets.forUrl(a.url);
      if (hierarchy.classify({ text: `${a.title}. ${a.summary || ''}`, tags: [], langs: ['en'] }, node, o).length > 0) return true;
      // The big outlets' other news too, for a day: what they all carry is
      // Breaking or Hot whatever its topic (src/world-news.js, 26 Dec 2026).
      return !o.telegram && BIG.has(o.affiliation || o.name) && Date.parse(a.published) >= now.getTime() - 25 * 3_600_000;
    });
  // Merging keeps the earliest time seen, so an outlet whose clock we correct
  // (`timeZone`) drops its stored copy when the feed still lists the article.
  const corrected = new Set(fresh.filter((a) => outlets.forUrl(a.url).timeZone).map((a) => a.url));
  const kept = mergeArticles((previous?.articles || []).filter((a) => !corrected.has(a.url)), fresh)
    .filter((a) => wanted(a) && Date.parse(a.published) >= cutoff)
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
    .slice(0, MAX_ARTICLES)
    .map(({ title, url, summary, published, via, views, links, language }) => ({ title, url, summary, published, via, ...(views != null ? { views } : {}), ...(links?.length ? { links } : {}), ...(language ? { language } : {}) }));

  return {
    generatedAt: now.toISOString(),
    about: 'News articles for In the Loop, collected from outlet RSS feeds and public Telegram channels every 15 minutes. Only listed outlets and channels, only items matching the topic hierarchy. Telegram posts are short excerpts linking to the post; Telegram content must not be used with AI (Telegram terms).',
    hours,
    parkedCheckedAt,
    outlets: [...spec.outlets.map(({ feeds: _f, ...o }) => o), ...tgOutlets],
    sources: report.sort((a, b) => (a.kind + (a.outlet || a.id)).localeCompare(b.kind + (b.outlet || b.id))),
    articles: kept,
  };
}

/** The sources read every 2 minutes by the server: first on strikes, never proof of one (`fast` in news.sources.json). */
export function fastSources(spec) {
  return { outlets: (spec.outlets || []).filter((o) => o.fast && !o.parked), telegram: { channels: (spec.telegram?.channels || []).filter((c) => c.fast) } };
}

async function readPrevious(where) {
  if (!where) return null;
  try {
    const text = /^https?:\/\//.test(where) ? await get(`${where}?t=${Date.now()}`) : readFileSync(where, 'utf8');
    return JSON.parse(text);
  } catch (err) {
    console.warn(`No previous news.json (${err.message}); starting fresh.`);
    return null;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = args(process.argv.slice(2));
  const spec = JSON.parse(readFileSync(o.sources, 'utf8'));
  const hierarchy = makeHierarchy(JSON.parse(readFileSync(o.hierarchy, 'utf8')));
  const previous = await readPrevious(o.previous);
  const doc = await collectNews({ spec, hierarchy, node: o.node, previous, hours: o.hours, feeds: o.feeds, telegram: o.telegram });
  writeFileSync(o.out, JSON.stringify(doc));
  const { ok, total, back } = sourceHealth(doc);
  console.log(`news.json: ${doc.articles.length} articles; ${ok} of ${total} sources answered.`);
  for (const s of doc.sources.filter((x) => !x.ok && !x.parked)) console.log(`  failed: ${s.kind} ${s.outlet || s.id} ${s.url || ''} ${s.error || ''}`);
  for (const s of back) console.log(`  parked feed answers again (unpark it in news.sources.json): ${s.outlet} ${s.url}`);
}
