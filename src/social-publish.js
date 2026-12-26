// Publishing approved social posts (Studio, server/studio.js).
//
// 28 Nov 2026: one tap on Approve in Studio publishes a post everywhere.
// Nothing here runs on its own: server/studio.js calls these only after the editor
// approves a post on the Studio page, signed in with the password.
//
// Routes (all free):
//   Bluesky    AT Protocol, app password            text + link card
//   Threads    Threads API, own account as tester    text
//   Instagram  Instagram API (Instagram login)       the daily video as a Reel
//   Instagram Story (`igstory`)                      a story's 9:16 share card (3 Dec 2026)
//   X, TikTok, YouTube  Buffer's API (free plan, 3 channels): X text with the
//              link in a reply (thread), the daily video on TikTok and as a Short
//
// Every function takes `deps` ({ fetch, sleep }) so tests can stand in for the
// networks. No dependencies.

import { tagLinks } from './utm.js?v=b2a5350d53';

export const LIMITS = { bluesky: 300, threads: 500, x: 280, instagram: 2200, igstory: 0, igreel: 2200, tiktok: 2200, youtubeTitle: 100, youtube: 5000 };
export const CHANNELS = ['bluesky', 'threads', 'x', 'instagram', 'igstory', 'tiktok', 'youtube'];
export const VIA_BUFFER = { x: 'twitter', tiktok: 'tiktok', youtube: 'youtube' };
export const LABEL = { bluesky: 'Bluesky', threads: 'Threads', x: 'X', instagram: 'Instagram', igstory: 'Instagram Story', igreel: 'Instagram Reel', tiktok: 'TikTok', youtube: 'YouTube' };

const BSKY = 'https://bsky.social/xrpc';
const THREADS = 'https://graph.threads.net/v1.0';
const BSKY_VIDEO = 'https://video.bsky.app/xrpc';
const IG = 'https://graph.instagram.com/v23.0';
const BUFFER = 'https://api.buffer.com';

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : null;
/** Characters as people count them (Bluesky counts graphemes). */
export const graphemes = (s) => (segmenter ? [...segmenter.segment(s)].length : [...s].length);
/**
 * X's own count (twitter-text v3, which Buffer checks too): a link is 23, an
 * emoji is 2, Latin and most punctuation 1, anything else 2 (so "•", "€" and
 * "’" count as 2). Found 29 Nov 2026 when a 278-character post was refused.
 */
const X_LIGHT = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];
export const xLength = (s) => {
  const t = s.normalize('NFC').replace(/https?:\/\/\S+/g, 'x'.repeat(23));
  const parts = segmenter ? [...segmenter.segment(t)].map((g) => g.segment) : [...t];
  let n = 0;
  for (const g of parts) {
    if (/\p{Extended_Pictographic}/u.test(g)) { n += 2; continue; }
    for (const ch of g) { const c = ch.codePointAt(0); n += X_LIGHT.some(([a, b]) => c >= a && c <= b) ? 1 : 2; }
  }
  return n;
};

/** Length of `text` as `channel` counts it. */
export function lengthFor(channel, text) {
  if (channel === 'x') return xLength(text);
  if (channel === 'bluesky') return graphemes(text);
  return [...text].length;
}

/**
 * The publishable items of one draft post (the Daily posts JSON), keyed by channel.
 * Text posts carry Bluesky / Threads / X; the daily video carries TikTok /
 * Instagram / YouTube title + description.
 */
export function itemsOf(post) {
  const out = {};
  for (const p of post.platforms || []) {
    const name = String(p.platform || '').toLowerCase();
    if (name === 'bluesky') out.bluesky = { text: p.text };
    else if (name === 'threads') out.threads = { text: p.text };
    else if (name === 'x') out.x = { text: p.text, ...(p.reply ? { reply: p.reply } : {}) };
    else if (name === 'tiktok') out.tiktok = { text: p.text };
    else if (name === 'instagram') out.instagram = { text: p.text };
    else if (name === 'youtube title') out.youtube = { ...(out.youtube || {}), title: p.text };
    else if (name === 'youtube description') out.youtube = { ...(out.youtube || {}), text: p.text };
  }
  if (!post.video) { delete out.tiktok; delete out.instagram; delete out.youtube; }
  // The weekly recap is a 4-minute 16:9 video: a regular YouTube video, not a Short (16 Dec 2026).
  if (out.youtube && post.youtubeType === 'video') out.youtube.long = true;
  return out;
}

