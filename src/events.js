// Free event data (28 Nov 2026): measurements and official acts that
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
//   Internet        IODA (Georgia Tech, free public API): how many of a
//                   country's networks answer pings, against its last week.
//                   A sudden fall is a blackout or a big cut (2 Dec 2026,
//                   from the OSIRIS review).
//   Flights         adsb.lol (ODbL 1.0): planes seen over a country each
//                   hour, against the same hour on other days. An emptied sky
//                   is a closed airspace. No coverage over Iran, Iraq, Russia.
//   Ship transits   IMF PortWatch (IMF data terms: free reuse with credit):
//                   ships a day through Hormuz, Bab el-Mandeb, Suez and other
//                   straits, about 3 days behind, against a year earlier.
//   Airspace        EASA Conflict Zone Information Bulletins (EU Aviation
//   warnings        Safety Agency; reproduction allowed with the source
//                   acknowledged): the countries whose airspace the EU warns
//                   airlines about. A new or withdrawn bulletin is a change,
//                   like travel advice (3 Dec 2026, weekly source discovery).
//   PLA around      Taiwan's Ministry of National Defense (Air Force
//   Taiwan          Command HQ RSS, a government press release; credited):
//                   each day's count of Chinese military aircraft, navy
//                   ships and official ships around Taiwan, against the last
//                   30 days (7 Dec 2026, weekly source discovery).
//   Near Japan      Japan's Joint Staff press releases (mod.go.jp/js/press,
//                   a government press release; credited): each report of
//                   Chinese or Russian navy ships, military aircraft or
//                   drones near Japan (15 Dec 2026, weekly source discovery).
//   Presidential    The Federal Register API (US government work, public
//   documents       domain): executive orders, proclamations and memoranda
//                   with their signing date (15 Dec 2026).
//   Commons votes   The House of Commons' open data (ourcommons.ca votes XML,
//   and bills       parl.ca LEGISinfo bills JSON): recorded votes and each
//                   bill's latest stage (15 Dec 2026).
//   Senate votes    The US Senate's roll-call vote lists (senate.gov LIS XML,
//                   US government work, public domain): each recorded vote
//                   with its bill or nomination, result and tally
//                   (21 Dec 2026, weekly source discovery).
//   Air raid        alerts.in.ua (volunteer-run, official sources; free token,
//   alerts          our server proxies it): when each Ukrainian oblast had an
//                   air raid alert. Read every 3 minutes by the worker.
//
// Parsing and matching only, so the same code runs on the server
// (server/events.js writes events.json) and in the pages, with no network.

const KM = 6371;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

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
  // Latin America and the Caribbean (15 Dec 2026)
  { name: 'Venezuela', region: 'latin-america', us: ['Venezuela'], uk: 'venezuela', terms: ['venezuela', 'venezuelan', 'caracas'] },
  { name: 'Cuba', region: 'latin-america', us: ['Cuba'], uk: 'cuba', terms: ['cuba', 'cuban', 'havana'] },
  { name: 'Haiti', region: 'latin-america', us: ['Haiti'], uk: 'haiti', terms: ['haiti', 'haitian', 'port-au-prince'] },
  { name: 'Mexico', region: 'latin-america', us: ['Mexico'], uk: 'mexico', terms: ['mexico', 'mexican', 'mexico city'] },
  { name: 'Colombia', region: 'latin-america', us: ['Colombia'], uk: 'colombia', terms: ['colombia', 'colombian', 'bogota', 'bogotá'] },
];

// ISO codes (IODA) and a point near the capital for map badges.
const COUNTRY_GEO = {
  Iran: ['IR', 51.39, 35.69], Israel: ['IL', 34.78, 32.08], Palestine: ['PS', 34.45, 31.5], Lebanon: ['LB', 35.5, 33.89], Iraq: ['IQ', 44.37, 33.31],
  Syria: ['SY', 36.29, 33.51], Yemen: ['YE', 44.21, 15.35], Bahrain: ['BH', 50.58, 26.22], Kuwait: ['KW', 47.98, 29.37], Qatar: ['QA', 51.53, 25.29],
  'United Arab Emirates': ['AE', 54.37, 24.45], 'Saudi Arabia': ['SA', 46.72, 24.69], Jordan: ['JO', 35.93, 31.95], Oman: ['OM', 58.41, 23.59],
  Ukraine: ['UA', 30.52, 50.45], Russia: ['RU', 37.62, 55.75], Poland: ['PL', 21.01, 52.23], Lithuania: ['LT', 25.28, 54.69], Latvia: ['LV', 24.11, 56.95],
  Estonia: ['EE', 24.75, 59.44], Finland: ['FI', 24.94, 60.17], Belarus: ['BY', 27.56, 53.9], Romania: ['RO', 26.1, 44.43], Moldova: ['MD', 28.86, 47.01],
  China: ['CN', 116.4, 39.9], Taiwan: ['TW', 121.56, 25.04], Philippines: ['PH', 120.98, 14.6], Japan: ['JP', 139.69, 35.69], Vietnam: ['VN', 105.85, 21.03],
  'South Korea': ['KR', 126.98, 37.57], 'North Korea': ['KP', 125.75, 39.02],
  Venezuela: ['VE', -66.9, 10.5], Cuba: ['CU', -82.37, 23.11], Haiti: ['HT', -72.34, 18.54], Mexico: ['MX', -99.13, 19.43], Colombia: ['CO', -74.07, 4.71],
};
for (const c of COUNTRIES) {
  const g = COUNTRY_GEO[c.name];
  if (g) [c.iso, c.lon, c.lat] = g;
}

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
  'latin-america': [-118, -5, -58, 33],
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

// ----------------------------------------------------------- internet (IODA)

