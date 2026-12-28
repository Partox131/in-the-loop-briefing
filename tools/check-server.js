#!/usr/bin/env node
// Uptime check for our server (api.inthelooplive.com). Run by the public
// site's Pages workflow every 15 minutes (deploy/pages.yml, job "health"):
//
//   node tools/check-server.js [--base <url>] [--issue]
//
// It reads snapshot.json, stories.json and events.json and checks each one's
// generatedAt against how often the server writes it. Since 2 Dec 2026
// (project review B7) it also asks Studio, alerts and sign-ups whether they
// answer, and reads the worker's status block: disk space (under 20% free is a
// problem) and the last backup (over 36 hours old is a problem). When something is down
// or stale it fails the job, and with --issue (and GITHUB_TOKEN, GH_REPO set)
// opens one GitHub issue "Server data is stale" in the public repo, which
// emails the editor; it comments on it while the problem lasts only when the
// problem changes, and closes it once everything is fresh again.

import { pathToFileURL } from 'node:url';

const BASE = 'https://api.inthelooplive.com';
const MIN = 60_000;

// How old each file may get. The worker writes snapshot.json every few
// minutes (and within 30 s of a live post), views.json after each poll, stories.json after each 10-minute
// news run, events.json every 30 minutes (server/worker.js).
export const FILES = [
  { name: 'snapshot.json', maxAgeMin: 20, what: 'posts and articles the site shows' },
  { name: 'views.json', maxAgeMin: 20, what: 'the live map, built on the server' },
  { name: 'reports.json', maxAgeMin: 20, what: 'who reported each story, with links' },
  { name: 'stories.json', maxAgeMin: 45, what: 'storylines over days' },
  { name: 'events.json', maxAgeMin: 90, what: 'travel advice, fires, quakes' },
];

// The other services, through the same address (deploy/server/Caddyfile).
export const SERVICES = [
  { name: 'Studio', path: '/studio/health', ok: (b) => b?.ok === true },
  { name: 'Alerts', path: '/push/key', ok: (b) => typeof b?.key === 'string' && b.key.length > 0 },
  { name: 'Sign-ups', path: '/signup-health', ok: (b) => b?.ok === true },
];
const MIN_DISK_FREE = 0.2;
const MAX_BACKUP_AGE_H = 36;

/**
 * Judge the services' answers ([{ name, ok, status, body, error }]) and the
 * snapshot's status block. Returns { problems, lines } like judge().
 */
export function judgeServer({ services = [], status = null }, now = new Date()) {
  const problems = [];
  const lines = [];
  for (const s of SERVICES) {
    const r = services.find((x) => x.name === s.name);
    const good = r?.ok && s.ok(r.body);
    const line = `${s.name} (${s.path}): ${good ? 'answers' : r?.ok ? 'answers, but not as expected' : `unreachable (${r?.error || `HTTP ${r?.status}`})`}`;
    lines.push(line);
    if (!good) problems.push(line);
  }
  if (status) {
    const d = status.disk;
    if (d?.totalBytes) {
      const share = d.freeBytes / d.totalBytes;
      const line = `Disk: ${Math.round(share * 100)}% free (${(d.freeBytes / 1e9).toFixed(1)} GB)`;
      lines.push(line);
      if (share < MIN_DISK_FREE) problems.push(`${line}, under ${MIN_DISK_FREE * 100}%`);
    }
    if (status.store) {
      const at = Date.parse(status.lastBackupAt);
      const age = Number.isFinite(at) ? (now - at) / 3_600_000 : Infinity;
      const line = `Last backup: ${Number.isFinite(age) ? `${Math.round(age)} h ago` : 'none recorded'}`;
      lines.push(line);
      if (age > MAX_BACKUP_AGE_H && 'lastBackupAt' in status) problems.push(`${line}, over ${MAX_BACKUP_AGE_H} h`);
    }
    if (status.storeErrors) lines.push(`Failed store writes since the worker started: ${status.storeErrors}`);
  }
  return { problems, lines };
}

export const ISSUE_TITLE = 'Server data is stale';

/**
 * Judge fetched files. results: [{ name, ok, status, generatedAt, error }].
 * Returns { healthy, problems: [string], lines: [string] }.
 */