/**
 * The item with UTM tags on every link to our site (src/utm.js), so GA4 shows the channel:
 * utm_source=<channel>, utm_medium=social, utm_campaign=<campaign> unless the link already has them.
 * Never pushes a text over its channel's limit (falls back to shorter tags, then none).
 */
export function tagItem(channel, item, campaign) {
  if (!item || channel === 'igstory') return item;
  const limit = (c) => (c === 'youtube' ? LIMITS.youtube : LIMITS[c]);
  const fits = (t) => !limit(channel) || lengthFor(channel, t) <= limit(channel);
  const out = { ...item };
  if (out.text) out.text = tagLinks(out.text, channel, { campaign, fits });
  if (out.reply) out.reply = tagLinks(out.reply, channel, { campaign, fits });
  return out;
}

/** Problems with an item before it is sent (empty list = fine). */
export function checkItem(channel, item, { video, image } = {}) {
  const errs = [];
  const text = String(item?.text || '');
  if (!CHANNELS.includes(channel)) return ['unknown channel'];
  // A Story is the card alone: Instagram Stories take no caption (and no links from the API).
  if (channel === 'igstory') return image?.url ? [] : ['needs a story card image'];
  if (!text.trim()) errs.push('text is empty');
  if (lengthFor(channel, text) > LIMITS[channel]) errs.push(`text is over ${LIMITS[channel]} characters`);
  if (channel === 'x' && item.reply && xLength(item.reply) > LIMITS.x) errs.push('reply is over 280 characters');
  if (channel === 'youtube') {
    const t = String(item.title || '');
    if (!t.trim()) errs.push('title is empty');
    if ([...t].length > LIMITS.youtubeTitle) errs.push('title is over 100 characters');
  }
  if (['instagram', 'tiktok', 'youtube'].includes(channel) && !video) errs.push('needs the video');
  return errs;
}

// ---------- helpers ----------

async function call(deps, url, init = {}, what = url) {
  const res = await deps.fetch(url, init);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  if (!res.ok) {
    const msg = body?.error?.message || body?.message || body?.error || text.slice(0, 200) || res.statusText;
    const err = new Error(`${what}: ${res.status} ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
    err.status = res.status;
    throw err;
  }
  return body;
}
const form = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]));

// ---------- Bluesky ----------

const URL_RE = /https?:\/\/[^\s<>"]+/g;
/** Link facets for every URL in `text` (byte offsets, as the AT Protocol wants). */
export function linkFacets(text) {
  const enc = new TextEncoder();
  const facets = [];
  for (const m of text.matchAll(URL_RE)) {
    let uri = m[0].replace(/[.,;:!?)\]'"]+$/, '');
    const start = enc.encode(text.slice(0, m.index)).length;
    facets.push({ index: { byteStart: start, byteEnd: start + enc.encode(uri).length }, features: [{ $type: 'app.bsky.richtext.facet#link', uri }] });
  }
  return facets;
}

/** og:title / og:description / og:image from a page's HTML. */
export function openGraph(html) {
  const get = (p) => {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*>`, 'i');
    const tag = html.match(re)?.[0];
    const v = tag?.match(/content=["']([^"']*)["']/i)?.[1];
    return v ? v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>') : '';
  };
  return { title: get('og:title') || html.match(/<title>([^<]*)<\/title>/i)?.[1] || '', description: get('og:description') || get('description'), image: get('og:image') };
}

export async function blueskySession(deps, { identifier, appPassword }) {
  return call(deps, `${BSKY}/com.atproto.server.createSession`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier, password: appPassword }),
  }, 'Bluesky sign-in');
}

/** A link card for the first link in the text, or null if anything fails. */
async function blueskyCard(deps, session, text) {
  const uri = linkFacets(text)[0]?.features[0].uri;
  if (!uri) return null;
  try {
    const page = await deps.fetch(uri, { headers: { 'User-Agent': 'InTheLoopStudio/1.0 (+https://inthelooplive.com)' } });
    if (!page.ok) return null;
    const og = openGraph(await page.text());
    if (!og.title) return null;
    const external = { uri, title: og.title.slice(0, 300), description: og.description.slice(0, 1000) };
    if (og.image) {
      const img = await deps.fetch(new URL(og.image, uri).href);
      const type = img.headers.get('content-type') || 'image/png';
      const bytes = Buffer.from(await img.arrayBuffer());
      if (img.ok && bytes.length < 1_000_000 && type.startsWith('image/')) {
        const up = await call(deps, `${BSKY}/com.atproto.repo.uploadBlob`, { method: 'POST', headers: { 'Content-Type': type, Authorization: `Bearer ${session.accessJwt}` }, body: bytes }, 'Bluesky image');
        external.thumb = up.blob;
      }
    }
    return { $type: 'app.bsky.embed.external', external };
  } catch {
    return null;
  }
}