// Signals we read: networks answering pings (active probing), and networks
// announced in BGP routing. Google traffic swings with the time of day, so
// it is left out.
export const IODA_SIGNALS = { 'ping-slash24': 0.2, bgp: 0.1 };
const median = (xs) => {
  const v = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/**
 * One country's IODA signals (api /v2/signals/raw/country/<ISO>, a week): for
 * each signal, its usual level (median over the week, leaving out the last
 * 2 hours), its level now (median of the last 3 readings) and the drop.
 * `since` is when the signal last went below the drop threshold.
 */
export function parseIoda(doc, { now = Date.now() } = {}) {
  const out = {};
  for (const x of (doc?.data || []).flat()) {
    const thr = IODA_SIGNALS[x?.datasource];
    if (thr == null || !Array.isArray(x.values) || !x.step) continue;
    const pts = x.values.map((v, i) => ({ t: (x.from + i * x.step) * 1000, v: typeof v === 'number' ? v : null })).filter((p) => p.v != null && p.t <= now);
    if (pts.length < 12) continue;
    const usual = median(pts.filter((p) => p.t < now - 2 * HOUR).map((p) => p.v));
    const last = pts.slice(-3);
    const cur = median(last.map((p) => p.v));
    if (!usual || cur == null || now - last.at(-1).t > 3 * HOUR) continue;
    const drop = Math.max(0, 1 - cur / usual);
    let since = null;
    if (drop >= thr) {
      let i = pts.length - 1;
      while (i > 0 && pts[i - 1].v < usual * (1 - thr)) i--;
      since = new Date(pts[i].t).toISOString();
    }
    out[x.datasource] = { usual: Math.round(usual), now: Math.round(cur), drop: Math.round(drop * 100) / 100, at: new Date(last.at(-1).t).toISOString(), since };
  }
  return out;
}

/** Is a country's internet down? The worst signal past its threshold, or null. */
export function outageOf(signals) {
  let worst = null;
  for (const [k, sig] of Object.entries(signals || {})) {
    // Tiny networks swing too much to read (a handful of answering blocks).
    if (k === 'ping-slash24' && sig.usual < 50) continue;
    if (sig.drop >= IODA_SIGNALS[k] && (!worst || sig.drop > worst.drop)) worst = { signal: k, ...sig };
  }
  return worst;
}

/**
 * Keep a list of outages: one per country while it lasts. `current` maps a
 * country name to outageOf(...) or null. Closed outages stay 7 days.
 */
export function updateOutages(list = [], current = {}, { now = new Date() } = {}) {
  const out = list.filter((o) => !o.end || now - Date.parse(o.end) < 7 * 24 * HOUR).map((o) => ({ ...o }));
  for (const c of COUNTRIES) {
    if (!(c.name in current)) continue;
    const cur = current[c.name];
    const open = out.find((o) => o.country === c.name && !o.end);
    if (cur) {
      const pct = Math.round(cur.drop * 100);
      if (open) Object.assign(open, { pct, worst: Math.max(open.worst, pct), signal: cur.signal, at: now.toISOString() });
      else out.unshift({ country: c.name, iso: c.iso, region: c.region, lon: c.lon, lat: c.lat, start: cur.since || now.toISOString(), end: null, pct, worst: pct, signal: cur.signal, at: now.toISOString() });
    } else if (open) open.end = now.toISOString();
  }
  return out;
}

// -------------------------------------------------------------- flights (adsb.lol)

// Where adsb.lol's receivers see planes (checked 2 Dec 2026): none over Iran,
// Iraq or Russia, and Ukraine's sky is closed. Radius in nautical miles (max 250).
export const AIR_POINTS = [
  { country: 'Israel', lat: 32.0, lon: 34.9, nm: 80 },
  { country: 'Lebanon', lat: 33.85, lon: 35.85, nm: 60 },
  { country: 'Jordan', lat: 31.6, lon: 36.3, nm: 100 },
  { country: 'United Arab Emirates', lat: 24.6, lon: 54.8, nm: 120 },
  { country: 'Qatar', lat: 25.6, lon: 51.0, nm: 80 },
  { country: 'Kuwait', lat: 29.3, lon: 47.8, nm: 60 },
  { country: 'Poland', lat: 52.1, lon: 19.4, nm: 200 },
  { country: 'Lithuania', lat: 55.2, lon: 24.0, nm: 100 },
  { country: 'Latvia', lat: 56.9, lon: 24.6, nm: 80 },
  { country: 'Estonia', lat: 58.8, lon: 25.5, nm: 80 },
  { country: 'Finland', lat: 61.5, lon: 25.5, nm: 150 },
  { country: 'Romania', lat: 45.6, lon: 25.0, nm: 150 },
  { country: 'Moldova', lat: 47.0, lon: 28.8, nm: 60 },
  { country: 'Taiwan', lat: 23.8, lon: 121.0, nm: 120 },
  { country: 'South Korea', lat: 36.5, lon: 127.8, nm: 120 },
];

/** Planes in the air in an adsb.lol answer ({ ac: [...] }), seen in the last minute. */
export function countAircraft(doc) {
  return (doc?.ac || []).filter((a) => a.alt_baro !== 'ground' && (a.seen == null || a.seen < 60)).length;
}

/** Military aircraft (adsb.lol /v2/mil) per region box. */
export function militaryByRegion(doc, boxes = REGION_BOXES) {
  const out = Object.fromEntries(Object.keys(boxes).map((k) => [k, 0]));
  for (const a of doc?.ac || []) {
    if (a.alt_baro === 'ground' || !Number.isFinite(a.lat) || !Number.isFinite(a.lon)) continue;
    const r = regionAt(a.lon, a.lat, boxes);
    if (r) out[r]++;
  }
  return out;
}

/**
 * The usual number of planes over a point at this hour: the median of the
 * readings within an hour of the same time of day on earlier days (at least
 * 3), or null.
 */
export function usualAir(history = [], now = new Date()) {
  const h = now.getUTCHours();
  const same = history.filter((x) => now - Date.parse(x.at) > 20 * HOUR && Math.min(Math.abs(new Date(x.at).getUTCHours() - h), 24 - Math.abs(new Date(x.at).getUTCHours() - h)) <= 1).map((x) => x.n);
  return same.length >= 3 ? median(same) : null;
}

/** An emptied sky: few planes where there are usually many. */
export const airEmpty = (n, usual) => usual != null && usual >= 12 && n <= usual * 0.35;

/** Like updateOutages, for emptied skies. `current` maps a country to { n, usual }. */
export function updateAirspace(list = [], current = {}, { now = new Date() } = {}) {
  const out = list.filter((o) => !o.end || now - Date.parse(o.end) < 7 * 24 * HOUR).map((o) => ({ ...o }));
  for (const [country, { n, usual }] of Object.entries(current)) {
    const open = out.find((o) => o.country === country && !o.end);
    const c = COUNTRIES.find((x) => x.name === country);
    const p = AIR_POINTS.find((x) => x.country === country);
    if (airEmpty(n, usual)) {
      if (open) Object.assign(open, { n, usual, low: Math.min(open.low, n), at: now.toISOString() });
      else out.unshift({ country, region: c?.region || null, lon: p?.lon ?? c?.lon, lat: p?.lat ?? c?.lat, start: now.toISOString(), end: null, n, usual, low: n, at: now.toISOString() });
    } else if (open && usual != null && n > usual * 0.5) open.end = now.toISOString();
  }
  return out;
}

// ------------------------------------------------------ ship transits (PortWatch)

// IMF PortWatch chokepoints we follow (portid in its Daily_Chokepoints_Data).
export const CHOKEPOINTS = [
  { id: 'chokepoint6', name: 'Strait of Hormuz', short: 'Hormuz', region: 'middle-east', lon: 56.4, lat: 26.6, terms: ['Hormuz'] },
  { id: 'chokepoint4', name: 'Bab el-Mandeb', short: 'Bab el-Mandeb', region: 'middle-east', lon: 43.3, lat: 12.6, terms: ['Bab el-Mandeb', 'Bab al-Mandab', 'Red Sea'] },
  { id: 'chokepoint1', name: 'Suez Canal', short: 'Suez', region: 'middle-east', lon: 32.35, lat: 30.6, terms: ['Suez'] },
  { id: 'chokepoint3', name: 'Bosporus', short: 'Bosporus', region: 'eastern-europe', lon: 29.05, lat: 41.1, terms: ['Bosporus', 'Bosphorus', 'Turkish Straits'] },
  { id: 'chokepoint28', name: 'Kerch Strait', short: 'Kerch', region: 'eastern-europe', lon: 36.6, lat: 45.3, terms: ['Kerch'] },
  { id: 'chokepoint11', name: 'Taiwan Strait', short: 'Taiwan Strait', region: 'east-asia', lon: 119.8, lat: 24.3, terms: ['Taiwan Strait'] },
  { id: 'chokepoint14', name: 'Luzon Strait', short: 'Luzon', region: 'east-asia', lon: 121.3, lat: 20.6, terms: ['Luzon Strait', 'Bashi Channel'] },
];

/**
 * PortWatch rows ({ attributes: { portid, date, n_total, n_tanker } }) for the
 * last weeks and the same week a year earlier, into one line per chokepoint:
 * ships a day over the latest 7 days, the same 7 days a year before, and the
 * 28 days before the latest week.
 */
export function chokepointStats(recent = [], yearAgo = []) {
  const rows = (fs) => (fs || []).map((f) => f.attributes || f).filter((a) => a && a.portid && a.date);
  const avg = (xs, k = 'n_total') => (xs.length ? Math.round((xs.reduce((s, x) => s + (Number(x[k]) || 0), 0) / xs.length) * 10) / 10 : null);
  const r = rows(recent), y = rows(yearAgo);
  const out = {};
  for (const c of CHOKEPOINTS) {
    let mine = r.filter((a) => a.portid === c.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!mine.length) continue;
    // PortWatch's newest day is sometimes only partly filled (Bosporus 29 Nov 2026: 1 ship against ~50).
    // Drop it when it is under a quarter of the median of the 7 days before it.
    const prev = mine.slice(1, 8).map((a) => Number(a.n_total) || 0).sort((a, b) => a - b);
    const med = prev.length >= 5 ? prev[Math.floor(prev.length / 2)] : null;
    if (med != null && med >= 8 && (Number(mine[0].n_total) || 0) < med * 0.25) mine = mine.slice(1);
    const latest = String(mine[0].date).slice(0, 10);
    const week = mine.slice(0, 7), before = mine.slice(7, 35);
    const ya = y.filter((a) => a.portid === c.id);
    const perDay = avg(week), year = avg(ya);
    out[c.id] = {
      name: c.name, short: c.short, region: c.region, lon: c.lon, lat: c.lat, latest,
      perDay, tankers: avg(week, 'n_tanker'), yearAgo: year, before: avg(before),
      change: year ? Math.round((perDay / year - 1) * 100) : null,
    };
  }
  return out;
}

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

// ------------------------------------------------------------ EASA airspace

const EASA_NAMES = { "Democratic People's Republic of Korea": 'North Korea', 'Republic of Korea': 'South Korea', 'Russian Federation': 'Russia', UAE: 'United Arab Emirates' };
const unHtml = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * EASA's conflict zone list (easa.europa.eu/en/domains/air-operations/czibs,
 * "Download JSON"): every bulletin, active or withdrawn, with our country
 * names for the countries it covers.
 * @returns {{ id: string, name: string, active: boolean, countries: string[], issued: string|null, updated: string|null, validUntil: string, url: string }[]}
 */
