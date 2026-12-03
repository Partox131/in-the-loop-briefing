// The day's audience numbers as one CSV row (project review D3, 3 Dec 2026):
// email sign-ups and alert subscribers (our server's snapshot.json status
// block, scripts/audience.js) and Bluesky followers (public profile, no login).
// Run once a day by the public repo's Resource stats workflow, which keeps the
// history in numbers.csv on its "stats" branch; Claude's weekly routine copies
// a row a week into docs/workstreams/numbers.md. GA4 visitors and the other
// networks' followers need logins, so they are added by hand there.
//
//   node scripts/numbers.js --previous numbers.csv --out numbers.csv
//        [--snapshot <url>] [--handle inthelooplive.com]

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const COLUMNS = ['date', 'email_confirmed', 'email_pending', 'email_new_7d', 'alert_subscribers', 'alert_new_7d', 'alert_stories_7d', 'alert_pushes_7d', 'bluesky_followers', 'bluesky_posts'];

/** One row (an object keyed by COLUMNS) from the snapshot's status block and a Bluesky profile. */
export function rowOf({ date, status, profile }) {
  const a = status?.audience || {};
  const v = (x) => (Number.isFinite(x) ? x : '');
  return {
    date,
    email_confirmed: v(a.email?.confirmed), email_pending: v(a.email?.pending), email_new_7d: v(a.email?.newIn7d),
    alert_subscribers: v(a.alerts?.subscribers), alert_new_7d: v(a.alerts?.newIn7d), alert_stories_7d: v(a.alerts?.storiesIn7d), alert_pushes_7d: v(a.alerts?.pushesIn7d),
    bluesky_followers: v(profile?.followersCount), bluesky_posts: v(profile?.postsCount),
  };
}

/** The CSV with `row` added (a row for the same date is replaced), oldest first. */
export function addRow(csv, row) {
  const lines = String(csv || '').trim().split('\n').filter(Boolean);
  const body = (lines[0]?.startsWith('date,') ? lines.slice(1) : lines).filter((l) => !l.startsWith(`${row.date},`));
  body.push(COLUMNS.map((c) => row[c]).join(','));
  body.sort();
  return `${COLUMNS.join(',')}\n${body.join('\n')}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = { snapshot: 'https://api.inthelooplive.com/snapshot.json', handle: 'inthelooplive.com' };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[++i];
  const get = async (url) => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };
  const [snap, profile] = await Promise.all([
    get(o.snapshot),
    get(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(o.handle)}`),
  ]);
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());
  const row = rowOf({ date, status: snap?.status, profile });
  const previous = o.previous && existsSync(o.previous) ? readFileSync(o.previous, 'utf8') : '';
  writeFileSync(o.out, addRow(previous, row));
  console.log(JSON.stringify(row));
}
