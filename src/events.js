// Free event data (Amir, 28 Nov 2026): measurements and official acts that
// aren't news but help check it. Proposal:
// https://claude.ai/artifact/5c8Txket8XX9mVQTN23RoL
//
//   Travel advice   US State Department (public domain) and UK FCDO (Open
//                   Government Licence v3.0): each country's level, and when
//                   it changes. A government telling its citizens to leave is
//                   an act, not a claim.
//   Fires           NASA FIRMS (VIIRS satellites, free key): heat spots seen
//                   from space within ~3 hours. A strike claim with a fire at
//                   that place moves from "claimed" to "reported", never to
//                   confirmed: a fire can have other causes.
//   Earthquakes     USGS (public domain): quakes in our regions; USGS marks
//                   explosions and nuclear tests, which we set next to
//                   "explosion" or "nuclear test" stories.
//   Shipping        UKMTO (UK Maritime Trade Operations, Royal Navy): attacks,
//                   hijacks, boardings and warnings at sea, with coordinates,
//                   around Hormuz, the Gulf, the Red Sea and the Gulf of Aden.
//                   A neutral official record: a side's claim of an attack on a
//                   ship that UKMTO also reports becomes "reported".
//   Deaths          UCDP candidate events (CC BY 4.0, cite Hegre et al. 2020):
//                   deaths in organised violence per region per month, about
//                   a month behind. Backgrounders only, never Breaking or Hot.
//
// Parsing and matching only, so the same code runs on the server
// (scripts/events.js writes events.json) and in the pages, with no network.

const KM = 6371;
const HOUR = 3_600_000;

/**
 * The countries on our maps (backgrounders.json focus and watch), with how
 * each government names them: the start of the US advisory title, and the
 * GOV.UK travel advice slug.
 */
