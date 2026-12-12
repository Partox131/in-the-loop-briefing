// Email sign-ups for the future newsletter (docs/design/newsletter.md), posted
// to our server (server/signup.js). Nothing is emailed yet.
//
// Two ways in:
// - <itl-signup source="page"></itl-signup>: a card in the page flow, kept at
//   the foot of the text pages (region pages, About).
// - window.itlSignup: a pop-up the pages call after the reader has done
//   something (the editor, 12 Dec 2026: "not at the start of their session").
//   The live map and briefing no longer carry the card.
//     itlSignup.view({ story, busy })  the live map says which story panel is open;
//                                      closing one after 3 stories this visit (or 1
//                                      on a return visit) asks
//     itlSignup.ask(reason, opts)      ask now, if the rules allow (end of Today's loop,
//                                      a Timeline, the briefing's list; a saved share card)
//     itlSignup.open(reason, opts)     the reader asked (Follow, alerts' "by email
//                                      instead"): skips the timing rules
//
// Pop-up rules: once per visit, never in a visit's first minute, never while
// the consent strip or another dialog is open. "Not now" (or ×) waits 14 days;
// the third "Not now", a sign-up or the old card's "No thanks" stops the
// automatic asks for good. Hidden in demo mode (unless ?signup=1) and in clip
// recordings. Looks: a corner card that leaves the map usable ('card'), a
// centred pop-up with a sample of the brief at the end of Today's loop
// ('preview'), and the "Following: <topic>" card ('follow').
(() => {
  if (window.customElements?.get('itl-signup')) return;
  const ENDPOINT = 'https://api.inthelooplive.com/subscribe';
  const KEY = 'itl-signup'; // 'done' | 'no'
  const ASK = 'itl-signup-ask'; // { n: "Not now" count, until: ms, last: last visit ms }
  const VISIT = 'itl-signup-visit'; // sessionStorage: { start, stories: [], asked, returning }
  const MIN = 60_000;
  const DAY = 86_400_000;
  const q = new URLSearchParams(window.itlSearch ?? location.search);
  const off = q.has('clip') || q.has('cards') || (q.has('demo') && !q.has('signup'));
  const store = (s) => ({ get: (k) => { try { return s.getItem(k); } catch { return null; } }, set: (k, v) => { try { s.setItem(k, v); } catch {} } });
  const local = store(window.localStorage);
  const session = store(window.sessionStorage);
  const json = (s, k) => { try { return JSON.parse(s.get(k) || 'null'); } catch { return null; } };
  const read = () => local.get(KEY);
  const save = (v) => local.set(KEY, v);
  const draft = { value: '', focused: false, state: 'idle', msg: '' }; // shared across redraws
  const BLURB = 'A short brief on what moved, which stories are confirmed or disputed, and what changed. Free. Coming soon.';
  const css = `
itl-signup{display:block}
itl-signup[hidden]{display:none}
.itl-su{background:var(--raise,#fff);border:1px solid var(--line,#e2e5ef);border-radius:14px;padding:14px 16px;margin:14px 0;font:15px/1.45 var(--body,system-ui,sans-serif);color:var(--ink,#1d2147)}
.itl-su h3{margin:0 0 4px;font:700 17px/1.25 var(--display,var(--body,system-ui,sans-serif))}
.itl-su p{margin:0 0 10px;color:var(--muted,#5b6080)}
.itl-su form{display:flex;flex-wrap:wrap;gap:8px}
.itl-su input[type=email]{flex:1 1 180px;min-width:0;min-height:42px;padding:0 14px;border-radius:999px;border:1px solid var(--line,#e2e5ef);background:var(--panel,#f5f6f8);color:inherit;font:inherit;font-size:16px}
.itl-su button{min-height:42px;padding:0 16px;border-radius:999px;border:0;font:inherit;font-weight:700;cursor:pointer;background:var(--loop,#3047d6);color:var(--on-loop,#fff);touch-action:manipulation}
.itl-su button:focus-visible,.itl-su input:focus-visible,.itl-pop .x:focus-visible{outline:2px solid var(--loop,#3047d6);outline-offset:2px}
.itl-su button[disabled]{opacity:.6;cursor:default}
.itl-su .hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.itl-su .fine{margin:8px 0 0;font-size:13px}
.itl-su .fine a{color:inherit}
.itl-su .fine button{background:none;color:inherit;padding:0;min-height:24px;font-weight:400;text-decoration:underline;font-size:13px}
.itl-su .msg{margin:8px 0 0;font-weight:600}
.itl-su .msg.err{color:var(--disputed,#9b2c74)}
.itl-su .kick{display:block;margin:0 0 6px;font:700 11.5px/1.2 var(--body,system-ui,sans-serif);letter-spacing:.06em;text-transform:uppercase;color:var(--loop,#3047d6)}
.itl-su .fchip{display:inline-flex;align-items:center;gap:6px;min-height:32px;margin:0 0 10px;padding:0 12px;border-radius:999px;border:1.5px solid var(--loop,#3047d6);background:var(--focus-land,#e1e6fc);color:var(--loop,#3047d6);font-weight:700;font-size:14px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.itl-su .prev{margin:0 0 12px;padding:10px 12px;border:1px solid var(--line,#e2e5ef);border-radius:12px;background:var(--panel,#f5f6f8);font-size:13.5px}
.itl-su .prev b{display:block;margin-bottom:4px;font-size:12px;font-weight:600;color:var(--muted,#5b6080)}
.itl-su .prev ul{margin:0;padding:0;list-style:none}
.itl-su .prev li{margin:3px 0;display:flex;gap:7px;align-items:baseline}
.itl-su .prev li span{min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.itl-su .dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--muted,#5b6080);transform:translateY(-1px)}
.itl-su .dot.c-confirmed,.itl-su .dot.c-corroborated,.itl-su .dot.c-official{background:var(--confirmed,#0f6b5c)}.itl-su .dot.c-claimed{background:none;border:1.5px dashed var(--reported-dot,#c27a10)}.itl-su .dot.c-reported{background:var(--reported-dot,#c27a10)}.itl-su .dot.c-disputed{background:var(--disputed,#9b2c74)}
dialog.itl-pop{position:fixed;inset:auto 24px 24px auto;margin:0;padding:0;border:0;background:none;color:inherit;width:min(390px,calc(100vw - 24px));max-width:none;max-height:none;overflow:visible;z-index:60}
dialog.itl-pop.is-preview{inset:0;margin:auto;width:min(430px,calc(100vw - 32px))}
dialog.itl-pop::backdrop{background:rgba(20,23,41,.45)}
.itl-pop .box{position:relative;background:var(--raise,#fff);border:1px solid var(--line,#e2e5ef);border-radius:18px;box-shadow:0 14px 44px rgba(20,23,41,.2);overscroll-behavior:contain}
.itl-pop.is-preview .box{border-radius:20px;box-shadow:0 20px 60px rgba(0,0,0,.3)}
.itl-pop .itl-su{border:0;margin:0;padding:18px 18px 16px;background:none}
.itl-pop .itl-su h3{padding-right:36px}
.itl-pop .x{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;border-radius:50%;background:var(--panel,#f5f6f8);color:var(--muted,#5b6080);font-size:20px;line-height:1;cursor:pointer;touch-action:manipulation;z-index:1}
@media (max-width:639px){dialog.itl-pop:not(.is-preview){inset:auto 12px calc(12px + env(safe-area-inset-bottom)) 12px;width:auto}}
@media (prefers-reduced-motion:no-preference){dialog.itl-pop[open]{animation:itlPopIn .28s cubic-bezier(.2,.8,.2,1)}@keyframes itlPopIn{from{opacity:0;transform:translateY(16px)}}}
@media (prefers-color-scheme:dark){.itl-pop .box{box-shadow:0 14px 44px rgba(0,0,0,.5)}}`;
  let styled = false;
  const style = () => { if (styled) return; styled = true; const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); };
  const consentWaiting = () => !!document.querySelector('.itl-consent');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const all = new Set();

  class Signup extends HTMLElement {
    connectedCallback() {
      all.add(this);
      style();
      this.draw();
    }
    disconnectedCallback() { all.delete(this); }
    draw() {
      const choice = read();
      const c = this.conf; // set by the pop-up
      // A thank-you stays visible on the card that was used, until the next redraw of the page.
      if (!c && (off || choice === 'no' || (choice === 'done' && draft.state !== 'done') || consentWaiting())) { this.hidden = true; this.innerHTML = ''; return; }
      this.hidden = false;
      if (draft.state === 'done' || (c && choice === 'done' && !c.follow)) {
        this.innerHTML = `<div class="itl-su" role="status"><h3 id="itl-pop-h">You're on the list</h3><p>Thanks! We'll email you when the first brief is ready, and you can unsubscribe from any email.</p></div>`;
        return;
      }
      const busy = draft.state === 'busy';
      const top = !c ? '<h3>Get the loop by email</h3>'
        : `${c.follow ? `<span class="fchip">✓ Following: ${esc(c.follow.label)}</span>` : c.kick ? `<span class="kick">${esc(c.kick)}</span>` : ''}<h3 id="itl-pop-h">${esc(c.heading)}</h3>`;
      const blurb = c?.follow ? `We'll send you the brief and tell you when ${esc(c.follow.label)} moves: new reports, confirmed or disputed. Free. Coming soon.` : BLURB;
      const prev = c?.preview?.length ? `<div class="prev"><b>The brief looks like this</b><ul>${c.preview.slice(0, 3).map((x) => `<li><i class="dot c-${esc(x.status)}"></i><span><b style="display:inline;color:inherit;font-size:inherit">${esc(x.label)}:</b> ${esc(x.title)}</span></li>`).join('')}</ul></div>` : '';
      this.innerHTML = `<div class="itl-su">${top}<p>${blurb}</p>${prev}
<form novalidate><label class="hp" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>
<input type="email" name="email" required autocomplete="email" inputmode="email" spellcheck="false" placeholder="you@example.com" aria-label="Your email address" value="${esc(draft.value)}"${busy ? ' disabled' : ''}>
<button type="submit"${busy ? ' disabled' : ''}>${busy ? 'Signing up…' : c?.follow ? 'Follow' : 'Sign me up'}</button></form>
${draft.msg ? `<p class="msg err" role="alert">${esc(draft.msg)}</p>` : ''}
<p class="fine">Unsubscribe any time. <a href="/privacy/">Privacy</a> · <button type="button" class="no">${c ? 'Not now' : 'No thanks'}</button></p></div>`;
      const form = this.querySelector('form');
      const input = form.elements.email;
      input.addEventListener('input', () => { draft.value = input.value; });
      input.addEventListener('focus', () => { draft.focused = true; });
      input.addEventListener('blur', () => { draft.focused = false; });
      if (draft.focused && !busy) { input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length); }
      this.querySelector('.no').addEventListener('click', () => {
        if (c) { pop.close(true); return; }
        save('no'); window.itlTrack?.('newsletter_dismiss', { place: this.source }); redrawAll();
      });
      form.addEventListener('submit', (e) => { e.preventDefault(); this.submit(form); });
    }
    get source() { return (this.getAttribute('source') || 'page').replace(/[^a-z0-9-]/g, '').slice(0, 32) || 'page'; }
    async submit(form) {
      const email = form.elements.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { draft.msg = 'That email address doesn\'t look right.'; this.draw(); return; }
      draft.value = email; draft.state = 'busy'; draft.msg = ''; this.draw();
      const follow = this.conf?.follow?.id;
      try {
        const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, source: this.source, website: form.elements.website.value, ...(follow ? { follow } : {}) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw new Error(j.error || String(r.status));
        draft.state = 'done'; draft.value = ''; draft.focused = false;
        save('done');
        window.itlTrack?.('newsletter_signup', { place: this.source, ...(follow ? { topic: follow } : {}) });
      } catch (err) {
        draft.state = 'idle';
        draft.msg = /email/.test(err.message) ? 'That email address doesn\'t look right.' : /busy|429/.test(err.message) ? 'Too many tries. Please wait a bit and try again.' : 'Something went wrong. Please try again in a minute.';
      }
      redrawAll();
    }
  }
  const redrawAll = () => all.forEach((el) => el.draw());
  customElements.define('itl-signup', Signup);

  // ---- The pop-up ----
  // This visit (one browser tab session): when it started, the stories opened,
  // whether we asked already, and whether it's a return within 7 days.
  const visit = (() => {
    let v = json(session, VISIT);
    if (!v) {
      const now = Date.now();
      const a = json(local, ASK) || {};
      const gap = a.last ? now - a.last : null;
      v = { start: now, stories: [], asked: false, returning: gap != null && gap > 6 * 3_600_000 && gap < 7 * DAY };
      local.set(ASK, JSON.stringify({ ...a, last: now }));
    }
    return v;
  })();
  const keep = () => session.set(VISIT, JSON.stringify(visit));
  const story = location.pathname.match(/^\/story\/([\w-]+)\/?$/)?.[1];
  if (story && !visit.stories.includes(story)) visit.stories.push(story);
  keep();

  const LOOKS = {
    stories: () => ({ look: 'card', kick: `You've read ${visit.stories.length} stories`, heading: 'Get the loop by email' }),
    return: () => ({ look: 'card', kick: 'Welcome back', heading: 'Get the loop by email' }),
    loop: () => ({ look: 'preview', kick: "Today's loop is done", heading: 'Want this in your inbox?' }),
    timeline: () => ({ look: 'card', kick: "That's the story so far", heading: 'Get what happens next by email' }),
    briefing: () => ({ look: 'card', kick: "You've reached the end", heading: 'Get the brief by email' }),
    share: () => ({ look: 'card', kick: 'Thanks for sharing', heading: 'Get the loop by email' }),
    alerts: () => ({ look: 'card', kick: 'Alerts by email', heading: 'Get the news by email instead' }),
    follow: () => ({ look: 'card', heading: 'Where should we send updates?' }),
  };

  const pop = {
    el: null,
    show(reason, opts = {}, byReader = false) {
      if (off || this.el || !document.body) return false;
      const conf = { ...LOOKS[reason](), ...opts };
      if (reason === 'follow' && !conf.follow?.id) return false;
      if (conf.look === 'preview' && !conf.preview?.length) conf.look = 'card';
      style();
      const d = document.createElement('dialog');
      d.className = `itl-pop is-${conf.look}`;
      d.setAttribute('aria-labelledby', 'itl-pop-h');
      d.innerHTML = '<div class="box"><button type="button" class="x" aria-label="Close">×</button></div>';
      const su = document.createElement('itl-signup');
      su.setAttribute('source', `pop-${reason}`);
      su.conf = conf;
      d.firstChild.appendChild(su);
      d.querySelector('.x').addEventListener('click', () => this.close(true));
      d.addEventListener('cancel', (e) => { e.preventDefault(); this.close(true); }); // Escape on the modal one
      d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.close(true); } });
      if (conf.look === 'preview') d.addEventListener('click', (e) => { if (e.target === d) this.close(true); });
      document.body.appendChild(d);
      this.el = d; this.reason = reason; this.byReader = byReader;
      const was = document.activeElement;
      if (conf.look === 'preview') d.showModal(); else d.show();
      // A reader who asked goes straight to the address box; an automatic ask doesn't take the keyboard away.
      if (byReader) d.querySelector('input[type=email]')?.focus({ preventScroll: true });
      else if (conf.look !== 'preview') was?.focus?.({ preventScroll: true });
      window.itlTrack?.('newsletter_prompt', { reason, look: conf.look, by: byReader ? 'reader' : 'auto' });
      return true;
    },
    close(dismissed) {
      const d = this.el;
      if (!d) return;
      this.el = null;
      d.close?.(); d.remove();
      if (dismissed && read() !== 'done' && draft.state !== 'done') {
        window.itlTrack?.('newsletter_dismiss', { place: `pop-${this.reason}` });
        // Only automatic asks count towards giving up; a reader's own Follow doesn't.
        if (!this.byReader) {
          const a = json(local, ASK) || {};
          const n = (a.n || 0) + 1;
          local.set(ASK, JSON.stringify({ ...a, n, until: Date.now() + 14 * DAY }));
          if (n >= 3) save('no');
        }
      }
      if (draft.state === 'done') draft.state = 'idle';
      draft.msg = '';
    },
  };

  const otherDialog = () => !!document.querySelector('dialog[open]:not(.itl-pop), [aria-modal="true"]:not(.itl-pop)');
  const can = () => {
    if (off || pop.el || visit.asked) return false;
    const choice = read();
    if (choice === 'done' || choice === 'no') return false;
    if (Date.now() - visit.start < MIN) return false;
    const a = json(local, ASK) || {};
    if ((a.n || 0) >= 3 || (a.until && Date.now() < a.until)) return false;
    return !consentWaiting() && !otherDialog();
  };
  let open = null; // the story panel open on the live map
  window.itlSignup = {
    on: !off,
    ask(reason, opts) {
      if (!LOOKS[reason] || !can()) return false;
      if (!pop.show(reason, opts)) return false;
      visit.asked = true; keep();
      return true;
    },
    open(reason, opts) { return LOOKS[reason] ? pop.show(reason, opts, true) : false; },
    view({ story: id = null, busy = false } = {}) {
      if (id && !busy && !visit.stories.includes(id)) { visit.stories.push(id); keep(); }
      const was = open;
      open = busy ? null : id;
      if (busy || !was || id) return;
      // A story panel just closed.
      if (visit.stories.length >= 3) this.ask('stories');
      else if (visit.returning) this.ask('return');
    },
  };

  // Hide the cards while the consent strip waits, show them once it's answered.
  let waiting = null;
  const check = () => { const w = consentWaiting(); if (w !== waiting) { waiting = w; redrawAll(); } };
  const watch = () => { new MutationObserver(check).observe(document.body, { childList: true }); check(); };
  if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
})();