export function parseCzibs(doc) {
  const known = new Set(COUNTRIES.map((c) => c.name));
  const out = [];
  for (const z of doc?.conflict_zones || []) {
    const id = String(z.Nid || '').trim();
    if (!/^\d+$/.test(id)) continue;
    const countries = unHtml(z.country).split(/\s*,\s*/).map((c) => EASA_NAMES[c] || c).filter((c) => known.has(c));
    const upd = String(z.updated || '').match(/datetime="([^"]+)"/)?.[1] || unHtml(z.updated);
    const iso = (v) => { const t = Date.parse(v); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
    out.push({ id, name: unHtml(z.name), active: /^active$/i.test(String(z.status || '').trim()), countries, issued: iso(z.issued_date), updated: iso(upd), validUntil: unHtml(z.valid_until_date), url: `https://www.easa.europa.eu/en/node/${id}` });
  }
  return out;
}

/**
 * New and withdrawn bulletins since the last list, as travel-advice-style
 * changes ({ country, by: 'EASA', raised, at, url, text }), one per country.
 * Revisions of a bulletin that stays active are not changes (EASA renews them
 * all every few months). The first list (no earlier one) gives none.
 */
export function czibChanges(before, after, { now = new Date() } = {}) {
  if (!before?.length) return [];
  const old = new Map(before.map((z) => [z.id, z]));
  const out = [];
  for (const z of after) {
    const was = old.get(z.id);
    const opened = z.active && !was?.active, closed = !z.active && was?.active;
    if (!opened && !closed) continue;
    const at = z.updated && Math.abs(Date.parse(z.updated) - now.getTime()) < 3 * 24 * HOUR ? z.updated : now.toISOString();
    for (const country of z.countries) {
      out.push({ country, by: 'EASA', raised: opened, at, url: z.url, text: opened ? `EU aviation safety agency warned airlines about ${country}'s airspace` : `EU aviation safety agency withdrew its warning on ${country}'s airspace` });
    }
  }
  return out;
}

/** Countries with an active EASA bulletin: { country: url }. */
export const czibActive = (list = []) => Object.fromEntries(list.filter((z) => z.active).flatMap((z) => z.countries.map((c) => [c, z.url])));

// ------------------------------------------------------------ Ukraine air raid alerts