export const COUNTRIES = [
  // Middle East
  { name: 'Iran', region: 'middle-east', us: ['Iran'], uk: 'iran', terms: ['iran', 'iranian', 'tehran'] },
  { name: 'Israel', region: 'middle-east', us: ['Israel'], uk: 'israel', terms: ['israel', 'israeli'] },
  { name: 'Palestine', region: 'middle-east', us: ['Israel, the West Bank and Gaza', 'West Bank', 'Gaza'], uk: 'the-occupied-palestinian-territories', terms: ['gaza', 'west bank', 'palestinian'] },
  { name: 'Lebanon', region: 'middle-east', us: ['Lebanon'], uk: 'lebanon', terms: ['lebanon', 'lebanese', 'beirut'] },
  { name: 'Iraq', region: 'middle-east', us: ['Iraq'], uk: 'iraq', terms: ['iraq', 'iraqi', 'baghdad'] },
  { name: 'Syria', region: 'middle-east', us: ['Syria'], uk: 'syria', terms: ['syria', 'syrian', 'damascus'] },
  { name: 'Yemen', region: 'middle-east', us: ['Yemen'], uk: 'yemen', terms: ['yemen', 'yemeni', 'houthi', 'houthis', 'sanaa'] },
  { name: 'Bahrain', region: 'middle-east', us: ['Bahrain'], uk: 'bahrain', terms: ['bahrain'] },
  { name: 'Kuwait', region: 'middle-east', us: ['Kuwait'], uk: 'kuwait', terms: ['kuwait'] },
  { name: 'Qatar', region: 'middle-east', us: ['Qatar'], uk: 'qatar', terms: ['qatar', 'doha'] },
  { name: 'United Arab Emirates', region: 'middle-east', us: ['United Arab Emirates'], uk: 'united-arab-emirates', terms: ['uae', 'emirates', 'dubai', 'abu dhabi'] },
  { name: 'Saudi Arabia', region: 'middle-east', us: ['Saudi Arabia'], uk: 'saudi-arabia', terms: ['saudi', 'riyadh'] },
  { name: 'Jordan', region: 'middle-east', us: ['Jordan'], uk: 'jordan', terms: ['jordan', 'amman'] },
  { name: 'Oman', region: 'middle-east', us: ['Oman'], uk: 'oman', terms: ['oman', 'muscat'] },
  // Eastern Europe
  { name: 'Ukraine', region: 'eastern-europe', us: ['Ukraine'], uk: 'ukraine', terms: ['ukraine', 'ukrainian', 'kyiv'] },
  { name: 'Russia', region: 'eastern-europe', us: ['Russia'], uk: 'russia', terms: ['russia', 'russian', 'moscow'] },
  { name: 'Poland', region: 'eastern-europe', us: ['Poland'], uk: 'poland', terms: ['poland', 'polish', 'warsaw'] },
  { name: 'Lithuania', region: 'eastern-europe', us: ['Lithuania'], uk: 'lithuania', terms: ['lithuania', 'vilnius'] },
  { name: 'Latvia', region: 'eastern-europe', us: ['Latvia'], uk: 'latvia', terms: ['latvia', 'riga'] },
  { name: 'Estonia', region: 'eastern-europe', us: ['Estonia'], uk: 'estonia', terms: ['estonia', 'tallinn'] },
  { name: 'Finland', region: 'eastern-europe', us: ['Finland'], uk: 'finland', terms: ['finland', 'finnish', 'helsinki'] },
  { name: 'Belarus', region: 'eastern-europe', us: ['Belarus'], uk: 'belarus', terms: ['belarus', 'minsk'] },
  { name: 'Romania', region: 'eastern-europe', us: ['Romania'], uk: 'romania', terms: ['romania', 'romanian', 'bucharest'] },
  { name: 'Moldova', region: 'eastern-europe', us: ['Moldova'], uk: 'moldova', terms: ['moldova', 'chisinau', 'transnistria'] },
  // East Asia
  { name: 'China', region: 'east-asia', us: ['China', 'Mainland China'], uk: 'china', terms: ['china', 'chinese', 'beijing'] },
  { name: 'Taiwan', region: 'east-asia', us: ['Taiwan'], uk: 'taiwan', terms: ['taiwan', 'taiwanese', 'taipei'] },
  { name: 'Philippines', region: 'east-asia', us: ['Philippines', 'The Philippines'], uk: 'philippines', terms: ['philippines', 'philippine', 'manila'] },
  { name: 'Japan', region: 'east-asia', us: ['Japan'], uk: 'japan', terms: ['japan', 'japanese', 'tokyo'] },
  { name: 'Vietnam', region: 'east-asia', us: ['Vietnam'], uk: 'vietnam', terms: ['vietnam', 'vietnamese', 'hanoi'] },
  { name: 'South Korea', region: 'east-asia', us: ['South Korea', 'Korea, South', 'Republic of Korea'], uk: 'south-korea', terms: ['south korea', 'seoul'] },
  { name: 'North Korea', region: 'east-asia', us: ['North Korea', 'Korea, North', 'Democratic People'], uk: 'north-korea', terms: ['north korea', 'pyongyang'] },
];

export const US_LEVELS = { 1: 'Exercise normal precautions', 2: 'Exercise increased caution', 3: 'Reconsider travel', 4: 'Do not travel' };
// The FCDO has no numbered levels; we rank what it says, worst first.
export const UK_LEVELS = { 0: 'No travel warning', 1: 'Against all but essential travel to parts', 2: 'Against all travel to parts', 3: 'Against all but essential travel to the whole country', 4: 'Against all travel to the whole country' };
const UK_STATUS = {
  avoid_all_but_essential_travel_to_parts: 1,
  avoid_all_travel_to_parts: 2,
  avoid_all_but_essential_travel_to_whole_country: 3,
  avoid_all_travel_to_whole_country: 4,
};