/** The story's share card as a Bluesky image embed (src/share-card.js; 1080×1920 JPEG under 1 MB). */
async function blueskyImage(deps, session, image) {
  const up = await call(deps, `${BSKY}/com.atproto.repo.uploadBlob`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Authorization: `Bearer ${session.accessJwt}` }, body: image.bytes }, 'Bluesky image');
  return { $type: 'app.bsky.embed.images', images: [{ alt: String(image.alt || '').slice(0, 1000), image: up.blob, aspectRatio: { width: 1080, height: 1920 } }] };
}

/**
 * A video as a Bluesky video embed, through Bluesky's video service (so it plays as soon as the post is up):
 * a service token from our PDS, upload the mp4, wait for the job to give back the blob.
 * `video`: { bytes, name, width, height, alt }. "already_exists" still carries the blob of the earlier upload.
 */
export async function blueskyVideo(deps, session, video, { waitMs = 2_000, tries = 150 } = {}) {
  const pds = (session.didDoc?.service || []).find((x) => String(x.id).endsWith('#atproto_pds'))?.serviceEndpoint || 'https://bsky.social';
  const aud = `did:web:${new URL(pds).host}`;
  const exp = Math.floor(+(deps.now?.() ?? Date.now()) / 1000) + 30 * 60;
  const auth = await call(deps, `${BSKY}/com.atproto.server.getServiceAuth?${form({ aud, lxm: 'com.atproto.repo.uploadBlob', exp })}`, { headers: { Authorization: `Bearer ${session.accessJwt}` } }, 'Bluesky video token');
  const res = await deps.fetch(`${BSKY_VIDEO}/app.bsky.video.uploadVideo?${form({ did: session.did, name: video.name || 'video.mp4' })}`, {
    method: 'POST', headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'video/mp4', 'Content-Length': String(video.bytes.length) }, body: video.bytes,
  });
  let job = null;
  try { job = JSON.parse(await res.text()); } catch { job = null; }
  job = job?.jobStatus || job;
  if (!res.ok && !job?.blob && !job?.jobId) throw new Error(`Bluesky video upload: ${res.status} ${job?.message || job?.error || res.statusText}`);
  let blob = job?.blob || null;
  for (let i = 0; !blob; i++) {
    if (i >= tries) throw new Error('Bluesky video: still processing, gave up');
    await deps.sleep(waitMs);
    const r = await deps.fetch(`${BSKY_VIDEO}/app.bsky.video.getJobStatus?${form({ jobId: job.jobId })}`, { headers: { Authorization: `Bearer ${auth.token}` } });
    let b = null;
    try { b = JSON.parse(await r.text()); } catch { b = null; }
    const st = b?.jobStatus || b || {};
    if (st.blob) { blob = st.blob; break; }
    if (st.state === 'JOB_STATE_FAILED' || (!r.ok && r.status !== 429 && r.status < 500)) throw new Error(`Bluesky video: ${st.error || st.message || b?.message || r.status}`);
  }
  return { $type: 'app.bsky.embed.video', video: blob, alt: String(video.alt || '').slice(0, 1000), aspectRatio: { width: video.width || 1080, height: video.height || 1920 } };
}

/**
 * `image` ({ bytes, alt }): post the share card instead of the link card (the link stays clickable in the text).
 * `video` ({ bytes, name, width, height, alt }): post the video instead (see blueskyVideo).
 */
export async function postBluesky(deps, creds, { text }, { now = () => new Date(), image = null, video = null } = {}) {
  const s = await blueskySession(deps, creds);
  const record = { $type: 'app.bsky.feed.post', text, createdAt: now().toISOString(), langs: ['en'] };
  const facets = linkFacets(text);
  if (facets.length) record.facets = facets;
  const embed = video?.bytes ? await blueskyVideo(deps, s, video) : image?.bytes ? await blueskyImage(deps, s, image) : await blueskyCard(deps, s, text);
  if (embed) record.embed = embed;
  const r = await call(deps, `${BSKY}/com.atproto.repo.createRecord`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.accessJwt}` },
    body: JSON.stringify({ repo: s.did, collection: 'app.bsky.feed.post', record }),
  }, 'Bluesky post');
  const rkey = String(r.uri).split('/').pop();
  return { id: r.uri, url: `https://bsky.app/profile/${s.handle || s.did}/post/${rkey}` };
}