export function judge(results, now = new Date(), files = FILES) {
  const problems = [];
  const lines = [];
  for (const f of files) {
    const r = results.find((x) => x.name === f.name) || { name: f.name, ok: false, error: 'not checked' };
    let line;
    if (!r.ok) {
      line = `${f.name}: unreachable (${r.error || `HTTP ${r.status}`})`;
      problems.push(line);
    } else {
      const at = Date.parse(r.generatedAt);
      if (!Number.isFinite(at)) {
        line = `${f.name}: no generatedAt`;
        problems.push(line);
      } else {
        const age = Math.round((now - at) / MIN);
        line = `${f.name}: ${age} min old (limit ${f.maxAgeMin})`;
        if (age > f.maxAgeMin) problems.push(`${f.name} is ${age} min old, over its ${f.maxAgeMin} min limit (${f.what})`);
      }
    }
    lines.push(line);
  }
  return { healthy: problems.length === 0, problems, lines };
}

async function fetchFile(base, name, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(`${base}/${name}`, { signal: AbortSignal.timeout(30_000), headers: { 'cache-control': 'no-cache' } });
    if (!res.ok) return { name, ok: false, status: res.status };
    const doc = await res.json();
    return { name, ok: true, generatedAt: doc?.generatedAt, ...(name === 'snapshot.json' ? { status: doc?.status || null } : {}) };
  } catch (err) {
    return { name, ok: false, error: err.message };
  }
}

async function askService(base, s, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(`${base}${s.path}`, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return { name: s.name, ok: false, status: res.status };
    return { name: s.name, ok: true, body: await res.json().catch(() => null) };
  } catch (err) {
    return { name: s.name, ok: false, error: err.message };
  }
}

/** Open, update or close the one "Server data is stale" issue. */
export async function syncIssue({ verdict, repo, token, now = new Date(), fetchImpl = fetch }) {
  const api = (path, init = {}) =>
    fetchImpl(`https://api.github.com/repos/${repo}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', ...(init.headers || {}) },
    }).then(async (r) => {
      if (!r.ok) throw new Error(`GitHub ${r.status} on ${path}`);
      return r.status === 204 ? null : r.json();
    });
  const open = (await api('/issues?state=open&labels=server-health&per_page=10')).find((i) => i.title === ISSUE_TITLE);
  const when = now.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  if (verdict.healthy) {
    if (!open) return 'healthy';
    await api(`/issues/${open.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `Recovered at ${when}:\n\n${verdict.lines.map((l) => `- ${l}`).join('\n')}` }) });
    await api(`/issues/${open.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });
    return `closed #${open.number}`;
  }
  const body = [
    `The uptime check found a problem at ${when}:`,
    '',
    ...verdict.problems.map((p) => `- ${p}`),
    '',
    'All files:',
    ...verdict.lines.map((l) => `- ${l}`),
    '',
    'The site falls back to reading Bluesky directly while the snapshot is stale. To look into it, see "Running the server" in docs/workstreams/server.md of the private repo (`systemctl status itl-worker`, `journalctl -u itl-worker -n 100`). This issue closes itself once the data is fresh again.',
  ].join('\n');
  // Which files are failing: a long outage comments only when this changes, not 4 times an hour.
  const key = verdict.problems.map((p) => p.split(' ')[0]).sort().join(',');
  if (!open) {
    const made = await api('/issues', { method: 'POST', body: JSON.stringify({ title: ISSUE_TITLE, body: `${body}\n\n<!-- files: ${key} -->`, labels: ['server-health'] }) });
    return `opened #${made.number}`;
  }
  const comments = await api(`/issues/${open.number}/comments?per_page=100`);
  const lastKey = (comments.at(-1)?.body || open.body || '').match(/<!-- files: (.*?) -->/)?.[1];
  if (lastKey === key) return `still open #${open.number}`;
  await api(`/issues/${open.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `${body}\n\n<!-- files: ${key} -->` }) });
  return `updated #${open.number}`;
}

async function main(argv) {
  const base = (argv.includes('--base') ? argv[argv.indexOf('--base') + 1] : BASE).replace(/\/$/, '');
  const results = await Promise.all(FILES.map((f) => fetchFile(base, f.name)));
  const services = await Promise.all(SERVICES.map((s) => askService(base, s)));
  const verdict = judge(results);
  const server = judgeServer({ services, status: results.find((r) => r.name === 'snapshot.json')?.status });
  verdict.problems.push(...server.problems);
  verdict.lines.push(...server.lines);
  verdict.healthy = verdict.problems.length === 0;
  for (const l of verdict.lines) console.log(l);
  if (argv.includes('--issue') && process.env.GITHUB_TOKEN && process.env.GH_REPO) {
    try {
      console.log(await syncIssue({ verdict, repo: process.env.GH_REPO, token: process.env.GITHUB_TOKEN }));
    } catch (err) {
      console.log(`issue update failed: ${err.message}`);
    }
  }
  if (!verdict.healthy) {
    console.log(`::error::${verdict.problems.join('; ')}`);
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
