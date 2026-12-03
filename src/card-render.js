// Drawing a story's share card on the server (Amir, 3 Dec 2026: Breaking and Hot
// story cards as Instagram Stories, "Automatic: browser on our server").
//
// The card is drawn by the live map (window.itlCards in public/live.html, the
// same code as the "Share card" button and Studio's picker), so the server runs
// a headless Chrome (Chrome for Testing's chrome-headless-shell, installed by
// deploy/server/install.sh in /opt/itl/chrome) once per alert: it opens the map
// with ?cards=1, asks itlCards for the story's JPEG over the DevTools protocol
// (Node's own WebSocket, no dependencies), and quits. A run takes about 10-20
// seconds; if anything fails, only the Instagram Story is skipped.
//
// Server only (child processes); the browser never loads this file.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const CHROME = process.env.ITL_CHROME || '/opt/itl/chrome/chrome-headless-shell';
export const CARD_PAGE = process.env.ITL_CARD_PAGE || 'https://inthelooplive.com/?noloop&cards=1';

/** The page script: wait for the map, draw the card, return it as base64. */
export function cardScript(id, theme = 'light', waitMs = 45_000) {
  return `(async () => {
  const id = ${JSON.stringify(String(id))}, theme = ${JSON.stringify(theme)}, until = Date.now() + ${Number(waitMs)};
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  let card = null, last = 'the map did not load';
  while (Date.now() < until) {
    if (window.itlCards) {
      try { card = await window.itlCards.jpeg(id, theme); if (card) break; last = 'that story is not on the map'; } catch (e) { last = String(e && e.message || e); }
    }
    await nap(1000);
  }
  if (!card) return { error: last };
  const bytes = new Uint8Array(await card.blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { b64: btoa(s), alt: card.alt };
})()`;
}

/**
 * Draw the card of story area `id` (an alert's topicId). Resolves to { bytes, alt }.
 * @param {object} [o] chrome (binary), page (URL), theme, timeoutMs
 */
export async function renderCard(id, { chrome = CHROME, page = CARD_PAGE, theme = 'light', timeoutMs = 75_000 } = {}) {
  if (!existsSync(chrome)) throw new Error('the card browser is not installed on the server');
  const profile = mkdtempSync(join(tmpdir(), 'itl-card-'));
  const proc = spawn(chrome, [
    '--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--disable-extensions', '--disable-background-networking',
    // One renderer, no GPU process, a capped JS heap: the droplet has 1 GB of RAM.
    '--disable-features=site-per-process,Translate,MediaRouter', '--renderer-process-limit=1', '--in-process-gpu',
    '--js-flags=--max-old-space-size=192',
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--window-size=1280,860', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let timer;
  try {
    return await Promise.race([
      drive(proc, page, id, theme, timeoutMs),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('the card took too long to draw')), timeoutMs); }),
    ]);
  } finally {
    clearTimeout(timer);
    if (proc.exitCode === null && proc.signalCode === null) {
      const gone = new Promise((r) => proc.once('exit', r));
      proc.kill('SIGKILL');
      await Promise.race([gone, new Promise((r) => setTimeout(r, 5_000))]);
    }
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the OS clears tmp */ }
  }
}

async function drive(proc, page, id, theme, timeoutMs) {
  const endpoint = await new Promise((resolve, reject) => {
    let err = '';
    proc.on('error', reject);
    proc.on('exit', (code) => reject(new Error(`the card browser stopped (${code}): ${err.slice(-200)}`)));
    proc.stderr.on('data', (d) => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) resolve(m[1]);
    });
  });
  const ws = await cdp(endpoint);
  try {
    const { targetId } = await ws.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await ws.send('Target.attachToTarget', { targetId, flatten: true });
    await ws.send('Page.enable', {}, sessionId);
    const loaded = ws.once('Page.loadEventFired', sessionId);
    await ws.send('Page.navigate', { url: page }, sessionId);
    await loaded;
    const r = await ws.send('Runtime.evaluate', { expression: cardScript(id, theme, timeoutMs - 15_000), awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(`card page: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    const v = r.result?.value || {};
    if (v.error || !v.b64) throw new Error(`card: ${v.error || 'no image'}`);
    return { bytes: Buffer.from(v.b64, 'base64'), alt: String(v.alt || '') };
  } finally {
    ws.close();
  }
}

/** A tiny DevTools protocol client over Node's built-in WebSocket. */
function cdp(url) {
  return new Promise((resolve, reject) => {
    const sock = new WebSocket(url);
    let n = 0;
    const waiting = new Map();
    const events = [];
    sock.onerror = () => reject(new Error('could not talk to the card browser'));
    sock.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.method) {
        for (const e of events.filter((x) => x.method === msg.method && x.sessionId === msg.sessionId)) { events.splice(events.indexOf(e), 1); e.resolve(msg.params); }
        return;
      }
      const w = msg.id && waiting.get(msg.id);
      if (!w) return;
      waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(`${w.method}: ${msg.error.message}`)); else w.resolve(msg.result);
    };
    sock.onopen = () => resolve({
      send: (method, params = {}, sessionId) => new Promise((res, rej) => {
        const id = ++n;
        waiting.set(id, { resolve: res, reject: rej, method });
        sock.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      }),
      once: (method, sessionId) => new Promise((res) => events.push({ method, sessionId, resolve: res })),
      close: () => { try { sock.close(); } catch { /* gone */ } },
    });
  });
}