// ---------- Threads ----------

export async function threadsMe(deps, token) {
  return call(deps, `${THREADS}/me?${form({ fields: 'id,username', access_token: token })}`, {}, 'Threads account');
}

/**
 * Threads makes a draft, then publishes it. A draft published straight away can
 * fail with "The requested resource does not exist" while Threads is still
 * preparing it (seen 29 Nov 2026), so wait a little and try again: nothing was
 * posted when that error comes back, so a retry can't post twice.
 */
export async function postThreads(deps, creds, item, o = {}) {
  try {
    return await postThreadsOnce(deps, creds, item, o);
  } catch (e) {
    // "400 Fatal" on publish (2 Dec 2026, twice in a day, both posts with curly
    // apostrophes): the draft itself is broken, so make a new one once, with plain
    // quotes, after a short wait.
    if (!/Threads publish: .*fatal/i.test(e.message) || o.retried) throw e;
    await deps.sleep(o.fatalWaitMs ?? 30_000);
    return postThreadsOnce(deps, creds, { ...item, text: plainQuotes(item.text) }, { ...o, retried: true });
  }
}
/** Curly quotes and apostrophes as plain ones. */
export const plainQuotes = (s) => String(s).replace(/[\u2018\u2019\u201B\u2032]/g, "'").replace(/[\u201C\u201D\u201F\u2033]/g, '"');

async function postThreadsOnce(deps, { token }, { text }, { waitMs = 5_000, tries = 6, imageUrl = null, videoUrl = null, videoWaitMs = 15_000, videoTries = 40 } = {}) {
  // With the share card: an image post (Threads fetches it from our server; alt text up to 1,000 characters).
  // With a video: a video post (Threads fetches it from our server too, then needs time to process it).
  const media = videoUrl ? { media_type: 'VIDEO', video_url: videoUrl } : imageUrl ? { media_type: 'IMAGE', image_url: imageUrl } : { media_type: 'TEXT' };
  const c = await call(deps, `${THREADS}/me/threads`, { method: 'POST', body: form({ ...media, text, access_token: token }) }, 'Threads draft');
  if (videoUrl) {
    for (let i = 1; ; i++) {
      await deps.sleep(videoWaitMs);
      const st = await call(deps, `${THREADS}/${c.id}?${form({ fields: 'status,error_message', access_token: token })}`, {}, 'Threads video');
      if (st.status === 'FINISHED') break;
      if (st.status === 'ERROR' || st.status === 'EXPIRED') throw new Error(`Threads video: ${st.error_message || st.status}`);
      if (i >= videoTries) throw new Error('Threads video: still processing, gave up');
    }
  }
  let p;
  for (let i = 1; ; i++) {
    await deps.sleep(i === 1 ? 2_000 : waitMs);
    try {
      p = await call(deps, `${THREADS}/me/threads_publish`, { method: 'POST', body: form({ creation_id: c.id, access_token: token }) }, 'Threads publish');
      break;
    } catch (e) {
      if (i >= tries || !/does not exist|not ready|not found/i.test(e.message)) throw e;
    }
  }
  let url = null;
  try { url = (await call(deps, `${THREADS}/${p.id}?${form({ fields: 'permalink', access_token: token })}`)).permalink || null; } catch { /* the post is up anyway */ }
  return { id: p.id, url };
}

export async function refreshThreads(deps, token) {
  return call(deps, `https://graph.threads.net/refresh_access_token?${form({ grant_type: 'th_refresh_token', access_token: token })}`, {}, 'Threads token refresh');
}

// ---------- Instagram ----------

export async function instagramMe(deps, token) {
  return call(deps, `${IG}/me?${form({ fields: 'user_id,username', access_token: token })}`, {}, 'Instagram account');
}

const FB = 'https://graph.facebook.com/v23.0';
/**
 * Which Instagram account a token posts to. Two kinds of token work:
 * - Instagram login (graph.instagram.com, 60 days, renewed weekly);
 * - Meta's business route, "Unified login" (a Facebook system-user token on
 *   graph.facebook.com, never expires), with the Instagram account's ID, or
 *   found through a Facebook Page it's linked to.
 */