/** Oblasts by alerts.in.ua location uid, with words that name them in English text. */
export const UA_OBLASTS = {
  3: ['Khmelnytskyi Oblast', ['khmelnytskyi']], 4: ['Vinnytsia Oblast', ['vinnytsia']], 5: ['Rivne Oblast', ['rivne']], 8: ['Volyn Oblast', ['volyn', 'lutsk']],
  9: ['Dnipropetrovsk Oblast', ['dnipropetrovsk', 'dnipro', 'kryvyi rih', 'nikopol', 'pavlohrad']], 10: ['Zhytomyr Oblast', ['zhytomyr']], 11: ['Zakarpattia Oblast', ['zakarpattia', 'uzhhorod']],
  12: ['Zaporizhzhia Oblast', ['zaporizhzhia', 'zaporizhia']], 13: ['Ivano-Frankivsk Oblast', ['ivano-frankivsk', 'burshtyn']], 14: ['Kyiv Oblast', ['kyiv oblast', 'kyiv region', 'bila tserkva', 'brovary', 'boryspil']],
  15: ['Kirovohrad Oblast', ['kirovohrad', 'kropyvnytskyi']], 16: ['Luhansk Oblast', ['luhansk']], 17: ['Mykolaiv Oblast', ['mykolaiv']], 18: ['Odesa Oblast', ['odesa', 'odessa', 'izmail', 'chornomorsk']],
  19: ['Poltava Oblast', ['poltava', 'kremenchuk']], 20: ['Sumy Oblast', ['sumy', 'shostka', 'okhtyrka']], 21: ['Ternopil Oblast', ['ternopil']], 22: ['Kharkiv Oblast', ['kharkiv', 'kupiansk', 'izium', 'chuhuiv']],
  23: ['Kherson Oblast', ['kherson']], 24: ['Cherkasy Oblast', ['cherkasy']], 25: ['Chernihiv Oblast', ['chernihiv']], 26: ['Chernivtsi Oblast', ['chernivtsi']], 27: ['Lviv Oblast', ['lviv']],
  28: ['Donetsk Oblast', ['donetsk', 'kramatorsk', 'sloviansk', 'pokrovsk', 'kostiantynivka']], 29: ['Crimea', ['crimea']], 30: ['Sevastopol', ['sevastopol']], 31: ['Kyiv City', ['kyiv']],
};

/**
 * alerts.in.ua /v1/alerts/active.json: the oblasts with an alert now, one row
 * each: { uid, name, start, whole (the whole oblast, not only some districts), types }.
 */
export function parseUaAlerts(doc) {
  const by = new Map();
  for (const a of doc?.alerts || []) {
    const uid = Number(a.location_oblast_uid || (a.location_type === 'oblast' ? a.location_uid : 0));
    if (!UA_OBLASTS[uid] || a.finished_at) continue;
    const start = Date.parse(a.started_at);
    if (!Number.isFinite(start)) continue;
    const row = by.get(uid) || { uid, name: UA_OBLASTS[uid][0], start: new Date(start).toISOString(), whole: false, types: [] };
    if (start < Date.parse(row.start)) row.start = new Date(start).toISOString();
    if (a.location_type === 'oblast' || String(a.location_uid) === String(uid)) row.whole = true;
    if (a.alert_type && !row.types.includes(a.alert_type)) row.types.push(a.alert_type);
    by.set(uid, row);
  }
  return [...by.values()].sort((p, q) => p.uid - q.uid);
}

/**
 * Keep alert episodes per oblast ({ uid, name, start, end, whole, types }):
 * one opens when an oblast first shows an alert and closes (end = now) when a
 * later read no longer has it. Closed ones are kept `hours` after they end.
 */
export function updateUaAlerts(list = [], current = [], { now = new Date(), hours = 48 } = {}) {
  const live = new Map(current.map((c) => [c.uid, c]));
  const out = [];
  for (const e of list) {
    if (e.end) {
      if (now - Date.parse(e.end) <= hours * HOUR) out.push(e);
      continue;
    }
    const c = live.get(e.uid);
    if (c) {
      out.push({ ...e, whole: e.whole || c.whole, types: [...new Set([...(e.types || []), ...c.types])] });
      live.delete(e.uid);
    } else out.push({ ...e, end: now.toISOString() });
  }
  for (const c of live.values()) out.push({ ...c, end: null });
  return out.sort((p, q) => Date.parse(q.start) - Date.parse(p.start));
}

// ------------------------------------------------------- PLA around Taiwan (MND)

