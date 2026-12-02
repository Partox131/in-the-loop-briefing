// Engagement on our own posts, for Studio's Analytics tab (Amir, 2 Dec 2026:
// "later on ... track engagement with those posts too"; "yeah lets go ahead").
//
// Free routes only:
//   Bluesky   public AppView, app.bsky.feed.getPosts (no sign-in): likes, reposts, replies, quotes
//   Threads   Threads Insights API on our own posts: views, likes, replies, reposts, quotes
//             (the token needs the threads_manage_insights permission)
//   YouTube   YouTube Data API v3 videos.list statistics with a free API key: views, likes, comments
// X and TikTok have no free route (X charges per read; TikTok needs an audited app).
//
// Every function takes `deps` ({ fetch }) so tests can stand in for the networks.

export const ENGAGEMENT_CHANNELS = ['bluesky', 'threads', 'youtube'];
const BSKY_PUBLIC = 'https://public.api.bsky.app/xrpc';
const THREADS = 'https://graph.threads.net/v1.0';
const YT = 'https://www.googleapis.com/youtube/v3';

async function getJson(deps, url, what) {
  const res = await deps.fetch(url);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  if (!res.ok) {
    const msg = body?.error?.message || body?.message || text.slice(0, 160) || res.statusText;
    throw new Error(`${what}: ${res.status} ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
  }
  return body;
}
const num = (v) => (v === undefined || v === null || v === '' ? null : Number(v));

/** Bluesky: numbers for up to 25 post URIs per call. Returns Map uri -> metrics. */
export async function blueskyMetrics(deps, uris) {
  const out = new Map();
  for (let i = 0; i < uris.length; i += 25) {
    const q = uris.slice(i, i + 25).map((u) => `uris=${encodeURIComponent(u)}`).join('&');
    const d = await getJson(deps, `${BSKY_PUBLIC}/app.bsky.feed.getPosts?${q}`, 'Bluesky');
    for (const p of d?.posts || []) out.set(p.uri, { likes: num(p.likeCount), reposts: num(p.repostCount), replies: num(p.replyCount), quotes: num(p.quoteCount), views: null });
  }
  return out;
}

/** Threads Insights for one post id. */
export async function threadsMetrics(deps, token, id) {
  const d = await getJson(deps, `${THREADS}/${encodeURIComponent(id)}/insights?metric=views,likes,replies,reposts,quotes&access_token=${encodeURIComponent(token)}`, 'Threads insights');
  const m = {};
  for (const row of d?.data || []) m[row.name] = num(row.total_value?.value ?? row.values?.[0]?.value);
  return { likes: m.likes ?? null, reposts: m.reposts ?? null, replies: m.replies ?? null, quotes: m.quotes ?? null, views: m.views ?? null };
}

/** The video id in a YouTube link (Shorts, watch or youtu.be), or null. */
export function youtubeId(url) {
  const m = String(url || '').match(/(?:youtube\.com\/(?:shorts\/|watch\?(?:.*&)?v=|embed\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}

/** YouTube statistics for up to 50 video ids per call. Returns Map id -> metrics. */
export async function youtubeMetrics(deps, apiKey, ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const d = await getJson(deps, `${YT}/videos?part=statistics&id=${ids.slice(i, i + 50).join(',')}&key=${encodeURIComponent(apiKey)}`, 'YouTube');
    for (const v of d?.items || []) out.set(v.id, { likes: num(v.statistics?.likeCount), reposts: null, replies: num(v.statistics?.commentCount), quotes: null, views: num(v.statistics?.viewCount) });
  }
  return out;
}

/** Checks a YouTube API key before Studio saves it. */
export async function checkYoutubeKey(deps, apiKey) {
  if (!apiKey) throw new Error('paste the API key');
  await getJson(deps, `${YT}/videos?part=id&id=jNQXAC9IVRw&key=${encodeURIComponent(apiKey)}`, 'YouTube');
  return true;
}

/** Likes + reposts + replies + quotes: the "interactions" we rank posts by. */
export const interactions = (m) => ['likes', 'reposts', 'replies', 'quotes'].reduce((a, k) => a + (m?.[k] || 0), 0);