export async function instagramAccount(deps, token, accountId = '') {
  try {
    const me = await instagramMe(deps, token);
    return { api: 'instagram', userId: String(me.user_id || me.id), username: me.username };
  } catch (first) {
    const id = String(accountId || '').trim();
    if (/^\d+$/.test(id)) {
      const a = await call(deps, `${FB}/${id}?${form({ fields: 'id,username', access_token: token })}`, {}, 'Instagram account (business)');
      return { api: 'facebook', userId: String(a.id), username: a.username };
    }
    let pages = null;
    try { pages = await call(deps, `${FB}/me/accounts?${form({ fields: 'instagram_business_account{id,username}', access_token: token })}`, {}, 'Facebook pages'); } catch { /* not a Facebook token either */ }
    const ig = pages?.data?.map((p) => p.instagram_business_account).find(Boolean);
    if (ig) return { api: 'facebook', userId: String(ig.id), username: ig.username };
    if (pages) throw new Error('this is a business token: also paste the Instagram account ID');
    throw first;
  }
}

/** The daily video as a Reel: make a container, wait until Instagram has processed it, publish. */
export async function postInstagram(deps, { token, api = 'instagram', userId }, { text }, { videoUrl, waitMs = 10_000, tries = 60 } = {}) {
  const base = api === 'facebook' ? FB : IG;
  const node = api === 'facebook' ? userId : 'me';
  const c = await call(deps, `${base}/${node}/media`, { method: 'POST', body: form({ media_type: 'REELS', video_url: videoUrl, caption: text, share_to_feed: 'true', access_token: token }) }, 'Instagram upload');
  for (let i = 0; ; i++) {
    const st = await call(deps, `${base}/${c.id}?${form({ fields: 'status_code,status', access_token: token })}`, {}, 'Instagram processing');
    if (st.status_code === 'FINISHED') break;
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new Error(`Instagram processing: ${st.status || st.status_code}`);
    if (i >= tries) throw new Error('Instagram processing: still not ready after 10 minutes');
    await deps.sleep(waitMs);
  }
  const p = await call(deps, `${base}/${node}/media_publish`, { method: 'POST', body: form({ creation_id: c.id, access_token: token }) }, 'Instagram publish');
  let url = null;
  try { url = (await call(deps, `${base}/${p.id}?${form({ fields: 'permalink', access_token: token })}`)).permalink || null; } catch { /* published anyway */ }
  return { id: p.id, url };
}

/**
 * A story's share card (1080×1920 JPEG on our media URL) as an Instagram Story
 * (3 Dec 2026: "can we try a breaking story card as story on instagram?").
 * Same container / wait / publish steps as a Reel; Stories have no caption.
 */
export async function postInstagramStory(deps, { token, api = 'instagram', userId }, { imageUrl, waitMs = 3_000, tries = 20 } = {}) {
  const base = api === 'facebook' ? FB : IG;
  const node = api === 'facebook' ? userId : 'me';
  const c = await call(deps, `${base}/${node}/media`, { method: 'POST', body: form({ media_type: 'STORIES', image_url: imageUrl, access_token: token }) }, 'Instagram Story upload');
  for (let i = 0; ; i++) {
    const st = await call(deps, `${base}/${c.id}?${form({ fields: 'status_code,status', access_token: token })}`, {}, 'Instagram Story processing');
    if (st.status_code === 'FINISHED') break;
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new Error(`Instagram Story processing: ${st.status || st.status_code}`);
    if (i >= tries) throw new Error('Instagram Story processing: still not ready after a minute');
    await deps.sleep(waitMs);
  }
  const p = await call(deps, `${base}/${node}/media_publish`, { method: 'POST', body: form({ creation_id: c.id, access_token: token }) }, 'Instagram Story publish');
  let url = null;
  try { url = (await call(deps, `${base}/${p.id}?${form({ fields: 'permalink', access_token: token })}`)).permalink || null; } catch { /* published anyway */ }
  return { id: p.id, url };
}

export async function refreshInstagram(deps, token) {
  return call(deps, `https://graph.instagram.com/refresh_access_token?${form({ grant_type: 'ig_refresh_token', access_token: token })}`, {}, 'Instagram token refresh');
}

// ---------- Buffer (X, TikTok, YouTube) ----------

