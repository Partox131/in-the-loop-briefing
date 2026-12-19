// Fetches the free Commons photo of each person a video's stories name (src/video-photos.js):
// the English Wikipedia article's lead photo, only if it is on Commons under a free licence,
// as a 500 px copy saved in <dir>. Anything it can't get is skipped: the story shows no photo.
//
//   const photos = await fetchPhotos(['Gadi Eisenkot', ...], dir, webDir)  // title -> { src, credit, name } | null

const fs = require('node:fs');
const path = require('node:path');

const UA = 'InTheLoopVideo/1.0 (https://inthelooplive.com; video photo credits)';
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** GET with Wikimedia's asked-for User-Agent; waits and tries again after a "too many requests". */
async function get(url, as = 'json') {
  for (const wait of [2000, 6000, 0]) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.status === 429 && wait) { await sleep(wait); continue; }
    if (!r.ok) throw new Error(`${r.status} ${url.slice(0, 60)}`);
    return as === 'json' ? r.json() : Buffer.from(await r.arrayBuffer());
  }
  throw new Error('rate limited');
}

const slug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Photos for these article titles, saved in `dir` (served at `webDir`): title -> { src, credit, name } or null.
 * Two API calls for all of them (lead photo names, then their Commons licences), then one download each.
 * Never throws: a photo that fails is left out, with a line in the log.
 */
async function fetchPhotos(titles, dir, webDir, lib) {
  fs.mkdirSync(dir, { recursive: true });
  const want = [...new Set(titles.filter(Boolean))].slice(0, 20);
  const out = Object.fromEntries(want.map((t) => [t, null]));
  if (!want.length) return out;
  try {
    const wp = await get(`https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=name&titles=${encodeURIComponent(want.join('|'))}`);
    // the title we asked for -> the page's title (after normalising and redirects)
    const alias = new Map(want.map((t) => [t, t]));
    for (const x of [...(wp.query?.normalized || []), ...(wp.query?.redirects || [])]) for (const [k, v] of alias) if (v === x.from) alias.set(k, x.to);
    const image = new Map(Object.values(wp.query?.pages || {}).filter((p) => p.pageimage).map((p) => [p.title, p.pageimage]));
    const files = [...new Set([...image.values()])];
    if (!files.length) return out;
    const cm = await get(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiextmetadatafilter=LicenseShortName|Artist&titles=${encodeURIComponent(files.map((f) => `File:${f}`).join('|'))}`);
    const norm = new Map((cm.query?.normalized || []).map((x) => [x.to, x.from]));
    const info = new Map(Object.values(cm.query?.pages || {}).filter((p) => p.imageinfo && p.missing === undefined).map((p) => [(norm.get(p.title) || p.title).replace(/^File:/, ''), p.imageinfo[0]]));
    for (const t of want) {
      const name = image.get(alias.get(t));
      const ii = name && info.get(name);
      const licence = ii?.extmetadata?.LicenseShortName?.value || '';
      const thumb = ii && lib.freeLicence(licence) && lib.thumbOf(ii.url);
      if (!thumb) { console.log(`photo: no free Commons photo for ${t}${ii ? ` (${licence || 'no licence'})` : ''}`); continue; }
      try {
        const bytes = await get(thumb, 'bytes');
        if (bytes.length < 2000) continue;
        const file = `${slug(t)}.${/\.png$/i.test(thumb) ? 'png' : 'jpg'}`;
        fs.writeFileSync(path.join(dir, file), bytes);
        out[t] = { src: `${webDir}/${file}`, credit: lib.creditOf({ name: t, artist: lib.cleanArtist(ii.extmetadata?.Artist?.value), licence }), name: t };
      } catch (err) { console.log(`photo: ${t}: ${err.message}`); }
      await sleep(500); // gently
    }
  } catch (err) {
    console.log(`photo: ${err.message}`);
  }
  return out;
}

module.exports = { fetchPhotos };