const unTag = (x) => String(x || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * The daily "PLA activities in the waters and airspace around Taiwan" items
 * of the Taiwan Air Force's English RSS (air.mnd.gov.tw/EN/WebInfo/RSS.aspx):
 * "3 sorties of PLA aircraft, 6 PLAN ships and 2 official ships operating
 * around Taiwan were detected as of 6 a.m. (UTC+8) today." Other items are
 * skipped. Counts cover the 24 hours to 6 a.m. Taiwan time on `date`.
 * @returns {{ date: string, aircraft: number, ships: number, official: number, crossed: number|null, balloons: number }[]} newest first
 */
export function parsePlaReports(xml) {
  const out = new Map();
  for (const [, b] of String(xml || '').matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const get = (n) => unTag(b.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i'))?.[1]);
    const title = get('title');
    if (!/PLA activities/i.test(title)) continue;
    const text = `${title} ${get('description')}`;
    const aircraft = text.match(/(\d+)\s+sorties?\s+of\s+PLA\s+aircraft/i);
    const ships = text.match(/(\d+)\s+PLAN\s+(?:ships|vessels)/i);
    if (!aircraft && !ships) continue;
    // The date: pubDate "2026-12-07 00:00", else the title's "Dec. 7 2026".
    let date = get('pubDate').match(/(\d{4})-(\d\d)-(\d\d)/)?.slice(1, 4).join('-');
    if (!date) {
      const m = title.match(/\b([A-Z][a-z]{2})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
      const mon = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
      if (mon >= 0) date = `${m[3]}-${String(mon + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    }
    if (!date) continue;
    const num = (re) => Number(text.match(re)?.[1] || 0);
    const crossed = text.match(/(\d+)\s+(?:out\s+)?of\s+(?:the\s+)?\d+\s+sorties?\s+(?:crossed|entered)/i);
    out.set(date, {
      date,
      aircraft: Number(aircraft?.[1] || 0),
      ships: Number(ships?.[1] || 0),
      official: num(/(\d+)\s+official\s+ships?/i),
      crossed: crossed ? Number(crossed[1]) : null,
      balloons: num(/(\d+)\s+(?:PRC\s+)?balloons?/i),
    });
  }
  return [...out.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Days kept so far plus a new read, newest first, at most `keep` days. */
export function mergePlaDays(before = [], fresh = [], keep = 60) {
  const by = new Map(before.map((d) => [d.date, d]));
  for (const d of fresh) by.set(d.date, d);
  return [...by.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, keep);
}


/**
 * For events.json: the latest day, the usual (median of the 30 days before
 * it) and the last 30 days, or null with no days yet.
 */
export function plaSummary(days = []) {
  if (!days.length) return null;
  const [latest, ...rest] = days;
  const before = rest.slice(0, 30);
  return {
    latest,
    usual: before.length >= 7 ? { aircraft: median(before.map((d) => d.aircraft)), ships: median(before.map((d) => d.ships)) } : null,
    days: days.slice(0, 30).map(({ date, aircraft, ships }) => ({ date, aircraft, ships })),
  };
}

// ------------------------------------------- Chinese and Russian forces near Japan

/**
 * Japan's Joint Staff press list (mod.go.jp/js/press/, Japanese). Each report
 * is a link to a PDF named p<YYYYMMDD>_<NN>.pdf whose title uses fixed phrases:
 * 中国海軍艦艇の動向について (Chinese navy ships), 中国軍機の動向について
 * (Chinese military aircraft), ロシア… (Russian), 無人機 (drones). We count
 * the reports by who and what, with the Latin type names in the brackets
 * (Y-9, H-6, TB-001); nothing is translated.
 * @returns {{ date: string, who: 'China'|'Russia', what: 'ships'|'aircraft'|'drones', types: string, url: string }[]} newest first
 */
export function parseJapanReports(html, base = 'https://www.mod.go.jp/js/press/') {
  const out = new Map();
  for (const [, href, inner] of String(html || '').matchAll(/<a\s[^>]*href="([^"]*p(\d{8})_\d+e?\.pdf)"[^>]*>([\s\S]*?)<\/a>/gi).map((m) => [m[0], m[1], m[3]])) {
    const title = unTag(inner);
    const who = /中国/.test(title) ? 'China' : /ロシア/.test(title) ? 'Russia' : null;
    if (!who || !/動向/.test(title)) continue;
    const what = /無人機/.test(title) ? 'drones' : /艦艇|艦船/.test(title) ? 'ships' : /軍機|航空機|ヘリ/.test(title) ? 'aircraft' : null;
    if (!what) continue;
    const d = href.match(/p(\d{4})(\d\d)(\d\d)_(\d+)/);
    const date = `${d[1]}-${d[2]}-${d[3]}`;
    const inBrackets = (title.match(/[（(]([^）)]*)[）)]/)?.[1] || '').normalize('NFKC');
    const types = [...new Set(inBrackets.match(/[A-Za-z][A-Za-z0-9-]*\d[A-Za-z0-9-]*|[A-Z]{2,}[A-Za-z0-9-]*/g) || [])].join(', ');
    let url;
    try { url = new URL(href, base).href; } catch { continue; }
    out.set(`${d[1]}${d[2]}${d[3]}_${Number(d[4])}`, { date, who, what, types, url });
  }
  return [...out.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Reports kept so far plus a new read (by PDF), newest first, those of the last `days` days. */
export function mergeJapanReports(before = [], fresh = [], { now = Date.now(), days = 60 } = {}) {
  const by = new Map(before.map((r) => [r.url, r]));
  for (const r of fresh) by.set(r.url, r);
  return [...by.values()].filter((r) => now - Date.parse(`${r.date}T00:00:00+09:00`) < days * DAY).sort((a, b) => b.date.localeCompare(a.date));
}

/** For events.json: the reports of the last 30 days and how many in the last 7, by who and what. */
export function japanSummary(reports = [], { now = Date.now() } = {}) {
  if (!reports.length) return null;
  const week = reports.filter((r) => now - Date.parse(`${r.date}T00:00:00+09:00`) < 7 * DAY);
  const count = (who, what) => week.filter((r) => r.who === who && r.what === what).length;
  return {
    week: { chinaShips: count('China', 'ships'), chinaAircraft: count('China', 'aircraft') + count('China', 'drones'), russiaShips: count('Russia', 'ships'), russiaAircraft: count('Russia', 'aircraft') + count('Russia', 'drones') },
    reports: reports.filter((r) => now - Date.parse(`${r.date}T00:00:00+09:00`) < 30 * DAY),
  };
}

// ------------------------------------------------- US presidential documents

/**
 * The Federal Register API's presidential documents (documents.json with
 * conditions[type][]=PRESDOCU): executive orders, proclamations, memoranda.
 * @returns {{ id: string, title: string, kind: string, eo: number|null, signed: string|null, published: string|null, url: string }[]}
 */
export function parsePresidentialDocs(json) {
  return (json?.results || []).map((r) => ({
    id: String(r.document_number || ''),
    title: String(r.title || '').replace(/\s+/g, ' ').trim(),
    kind: String(r.subtype || 'Presidential document'),
    eo: r.executive_order_number ? Number(r.executive_order_number) : null,
    signed: /^\d{4}-\d\d-\d\d$/.test(r.signing_date || '') ? r.signing_date : null,
    published: /^\d{4}-\d\d-\d\d$/.test(r.publication_date || '') ? r.publication_date : null,
    url: String(r.html_url || ''),
  })).filter((d) => d.id && d.title && /^https:\/\//.test(d.url));
}

/** Documents kept plus a new read (by number), newest signing first, the last `days` days. */
export function mergeById(before = [], fresh = [], { now = Date.now(), days = 60, at = (x) => x.signed || x.published } = {}) {
  const by = new Map(before.map((d) => [d.id, d]));
  for (const d of fresh) by.set(d.id, d);
  return [...by.values()].filter((d) => at(d) && now - Date.parse(at(d)) < days * DAY).sort((a, b) => String(at(b)).localeCompare(String(at(a))));
}

// --------------------------------------------------- House of Commons (Canada)

/** "2026-12-08T18:25:46" in Ottawa's time (no zone in the XML) as an ISO time in UTC. */
export function ottawaTime(local) {
  const m = String(local || '').match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/);
  if (!m) return null;
  // Eastern time: UTC-4 from the second Sunday of March to the first Sunday of November, else UTC-5.
  const y = Number(m[1]);
  const sunday = (month, nth) => { const d = new Date(Date.UTC(y, month, 1)); return 1 + ((7 - d.getUTCDay()) % 7) + 7 * (nth - 1); };
  const day = Date.UTC(y, Number(m[2]) - 1, Number(m[3]));
  const dst = day >= Date.UTC(y, 2, sunday(2, 2)) && day < Date.UTC(y, 10, sunday(10, 1));
  return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[3]), Number(m[4]) + (dst ? 4 : 5), Number(m[5]))).toISOString();
}

/**
 * The House of Commons' recorded votes (ourcommons.ca/members/en/votes/xml):
 * <ArrayOfVote><Vote> with DecisionDivisionNumber, DecisionEventDateTime,
 * DecisionDivisionSubject, DecisionResultName, …NumberOfYeas/Nays, BillNumberCode.
 */
export function parseCommonsVotes(xml) {
  const out = [];
  for (const [, b] of String(xml || '').matchAll(/<Vote>([\s\S]*?)<\/Vote>/gi)) {
    const get = (n) => unTag(b.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`))?.[1]);
    const n = Number(get('DecisionDivisionNumber'));
    const at = ottawaTime(get('DecisionEventDateTime'));
    if (!n || !at) continue;
    const parl = get('ParliamentNumber'), sess = get('SessionNumber');
    out.push({
      id: `${parl}-${sess}-${n}`,
      n,
      at,
      subject: get('DecisionDivisionSubject'),
      result: get('DecisionResultName'),
      yeas: Number(get('DecisionDivisionNumberOfYeas')) || 0,
      nays: Number(get('DecisionDivisionNumberOfNays')) || 0,
      bill: get('BillNumberCode'),
      url: `https://www.ourcommons.ca/members/en/votes/${parl}/${sess}/${n}`,
    });
  }
  return out;
}

/**
 * LEGISinfo's bills (parl.ca/legisinfo/en/bills/json): each bill's latest
 * event, kept when it falls in the last `days` days.
 */
export function parseBills(json, { now = Date.now(), days = 30 } = {}) {
  const out = [];
  for (const b of Array.isArray(json) ? json : []) {
    const at = Date.parse(b.LatestBillEventDateTime);
    if (!b.NumberCode || !Number.isFinite(at) || at < 0 || now - at > days * DAY || at > now + DAY) continue;
    out.push({
      code: String(b.NumberCode),
      title: String(b.ShortTitleEn || b.LongTitleEn || '').trim(),
      stage: String(b.LatestBillEventTypeNameEn || b.LatestCompletedBillStageNameEn || '').trim(),
      chamber: String(b.LatestBillEventChamberNameEn || '').trim(),
      at: new Date(at).toISOString(),
      government: !!b.IsGovernmentBill,
      assent: !!b.ReceivedRoyalAssent,
      url: `https://www.parl.ca/legisinfo/en/bill/${b.ParliamentNumber}-${b.SessionNumber}/${String(b.NumberCode).toLowerCase()}`,
    });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

// ------------------------------------------------------------- US Senate votes

/** The Congress and session sitting in a year, and its roll-call vote list (senate.gov LIS XML). */
export function senateVoteList(now = Date.now()) {
  const y = new Date(now).getUTCFullYear();
  const congress = Math.floor((y - 1789) / 2) + 1;
  const session = y % 2 ? 1 : 2;
  return { congress, session, url: `https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_${congress}_${session}.xml` };
}

const SENATE_MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/**
 * The Senate's roll-call vote list (vote_menu_<congress>_<session>.xml):
 * <vote_summary> with congress, session, congress_year, then <votes><vote>
 * with vote_number, vote_date ("20-Dec", no year or time), issue, question,
 * result, vote_tally (yeas, nays) and title. En bloc votes carry their
 * matters in <en_bloc> instead of a vote-level issue, question and result.
 * The time is the vote's day at noon in Washington (the list has no time).
 */
export function parseSenateVotes(xml) {
  const doc = String(xml || '');
  const top = (n) => unTag(doc.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`))?.[1]);
  const congress = Number(top('congress')), session = Number(top('session')), year = Number(top('congress_year'));
  if (!congress || !session || !year) return [];
  const out = [];
  for (const [, b] of doc.matchAll(/<vote>([\s\S]*?)<\/vote>/gi)) {
    const bloc = b.match(/<en_bloc>([\s\S]*?)<\/en_bloc>/i)?.[1] || '';
    const own = b.replace(/<en_bloc>[\s\S]*?<\/en_bloc>/i, '');
    const get = (n, from = own) => unTag(from.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`))?.[1]);
    const n = Number(get('vote_number'));
    const d = get('vote_date').match(/^(\d{1,2})-([A-Za-z]{3})/);
    const m = d && SENATE_MONTHS[d[2].toLowerCase()];
    if (!n || !m) continue;
    const at = `${year}-${String(m).padStart(2, '0')}-${d[1].padStart(2, '0')}T17:00:00Z`;
    const num = String(n).padStart(5, '0');
    out.push({
      id: `${congress}-${session}-${n}`,
      n,
      at,
      issue: get('issue') || get('issue', bloc),
      question: get('question') || get('question', bloc),
      result: get('result') || get('result', bloc),
      yeas: Number(get('yeas')) || 0,
      nays: Number(get('nays')) || 0,
      title: get('title'),
      enBloc: Boolean(bloc),
      url: `https://www.senate.gov/legislative/LIS/roll_call_votes/vote${congress}${session}/vote_${congress}_${session}_${num}.htm`,
    });
  }
  return out;
}

