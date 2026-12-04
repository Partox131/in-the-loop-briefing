// UTM tags on links to our site, so GA4 shows which channel brought each visit.
//
// One scheme everywhere (see docs/workstreams/social-marketing.md, "Tagged links"):
//   utm_source   the channel: bluesky, threads, x, instagram, tiktok, youtube, facebook, alerts (push)
//   utm_medium   social (push uses push)
//   utm_campaign alert (Breaking/Hot autoposts), post (approved drafts), video (morning video),
//                profile (bio links), or the draft's own slot (brief, story...) when the draft already tagged it
//
// Runs in Node and the browser (no dependencies).

export const SITE_HOSTS = ['inthelooplive.com', 'www.inthelooplive.com'];

/** A link to our site with UTM tags added; tags it already has are kept. Other sites' links come back unchanged. */
export function tagUrl(url, source, { medium = 'social', campaign = null } = {}) {
  let u;
  try { u = new URL(url); } catch { return url; }
  if (!SITE_HOSTS.includes(u.hostname)) return url;
  const p = u.searchParams;
  if (!p.has('utm_source')) p.set('utm_source', source);
  if (!p.has('utm_medium')) p.set('utm_medium', medium);
  if (campaign && !p.has('utm_campaign')) p.set('utm_campaign', campaign);
  return u.toString();
}

/** The profile (bio) link for one channel. */
export const profileLink = (source) => tagUrl('https://inthelooplive.com/', source, { campaign: 'profile' });

const URL_RE = /https?:\/\/[^\s<>"]+/g;
const TRAIL = /[.,;:!?)\]'"]+$/;

/**
 * Every https link to our site in `text`, tagged for `source`.
 * `fits(text)` (optional) says whether the result still fits the channel's limit;
 * if the full tags don't fit, only source and medium are added, and if even that
 * doesn't fit the text is left as it was.
 */
export function tagLinks(text, source, { campaign = null, fits = () => true } = {}) {
  if (!text) return text;
  const run = (o) => String(text).replace(URL_RE, (m) => {
    const tail = m.match(TRAIL)?.[0] || '';
    const url = tail ? m.slice(0, -tail.length) : m;
    return tagUrl(url, source, o) + tail;
  });
  for (const o of [{ campaign }, { campaign: null }]) {
    const out = run(o);
    if (out === text || fits(out)) return out;
  }
  return text;
}