export async function bufferQuery(deps, apiKey, query, variables = {}) {
  const r = await call(deps, BUFFER, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }, body: JSON.stringify({ query, variables }),
  }, 'Buffer');
  if (r?.errors?.length) throw new Error(`Buffer: ${r.errors.map((e) => e.message).join('; ')}`);
  return r.data;
}

/** Buffer channels by our channel name: { x: {id, name}, tiktok: …, youtube: … }. */
export async function bufferChannels(deps, apiKey) {
  const d = await bufferQuery(deps, apiKey, 'query { account { organizations { id name } } }');
  const out = {};
  for (const org of d.account?.organizations || []) {
    const c = await bufferQuery(deps, apiKey, 'query($o: OrganizationId!) { channels(input: { organizationId: $o }) { id name displayName service isDisconnected } }', { o: org.id });
    for (const ch of c.channels || []) {
      const ours = Object.keys(VIA_BUFFER).find((k) => VIA_BUFFER[k] === String(ch.service).toLowerCase());
      if (ours && !out[ours] && !ch.isDisconnected) out[ours] = { id: ch.id, name: ch.displayName || ch.name, organizationId: org.id };
    }
  }
  return out;
}

const CREATE = `mutation($input: CreatePostInput!) { createPost(input: $input) {
  ... on PostActionSuccess { post { id status externalLink } }
  ... on MutationError { message }
} }`;

/** The createPost input for one of our Buffer channels. */
/** YouTube files a vertical clip under Shorts more reliably with #Shorts in the title (29 Nov 2026: one went up as a plain video). */
export const shortsTitle = (t = '') => (/#shorts/i.test(t) ? t : [...`${t} #Shorts`].length <= LIMITS.youtubeTitle ? `${t} #Shorts` : t);

export function bufferInput(channel, channelId, item, { videoUrl, imageUrl } = {}) {
  const input = { channelId, text: item.text, schedulingType: 'automatic', mode: 'shareNow', assets: [], source: 'in-the-loop-studio' };
  // The video, or else the share card, on X (Buffer fetches either from our server).
  if (channel === 'x' && videoUrl) input.assets = [{ video: { url: videoUrl } }];
  else if (channel === 'x' && imageUrl) input.assets = [{ image: { url: imageUrl } }];
  if (channel === 'x' && item.reply) input.metadata = { twitter: { thread: [{ text: item.text }, { text: item.reply }] } };
  // Our videos use a computer voice, so TikTok gets its AI label (video research fix 9, 6 Dec 2026).
  if (channel === 'tiktok') { input.assets = [{ video: { url: videoUrl } }]; input.metadata = { tiktok: { isAiGenerated: true } }; }
  if (channel === 'youtube') {
    input.assets = [{ video: { url: videoUrl } }];
    // 25 = News & Politics. Public, not for kids. A Short, unless the draft asks for a regular video
    // (the weekly recap, 16 Dec 2026; Buffer's help pages say Shorts only, its API lists regularVideo).
    input.metadata = item.long
      ? { youtube: { title: item.title, categoryId: '25', privacy: 'public', type: 'regularVideo', madeForKids: false, notifySubscribers: true, isAiGenerated: true } }
      : { youtube: { title: shortsTitle(item.title), categoryId: '25', privacy: 'public', type: 'short', madeForKids: false, notifySubscribers: true } };
  }
  return input;
}

export async function postBuffer(deps, { apiKey, channels }, channel, item, { videoUrl, imageUrl } = {}) {
  const ch = channels?.[channel];
  if (!ch) throw new Error(`Buffer has no ${LABEL[channel]} channel connected`);
  const d = await bufferQuery(deps, apiKey, CREATE, { input: bufferInput(channel, ch.id, item, { videoUrl, imageUrl }) });
  const r = d.createPost;
  if (!r?.post) throw new Error(`Buffer: ${r?.message || 'post not created'}`);
  return { id: r.post.id, url: r.post.externalLink || null, status: r.post.status };
}

/** Where a Buffer post is now: { status: 'sent'|'error'|'sending'|…, url, error }. */
export async function bufferStatus(deps, apiKey, id) {
  const d = await bufferQuery(deps, apiKey, 'query($id: PostId!) { post(input: { id: $id }) { id status externalLink error { message } } }', { id });
  return { status: d.post?.status, url: d.post?.externalLink || null, error: d.post?.error?.message || null };
}