// --------------------------------------------------------------- story matching

const STRIKE = /\b(strikes?|struck|drones?|missiles?|explosions?|blasts?|fires?|ablaze|burn(?:s|ing|ed)?|attack(?:s|ed)?|hit|shelling|bomb(?:s|ed|ing)?|refinery|depot)\b/i;
const BLAST = /\b(explosions?|blasts?|nuclear test|earthquake|tremor|seismic)\b/i;
const NET = /\b(internet|blackout|connectivity|online|offline|telecoms?|telecommunications|communications?|mobile data|cut off|shutdown)\b/i;
const PLA_STORY = /\b(PLA|People's Liberation Army|Chinese (?:military|warships?|navy|aircraft|jets?|fighters?|drones?|balloons?|coast guard)|warships?|fighter jets?|sorties|ADIZ|median line|drills?|exercises?|incursions?)\b/i;
const NEAR_JAPAN = /\b(Japan|Japanese|Okinawa|Tsushima|Senkaku|Yonaguni|Hokkaido|Sea of Japan|East China Sea)\b/i;
const FORCES = /\b(warships?|navy|naval|ships?|vessels?|destroyers?|frigates?|carriers?|bombers?|aircraft|jets?|fighters?|drones?|helicopters?|patrols?|military|sorties|scrambled?)\b/i;
const ORDER_STORY = /\b(executive orders?|proclamations?|presidential memorand(?:um|a)|signs?|signed|signing)\b/i;
const VOTE_STORY = /\b(votes?|voted|voting|motion|confidence|budget|House of Commons|MPs|third reading|royal assent|passe[sd])\b/i;
const SENATE_STORY = /\b(votes?|voted|voting|cloture|filibuster|confirm(?:s|ed|ation)?|passe[sd]|reject(?:s|ed)?|advances?|advanced|blocks?|blocked|fails?|failed)\b/i;
// A bill or resolution number as stories write it ("S. 4784", "H.R. 1", "HR 1").
const billKey = (t) => String(t || '').toUpperCase().replace(/\s+/g, '').replace(/\.$/, '');
const BILL_RE = /(?<![.\w])(S|H\.\s?R|HR|S\.\s?J\.\s?Res|H\.\s?J\.\s?Res|S\.\s?Res|S\.\s?Con\.\s?Res)\.?\s?(\d{1,5})\b/gi;
const billsIn = (t) => new Set([...String(t).matchAll(BILL_RE)].map((m) => billKey(`${m[1].replace(/\./g, '')}${m[2]}`)));
// Words too common in titles to say two texts are about the same thing.
const COMMON = new Set('about above after again against also among amend amending amendment amendments america american americans another because before being between certain concerning continuation country during executive federal from further government have house into national order orders other president presidential proclamation purposes regarding respect state states their there these this those through under united upon which with within would year years bill bills motion act acts vote votes canada canadian commons reading said says senate senator senators cloture proceed confirmation nomination nominations concur invoke reconsideration upon'.split(' '));
const wordsOf = (t) => new Set((String(t).toLowerCase().match(/[a-z][a-z'-]{3,}/g) || []).map((w) => w.replace(/'s$/, '').replace(/(?<=[a-z]{4})s$/, '')).filter((w) => !COMMON.has(w)));
const shared = (a, b) => { const B = wordsOf(b); return [...wordsOf(a)].filter((w) => B.has(w)).length; };
const ottawaDay = (iso) => new Date(Date.parse(iso) - 5 * HOUR).toISOString().slice(0, 10);
const clip = (t, n) => (t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : t);
const AIR = /\b(airspace|flights?|airports?|airlines?|planes?|aircraft|aviation|air traffic|Ben Gurion|NOTAMs?)\b/i;
const fmtDay = (n) => (n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10));
const dayText = (d) => { const t = new Date(`${d}T00:00:00Z`); return Number.isFinite(t.getTime()) ? `${t.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][t.getUTCMonth()]}` : d; };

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
 *   internet IODA saw a country the story names lose much of its internet, the
 *            outage starting from 12 h before the first report to 24 h after
 *            (or still going, for stories about the internet itself)
 *   air      planes over a country the story names fell to a third of usual,
 *            from 6 h before the first report to 12 h after (strike and
 *            airspace stories; or still empty, for airspace stories)
 *   transit  ships through a strait the story names are a quarter or more
 *            above or below a year earlier (IMF PortWatch, days behind)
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
      if (names.has(ch.country) && Math.abs(t - t0) <= 12 * HOUR) out.push({ kind: 'advice', at: ch.at, text: ch.text, source: ch.by === 'US' ? 'U.S. Department of State' : ch.by === 'EASA' ? 'EASA' : 'UK Foreign Office', url: ch.url, raised: ch.raised });
    }
  }
  const t1 = Date.parse(story.lastSeen) || t0;
  const inText = countriesIn(text);
  const hhmm = (iso) => `${new Date(iso).toISOString().slice(11, 16)} UTC`;
  if (events.outages?.length && inText.length) {
    const aboutNet = NET.test(text);
    for (const o of events.outages) {
      const c = inText.find((x) => x.name === o.country);
      if (!c) continue;
      const st = Date.parse(o.start), en = o.end ? Date.parse(o.end) : Infinity;
      const fresh = st >= t0 - 12 * HOUR && st <= t0 + 24 * HOUR;
      const during = aboutNet && st <= t1 && en >= t0;
      if (!fresh && !during) continue;
      out.push({ kind: 'internet', at: o.start, country: o.country, pct: o.worst, text: `IODA saw ${o.country}'s internet fall ${o.worst}% below its usual level from ${hhmm(o.start)}${fresh ? `, ${agoText(st - t0)} the first report` : ''}${o.end ? `, back by ${hhmm(o.end)}` : ''}`, source: 'IODA, Georgia Tech', url: `https://ioda.inetintel.cc.gatech.edu/country/${o.iso || c.iso}` });
      break;
    }
  }
  if (events.airspace?.length && inText.length && (AIR.test(text) || STRIKE.test(text))) {
    for (const o of events.airspace) {
      if (!inText.some((x) => x.name === o.country)) continue;
      const st = Date.parse(o.start), en = o.end ? Date.parse(o.end) : Infinity;
      const fresh = st >= t0 - 6 * HOUR && st <= t0 + 12 * HOUR;
      if (!fresh && !(AIR.test(text) && st <= t1 && en >= t0)) continue;
      const p = AIR_POINTS.find((x) => x.country === o.country);
      out.push({ kind: 'air', at: o.start, country: o.country, text: `Planes seen over ${o.country} fell to ${o.low} from a usual ${o.usual} at that hour, from ${hhmm(o.start)}${fresh ? `, ${agoText(st - t0)} the first report` : ''}`, source: 'adsb.lol (ODbL)', url: p ? `https://adsb.lol/?lat=${p.lat}&lon=${p.lon}&zoom=7` : 'https://adsb.lol/' });
      break;
    }
  }
  if (events.uaAlerts?.episodes?.length && STRIKE.test(text) && /\b(ukraine|ukrainian|russian|russia)\b/i.test(text)) {
    const t = ` ${text.toLowerCase()} `;
    // "Kyiv" alone is the city; "Kyiv Oblast" or "Kyiv region" is the oblast around it.
    const city = t.replace(/kyiv\s+(oblast|region)/g, ' ');
    const oblast = Object.entries(UA_OBLASTS).filter(([uid, [, words]]) => (uid === '31' ? /\bkyiv\b/.test(city) : words.some((w) => new RegExp(`\\b${escRe(w)}\\b`).test(t)))).map(([uid]) => Number(uid));
    const e = events.uaAlerts.episodes
      .filter((x) => oblast.includes(x.uid) && Date.parse(x.start) >= t0 - 6 * HOUR && Date.parse(x.start) <= t0 + 2 * HOUR)
      .sort((p, q) => Math.abs(Date.parse(p.start) - t0) - Math.abs(Date.parse(q.start) - t0))[0];
    if (e) out.push({ kind: 'alert', at: e.start, text: `Air raid alert in ${e.name}${e.whole ? '' : ' (parts)'} from ${hhmm(e.start)}${e.end ? ` to ${hhmm(e.end)}` : ', still on'}, ${agoText(Date.parse(e.start) - t0)} the first report`, source: 'alerts.in.ua', url: 'https://alerts.in.ua/en' });
  }
  // A story about Chinese military activity around Taiwan gets the defence ministry's count for its day.
  if (events.pla?.latest && /\btaiwan/i.test(text) && PLA_STORY.test(text)) {
    const day = new Date(t0 + 8 * HOUR).toISOString().slice(0, 10); // Taiwan's date of the first report
    const d = events.pla.days?.find((x) => x.date === day) || (events.pla.latest.date === day ? events.pla.latest : null);
    if (d) {
      const u = events.pla.usual;
      out.push({ kind: 'pla', at: `${d.date}T00:00:00+08:00`, text: `Taiwan's defence ministry counted ${d.aircraft} Chinese military aircraft and ${d.ships} navy ships around Taiwan in the 24 hours to 6 a.m. ${dayText(d.date)}${u ? ` (usual: ${fmtDay(u.aircraft)} aircraft, ${fmtDay(u.ships)} ships)` : ''}`, source: "Taiwan's Ministry of National Defense", url: 'https://www.mnd.gov.tw/en/news/plaactlist' });
    }
  }
  // Chinese or Russian forces near Japan: Japan's Joint Staff reports on the story's day (Japan time) or the day before.
  if (events.nearJapan?.reports?.length && NEAR_JAPAN.test(text) && FORCES.test(text)) {
    const who = new Set([/\b(China|Chinese|PLA)\b/i.test(text) && 'China', /\b(Russia|Russian)\b/i.test(text) && 'Russia'].filter(Boolean));
    const day = new Date(t0 + 9 * HOUR).toISOString().slice(0, 10);
    const before = new Date(t0 + 9 * HOUR - DAY).toISOString().slice(0, 10);
    const air = /\b(aircraft|jets?|fighters?|bombers?|drones?|helicopters?|sorties|scrambled?|planes?)\b/i.test(text);
    const sea = /\b(warships?|navy|naval|ships?|vessels?|destroyers?|frigates?|carriers?)\b/i.test(text);
    const fits = (r) => (air === sea) || (air ? r.what !== 'ships' : r.what === 'ships');
    const hits = events.nearJapan.reports.filter((r) => who.has(r.who) && fits(r) && (r.date === day || r.date === before));
    if (hits.length) {
      const what = { ships: 'navy ships', aircraft: 'military aircraft', drones: 'military drones' };
      const parts = [...new Set(hits.map((r) => `${r.who}|${r.what}`))].map((k) => {
        const [w, x] = k.split('|');
        const types = [...new Set(hits.filter((r) => r.who === w && r.what === x).flatMap((r) => r.types ? r.types.split(', ') : []))];
        return `${w === 'China' ? 'Chinese' : 'Russian'} ${what[x]}${types.length ? ` (${types.join(', ')})` : ''}`;
      });
      const days = [...new Set(hits.map((r) => dayText(r.date)))].reverse().join(' and ');
      out.push({ kind: 'japan', at: `${hits[0].date}T00:00:00+09:00`, text: `Japan's Joint Staff reported ${parts.join(' and ')} near Japan on ${days}`, source: "Japan's Ministry of Defense, Joint Staff", url: hits[0].url });
    }
  }
  // A US presidential document whose title shares words with the story, signed within a few days of it.
  if (events.presidential?.length && ORDER_STORY.test(text)) {
    const best = events.presidential
      .filter((d) => d.signed && t0 - Date.parse(`${d.signed}T17:00:00Z`) <= 4 * DAY && Date.parse(`${d.signed}T17:00:00Z`) - t0 <= 2 * DAY)
      .map((d) => ({ d, n: shared(text, d.title) }))
      .filter((x) => x.n >= 2)
      .sort((a, b) => b.n - a.n)[0]?.d;
    if (best) out.push({ kind: 'order', at: `${best.signed}T17:00:00Z`, text: `${best.kind}${best.eo ? ` ${best.eo}` : ''}: "${clip(best.title, 110)}", signed ${dayText(best.signed)}, published in the Federal Register`, source: 'Federal Register (National Archives)', url: best.url });
  }
  // The House of Commons: a recorded vote or a bill's latest stage the story names.
  if (events.commons && (VOTE_STORY.test(text) || /\b[CS]-\d{1,3}\b/.test(text))) {
    const near = (iso, back, ahead) => { const t = Date.parse(iso); return t >= t0 - back && t <= t0 + ahead; };
    const codes = new Set([...text.matchAll(/\b([CS]-\d{1,3})\b/g)].map((m) => m[1]));
    const votes = events.commons.votes || [];
    const vote = votes.find((v) => v.bill && codes.has(v.bill) && near(v.at, DAY, 2 * DAY))
      || (VOTE_STORY.test(text) && /\b(Commons|MPs|Ottawa|Parliament|Liberals?|Conservatives?|NDP|Bloc|Carney|Poilievre)\b/.test(text)
        ? votes.filter((v) => near(v.at, DAY, 2 * DAY)).map((v) => ({ v, n: shared(text, v.subject) })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n)[0]?.v
        : null);
    if (vote) out.push({ kind: 'commons', at: vote.at, text: `House of Commons vote ${vote.n}${vote.bill ? ` on Bill ${vote.bill}` : ''}: ${String(vote.result || '').toLowerCase() || 'decided'}, ${vote.yeas} to ${vote.nays}, ${dayText(ottawaDay(vote.at))}`, source: 'House of Commons', url: vote.url });
    else {
      const bill = (events.commons.bills || []).find((b) => codes.has(b.code) && near(b.at, 3 * DAY, 2 * DAY));
      if (bill) out.push({ kind: 'commons', at: bill.at, text: `Bill ${bill.code}${bill.title ? ` (${clip(bill.title, 70)})` : ''}: ${bill.stage || 'latest stage'}${bill.chamber ? ` in the ${bill.chamber}` : ''}, ${dayText(ottawaDay(bill.at))}`, source: 'LEGISinfo, Parliament of Canada', url: bill.url });
    }
  }
  // The US Senate: a roll-call vote on the bill the story names, or whose title shares words with it, in the last day or two.
  if (events.senate?.votes?.length && /\b(Senate|senators?)\b/.test(text) && SENATE_STORY.test(text)) {
    const near = (iso) => { const t = Date.parse(iso); return t >= t0 - 2 * DAY && t <= t0 + DAY; };
    const codes = billsIn(text);
    const recent = events.senate.votes.filter((v) => near(v.at));
    const keyOf = (issue) => billKey(String(issue).replace(/\./g, ''));
    const vote = recent.find((v) => v.issue && codes.has(keyOf(v.issue)))
      || recent.map((v) => ({ v, n: shared(text, v.title) })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n)[0]?.v;
    if (vote) {
      const what = /^PN\d/i.test(vote.issue) || vote.enBloc ? clip(vote.title.replace(/^Confirmation:\s*/i, 'confirming '), 90) : vote.issue ? `on ${vote.issue}` : clip(vote.title, 90);
      out.push({ kind: 'senate', at: vote.at, text: `Senate vote ${vote.n} ${/^on /.test(what) ? what : `(${what})`}: ${String(vote.result || 'decided').toLowerCase()}, ${vote.yeas} to ${vote.nays}, ${dayText(vote.at.slice(0, 10))}`, source: 'US Senate', url: vote.url });
    }
  }
  if (events.transits) {
    for (const c of CHOKEPOINTS) {
      const x = events.transits[c.id];
      if (!x || x.change == null || Math.abs(x.change) < 25 || !(x.yearAgo >= 5) || !c.terms.some((t) => new RegExp(`\\b${escRe(t)}\\b`, 'i').test(text))) continue;
      out.push({ kind: 'transit', at: x.latest, text: `Ships through the ${x.name}: ${fmtDay(x.perDay)} a day in the week to ${dayText(x.latest)}, against ${fmtDay(x.yearAgo)} a year earlier (${x.change > 0 ? '+' : ''}${x.change}%)`, source: 'IMF PortWatch', url: 'https://portwatch.imf.org/' });
      break;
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