/** Rough boxes for our regions: [west, south, east, north]. */
export const REGION_BOXES = {
  'middle-east': [32, 12, 63, 40],
  'eastern-europe': [14, 43, 50, 61],
  'east-asia': [100, 4, 146, 46],
};
// Where fires are worth checking: the areas with strike reports (Ukraine and
// western Russia, the Middle East). East Asia has none, and the farmland
// there would only add noise.
export const FIRE_BOXES = {
  'eastern-europe': [22, 44, 50, 58],
  'middle-east': [32, 12, 63, 40],
};

/** The region a point is in, or null. */
export function regionAt(lon, lat, boxes = REGION_BOXES) {
  for (const [id, [w, s, e, n]] of Object.entries(boxes)) if (lon >= w && lon <= e && lat >= s && lat <= n) return id;
  return null;
}

export function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

const iso = (v) => {
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

// ---------------------------------------------------------------- travel advice

/** Which of our countries a US advisory title is about ("Lebanon - Level 4: Do Not Travel"). */
function usCountry(title) {
  const place = String(title || '').split(/\s+-\s+(?:Level|See)/i)[0].trim().toLowerCase();
  if (!place) return null;
  return COUNTRIES.find((c) => c.us.some((u) => place === u.toLowerCase() || place.startsWith(`${u.toLowerCase()} `) || place.startsWith(`${u.toLowerCase()},`)));
}

/**
 * The State Department's advisories (cadataapi.state.gov/api/TravelAdvisories,
 * an array of { Title, Link, Category, Summary, Published, Updated }), for our
 * countries: { [name]: { level, title, url, updated } }. The level is only in the title.
 */
export function parseUsAdvisories(items) {
  const out = {};
  for (const it of Array.isArray(items) ? items : []) {
    const title = String(it.Title || it.title || '').trim();
    const c = usCountry(title);
    const m = title.match(/Level\s+([1-4])/i);
    if (!c || !m) continue;
    // Israel's advisory covers the West Bank and Gaza too.
    for (const name of c.name === 'Israel' && /west bank|gaza/i.test(title) ? ['Israel', 'Palestine'] : [c.name]) {
      const prev = out[name];
      const row = { level: Number(m[1]), title, url: it.Link || it.link || 'https://travel.state.gov/', updated: iso(it.Updated || it.Published) };
      if (!prev || row.level > prev.level) out[name] = row;
    }
  }
  return out;
}

/** The GOV.UK index (/api/content/foreign-travel-advice): { [slug]: { updated, change, url } }. */
export function parseUkIndex(doc) {
  const out = {};
  for (const ch of doc?.links?.children || []) {
    const slug = ch.details?.country?.slug || String(ch.base_path || '').split('/').pop();
    if (!slug) continue;
    out[slug] = { updated: iso(ch.public_updated_at), change: ch.details?.change_description || '', url: ch.web_url || `https://www.gov.uk${ch.base_path}` };
  }
  return out;
}

/** One country's GOV.UK travel advice: its level (UK_LEVELS) from details.alert_status. */
export function ukLevel(doc) {
  const st = doc?.details?.alert_status;
  const list = Array.isArray(st) ? st : st ? [st] : [];
  return list.reduce((m, s) => Math.max(m, UK_STATUS[s] || 0), 0);
}

/**
 * Compare the last advice with the new one. Returns the changes of level
 * (raised or lowered), newest first: { country, by, from, to, at, url, text }.
 * A first sighting (no earlier level) is not a change.
 */
export function adviceChanges(before = {}, after = {}, { now = new Date() } = {}) {
  const out = [];
  for (const [country, a] of Object.entries(after)) {
    for (const by of ['us', 'uk']) {
      const x = before[country]?.[by], y = a[by];
      if (!x || !y || x.level == null || y.level == null || x.level === y.level) continue;
      const raised = y.level > x.level;
      const levels = by === 'us' ? US_LEVELS : UK_LEVELS;
      out.push({
        country,
        by: by.toUpperCase(),
        from: x.level,
        to: y.level,
        raised,
        at: y.updated && Math.abs(Date.parse(y.updated) - now.getTime()) < 3 * 24 * HOUR ? y.updated : now.toISOString(),
        url: y.url,
        text: by === 'us'
          ? `US ${raised ? 'raised' : 'lowered'} ${country} to Level ${y.level}: ${levels[y.level]}`
          : y.level === 0 ? `UK no longer warns against travel to ${country}` : `UK ${raised ? 'raised' : 'lowered'} its warning for ${country}: ${levels[y.level].toLowerCase()}`,
      });
    }
  }
  return out.sort((p, q) => Date.parse(q.at) - Date.parse(p.at));
}

// ------------------------------------------------------------------ earthquakes

/**
 * USGS GeoJSON (earthquake.usgs.gov/earthquakes/feed/v1.0/summary/*.geojson):
 * quakes and blasts in our regions, plus any of magnitude 6.5+ anywhere.
 */
export function parseQuakes(doc, { boxes = REGION_BOXES, minMag = 4.5, bigMag = 6.5 } = {}) {
  const out = [];
  for (const f of doc?.features || []) {
    const p = f.properties || {};
    const [lon, lat, depth] = f.geometry?.coordinates || [];
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || !Number.isFinite(p.mag)) continue;
    const region = regionAt(lon, lat, boxes);
    if ((!region || p.mag < minMag) && p.mag < bigMag) continue;
    out.push({
      id: f.id,
      mag: Math.round(p.mag * 10) / 10,
      place: p.place || '',
      at: new Date(p.time).toISOString(),
      lon: Math.round(lon * 1000) / 1000,
      lat: Math.round(lat * 1000) / 1000,
      depth: Number.isFinite(depth) ? Math.round(depth) : null,
      // "earthquake", "explosion", "nuclear explosion", "quarry blast"…
      type: p.type || 'earthquake',
      alert: p.alert || null, // PAGER: green, yellow, orange, red
      tsunami: Boolean(p.tsunami),
      region,
      url: p.url || '',
    });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// --------------------------------------------------------------------- shipping

// UKMTO incident types that record something done to a ship (not advisories).
const SHIP_ACTS = /attack|hijack|board|explosion|incident|seiz|robbery|piracy|missile|drone|mine|fire/i;

/**
 * UKMTO's incident list (sccd.royalnavy.mod.uk/api/ukmto/all, as used by
 * ukmto.org/recent-incidents): the last `days` of incidents, newest first.
 */
export function parseShipping(items, { days = 30, now = Date.now() } = {}) {
  const out = [];
  for (const x of Array.isArray(items) ? items : []) {
    const lat = Number(x.locationLatitude), lon = Number(x.locationLongitude);
    const at = Date.parse(x.utcDateOfIncident || x.utcDateCreated);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(at) || now - at > days * 24 * HOUR) continue;
    const type = String(x.incidentTypeName || 'Incident').trim();
    const vessel = String(x.vesselType || '').trim();
    out.push({
      id: `ukmto-${x.incidentNumber ?? at}`,
      number: x.incidentNumber ?? null,
      type,
      act: SHIP_ACTS.test(type),
      place: String(x.place || '').trim(),
      vessel: vessel === '.' ? '' : vessel,
      at: new Date(at).toISOString(),
      lat: Math.round(lat * 1000) / 1000,
      lon: Math.round(lon * 1000) / 1000,
      region: regionAt(lon, lat),
      text: String(x.otherDetails || '').replace(/\s+/g, ' ').trim().slice(0, 400),
      url: 'https://www.ukmto.org/recent-incidents',
    });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// Sea areas a shipping story names, with how far from each an incident still counts.
export const SEAS = [
  { name: 'Strait of Hormuz', terms: ['Hormuz'], lon: 56.4, lat: 26.6, km: 250 },
  { name: 'Gulf of Oman', terms: ['Gulf of Oman', 'Fujairah', 'Muscat'], lon: 58, lat: 24.5, km: 350 },
  { name: 'Persian Gulf', terms: ['Persian Gulf', 'Arabian Gulf', 'the Gulf'], lon: 51.5, lat: 27, km: 500 },
  { name: 'Red Sea', terms: ['Red Sea', 'Hodeidah', 'Jeddah', 'Yanbu'], lon: 38.5, lat: 20, km: 900 },
  { name: 'Bab el-Mandeb', terms: ['Bab el-Mandeb', 'Bab al-Mandab', 'Mocha'], lon: 43.3, lat: 12.6, km: 250 },
  { name: 'Gulf of Aden', terms: ['Gulf of Aden', 'Aden'], lon: 48, lat: 12.5, km: 500 },
  { name: 'Arabian Sea', terms: ['Arabian Sea', 'Somalia'], lon: 60, lat: 15, km: 1200 },
];
const SHIP = /\b(ships?|vessels?|tankers?|cargo|freighters?|carriers?|merchant|maritime|shipping|crew|UKMTO|hijack\w*|board(?:ed|ing)|seiz(?:ed|ure)|mines?)\b/i;

// ------------------------------------------------------------------------ fires

/** Read a CSV (quoted fields allowed) into objects keyed by the header row. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; } else if (c === '"') q = false; else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  if (!head) return [];
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i]])));
}

/** FIRMS VIIRS rows (area CSV) -> fire points, low-confidence ones dropped. */
export function parseFires(csv, { satellite = '' } = {}) {
  const out = [];
  for (const r of parseCsv(csv)) {
    const lat = Number(r.latitude), lon = Number(r.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const conf = String(r.confidence || '').toLowerCase();
    if (conf === 'l' || conf === 'low' || (Number.isFinite(Number(conf)) && Number(conf) < 30)) continue;
    const t = String(r.acq_time || '0').padStart(4, '0');
    const at = iso(`${r.acq_date}T${t.slice(0, 2)}:${t.slice(2)}:00Z`);
    if (!at) continue;
    out.push({ lat, lon, at, frp: Number(r.frp) || 0, sat: r.satellite || satellite, night: r.daynight === 'N' });
  }
  return out;
}

/** A 0.1° grid cell, for "this place burns most days" (gas flares, steel works). */
export const cellOf = (p) => `${Math.floor(p.lat * 10)}:${Math.floor(p.lon * 10)}`;

/**
 * Group fire points into one per ~5 km cell and satellite pass (an hour),
 * skipping places that burned on `persistentDays` or more of the days in
 * `history` ({ cell: [YYYY-MM-DD...] }): gas flares and industry, not news.
 */
export function fireClusters(points, { history = {}, persistentDays = 8, today = '' } = {}) {
  const groups = new Map();
  for (const p of points) {
    const days = (history[cellOf(p)] || []).filter((d) => d !== (today || p.at.slice(0, 10)));
    if (days.length >= persistentDays) continue;
    const key = `${Math.round(p.lat * 20)}:${Math.round(p.lon * 20)}:${p.at.slice(0, 13)}`;
    const g = groups.get(key);
    if (!g) groups.set(key, { lat: p.lat, lon: p.lon, at: p.at, frp: p.frp, n: 1, sat: p.sat });
    else {
      g.lat = (g.lat * g.n + p.lat) / (g.n + 1);
      g.lon = (g.lon * g.n + p.lon) / (g.n + 1);
      g.n++;
      g.frp = Math.max(g.frp, p.frp);
      if (p.at < g.at) g.at = p.at;
    }
  }
  return [...groups.values()]
    .map((g) => ({ ...g, lat: Math.round(g.lat * 1000) / 1000, lon: Math.round(g.lon * 1000) / 1000, frp: Math.round(g.frp * 10) / 10, region: regionAt(g.lon, g.lat, FIRE_BOXES) }))
    .sort((a, b) => b.frp - a.frp);
}

/** Add today's fire cells to the history and keep only the last `days` days. */
export function updateFireHistory(history = {}, points = [], { days = 30, now = new Date() } = {}) {
  const cutoff = new Date(now.getTime() - days * 24 * HOUR).toISOString().slice(0, 10);
  const out = {};
  for (const [cell, list] of Object.entries(history)) {
    const keep = list.filter((d) => d >= cutoff);
    if (keep.length) out[cell] = keep;
  }
  for (const p of points) {
    const d = p.at.slice(0, 10);
    if (d < cutoff) continue;
    const list = (out[cellOf(p)] ||= []);
    if (!list.includes(d)) list.push(d);
  }
  return out;
}

// ------------------------------------------------------------------------- UCDP

/** UCDP's country names start with ours ("Yemen (North Yemen)", "Russia (Soviet Union)"). */
function ucdpCountry(name) {
  const n = String(name || '').toLowerCase();
  if (/^israel/.test(n)) return COUNTRIES.find((c) => c.name === 'Israel');
  return COUNTRIES.find((c) => n.startsWith(c.name.toLowerCase()) || (c.name === 'Palestine' && /palestin|gaza|west bank/.test(n)));
}

/**
 * UCDP candidate events (CSV rows) -> deaths per region and month, and per
 * country: { regions: { id: [{ month, best, low, high, events }] }, countries: {...} }.
 * Only events coded with some certainty (code_status "Clear" or no status).
 */
export function ucdpMonthly(rows) {
  const regions = {}, countries = {};
  const add = (map, key, month, r) => {
    const m = ((map[key] ||= {})[month] ||= { month, best: 0, low: 0, high: 0, events: 0 });
    m.best += Number(r.best) || 0;
    m.low += Number(r.low) || 0;
    m.high += Number(r.high) || 0;
    m.events++;
  };
  for (const r of rows) {
    const status = String(r.code_status || '').toLowerCase();
    if (status && status !== 'clear') continue;
    const c = ucdpCountry(r.country);
    const month = String(r.date_start || '').slice(0, 7);
    if (!c || !/^\d{4}-\d{2}$/.test(month)) continue;
    add(regions, c.region, month, r);
    add(countries, c.name, month, r);
  }
  const sorted = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, Object.values(v).sort((a, b) => a.month.localeCompare(b.month))]));
  return { regions: sorted(regions), countries: sorted(countries) };
}

// --------------------------------------------------------------- story matching

const STRIKE = /\b(strikes?|struck|drones?|missiles?|explosions?|blasts?|fires?|ablaze|burn(?:s|ing|ed)?|attack(?:s|ed)?|hit|shelling|bomb(?:s|ed|ing)?|refinery|depot)\b/i;
const BLAST = /\b(explosions?|blasts?|nuclear test|earthquake|tremor|seismic)\b/i;

// Places worth a fire check that aren't map spots: refineries, ports, bases.
export const FIRE_PLACES = [
  { name: 'Tehran', lon: 51.39, lat: 35.69 }, { name: 'Bandar Abbas', lon: 56.27, lat: 27.18 }, { name: 'Kharg Island', lon: 50.32, lat: 29.24 },
  { name: 'Abadan', lon: 48.3, lat: 30.34 }, { name: 'Asaluyeh', lon: 52.61, lat: 27.48 }, { name: 'Bushehr', lon: 50.84, lat: 28.97 },
  { name: 'Beirut', lon: 35.5, lat: 33.89 }, { name: 'Haifa', lon: 34.99, lat: 32.79 }, { name: 'Tel Aviv', lon: 34.78, lat: 32.08 },
  { name: 'Hodeidah', lon: 42.95, lat: 14.8 }, { name: 'Sanaa', lon: 44.21, lat: 15.35 }, { name: 'Baghdad', lon: 44.37, lat: 33.31 },
  { name: 'Novorossiysk', lon: 37.77, lat: 44.72 }, { name: 'Volgograd', lon: 44.52, lat: 48.71 }, { name: 'Samara', lon: 50.15, lat: 53.2 },
  { name: 'Syzran', lon: 48.47, lat: 53.16 }, { name: 'Kstovo', lon: 44.2, lat: 56.15 }, { name: 'Ust-Luga', lon: 28.4, lat: 59.68 },
  { name: 'Primorsk', lon: 28.61, lat: 60.36 }, { name: 'Engels', lon: 46.12, lat: 51.48 }, { name: 'Krasnodar', lon: 38.98, lat: 45.04 },
  { name: 'Afipsky', lon: 38.84, lat: 44.9 }, { name: 'Sevastopol', lon: 33.52, lat: 44.6 }, { name: 'Taganrog', lon: 38.9, lat: 47.22 },
  { name: 'Rostov', lon: 39.72, lat: 47.24, terms: ['rostov'] }, { name: 'Orel', lon: 36.06, lat: 52.97, terms: ['orel', 'oryol'] },
  { name: 'Kherson', lon: 32.62, lat: 46.64 }, { name: 'Mykolaiv', lon: 31.99, lat: 46.97 }, { name: 'Poltava', lon: 34.55, lat: 49.59 },
];

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A gazetteer of named places with coordinates, tested against text. */
export function makeGazetteer(places) {
  const seen = new Set();
  return places.filter((p) => Number.isFinite(p.lon) && Number.isFinite(p.lat) && !seen.has(p.name) && seen.add(p.name)).map((p) => ({
    name: p.name,
    lon: p.lon,
    lat: p.lat,
    re: new RegExp(`\\b(?:${(p.terms || [p.name]).map((t) => escRe(String(t))).join('|')})\\b`, 'i'),
  }));
}

/** The map spots in a hierarchy (src/hierarchy.js) plus FIRE_PLACES. */
export function gazetteerFrom(hierarchy) {
  const spots = [];
  for (const n of hierarchy?.nodes?.values?.() || []) for (const s of n.spots || []) spots.push({ name: s.name, lon: s.lon, lat: s.lat });
  return makeGazetteer([...FIRE_PLACES, ...spots]);
}

const countriesIn = (text) => {
  const t = ` ${String(text || '').toLowerCase()} `;
  return COUNTRIES.filter((c) => c.terms.some((w) => new RegExp(`\\b${escRe(w)}\\b`).test(t)));
};

const agoText = (ms) => {
  const h = Math.round(ms / HOUR);
  return Math.abs(h) < 1 ? 'within an hour of' : `${Math.abs(h)} h ${ms >= 0 ? 'after' : 'before'}`;
};

/**
 * What the free event data says about one story ({ text, firstSeen,
 * lastSeen, status }): a list of evidence items, and its status after them.
 *
 *   fire     a satellite saw a fire within 15 km of a place the story names,
 *            from 3 h before its first report to 24 h after (strike stories only)
 *   quake    USGS recorded a quake or blast within 150 km, 12 h either side
 *            (stories about explosions, blasts or a nuclear test)
 *   ship     UKMTO recorded an incident at sea within 12 h either side, in a
 *            sea area the story names (stories about ships or shipping)
 *   advice   the US or UK changed travel advice for a country the story names,
 *            within 12 h of its first report (not every story on that country for days)
 *
 * A side's claim with a fire at the place becomes "reported", never confirmed.
 */
export function evidenceFor(story, events, gazetteer = []) {
  const out = [];
  if (!events || !story) return { evidence: out, status: story?.status };
  const text = String(story.text || '');
  const t0 = Date.parse(story.firstSeen);
  if (!Number.isFinite(t0)) return { evidence: out, status: story.status };
  const named = STRIKE.test(text) || BLAST.test(text) ? gazetteer.filter((g) => g.re.test(text)) : [];
  if (STRIKE.test(text) && events.fires?.length) {
    for (const g of named) {
      const hits = events.fires.filter((f) => {
        const t = Date.parse(f.at);
        return t >= t0 - 3 * HOUR && t <= t0 + 24 * HOUR && distanceKm(g, f) <= 15;
      });
      if (!hits.length) continue;
      const f = hits.sort((a, b) => b.frp - a.frp)[0];
      out.push({ kind: 'fire', place: g.name, at: f.at, lon: f.lon, lat: f.lat, frp: f.frp, n: hits.reduce((s, x) => s + x.n, 0), text: `NASA satellites saw a fire near ${g.name} ${agoText(Date.parse(f.at) - t0)} the first report`, source: 'NASA FIRMS', url: `https://firms.modaps.eosdis.nasa.gov/map/#d:24hrs;@${f.lon},${f.lat},11z` });
      break;
    }
  }
  if (BLAST.test(text) && events.quakes?.length) {
    const near = (q) => Math.abs(Date.parse(q.at) - t0) <= 12 * HOUR && (named.some((g) => distanceKm(g, q) <= 150) || countriesIn(text).some((c) => q.region === c.region && new RegExp(`\\b${escRe(c.name)}\\b`, 'i').test(q.place)));
    const q = events.quakes.find(near);
    if (q) {
      const what = /nuclear/i.test(q.type) ? 'a nuclear explosion' : /explosion|blast/i.test(q.type) ? `an explosion (${q.type})` : 'an earthquake';
      out.push({ kind: 'quake', at: q.at, lon: q.lon, lat: q.lat, mag: q.mag, type: q.type, text: `USGS recorded ${what} of magnitude ${q.mag}, ${q.place}${q.depth != null ? `, ${q.depth} km deep` : ''}`, source: 'USGS', url: q.url });
    }
  }
  if (SHIP.test(text) && events.shipping?.length) {
    const seas = SEAS.filter((sea) => sea.terms.some((t) => new RegExp(`\\b${escRe(t)}\\b`, 'i').test(text)));
    const near = (x) => Math.abs(Date.parse(x.at) - t0) <= 12 * HOUR && seas.some((sea) => distanceKm(sea, x) <= sea.km);
    const x = events.shipping.filter(near).sort((a, b) => b.act - a.act || Math.abs(Date.parse(a.at) - t0) - Math.abs(Date.parse(b.at) - t0))[0];
    if (x) out.push({ kind: 'ship', at: x.at, lon: x.lon, lat: x.lat, act: x.act, text: `UKMTO recorded ${/^[aeiou]/i.test(x.type) ? 'an' : 'a'} ${x.type.toLowerCase()}${x.vessel ? ` involving a ${x.vessel.toLowerCase()}` : ''}${x.place ? `, ${x.place}` : ''}, ${agoText(Date.parse(x.at) - t0)} the first report`, source: 'UKMTO, Open Government Licence v3.0', url: x.url });
  }
  if (events.changes?.length) {
    const names = new Set(countriesIn(text).map((c) => c.name));
    for (const ch of events.changes) {
      const t = Date.parse(ch.at);
      if (names.has(ch.country) && Math.abs(t - t0) <= 12 * HOUR) out.push({ kind: 'advice', at: ch.at, text: ch.text, source: ch.by === 'US' ? 'U.S. Department of State' : 'UK Foreign Office', url: ch.url, raised: ch.raised });
    }
  }
  // A fire, or UKMTO recording an attack on a ship, makes a side's claim "reported", never confirmed.
  const status = story.status === 'claimed' && out.some((e) => e.kind === 'fire' || (e.kind === 'ship' && e.act)) ? 'reported' : story.status;
  return { evidence: out, status };
}

/** Travel advice changes for a region's countries in the last `hours`. */
export function recentChanges(events, region, { hours = 48, now = Date.now() } = {}) {
  const names = new Set(COUNTRIES.filter((c) => c.region === region).map((c) => c.name));
  return (events?.changes || []).filter((ch) => names.has(ch.country) && now - Date.parse(ch.at) <= hours * HOUR);
}
