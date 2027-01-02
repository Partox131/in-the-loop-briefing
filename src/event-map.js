// Where a big event happened, for the map at the top of its page (1 Jan 2027,
// the night of the strikes on Iran: the page was text only, and the live map's
// bubbles count reports, so the biggest sat in empty desert).
//
// Rules only, no AI, and never a word of Telegram's (its terms). From the
// event's reports: the places they name as struck, when each was first
// reported, how sure it is, where the other side fired, and whose skies closed.
//
//   named     a sentence has to put the strike, blast or missile there ("blasts
//             in Mashhad"). A capital is also a word for its government
//             ("Tehran vows to hit back"), so it needs "in", "on" or "hits".
//   sure      3  two independent sources report a strike in their own voice
//             2  two outlets report strikes or blasts, perhaps quoting a side
//             1  one outlet, a side's media or an unverified source
//   fire      a place outside the event's country that its side fired at, drawn
//             apart from the strikes. Places the others hit there are strikes.
//   air       countries two outlets say closed their airspace
//   bars      reports per 10 minutes since it began
//   kept      reports leave after a day, so places and bars are carried over
//             from the run before.
//   no map    under 3 places on the one of our maps that holds the country; a
//             place off that map is left out, never the map (1 Jan 2027: one
//             far place took the whole map off the Iran page).

import { MAP_VIEWS } from './geo.js?v=930f6e361c';
import { witnessOf } from './live.js?v=930f6e361c';

const MIN = 60_000, HOUR = 60 * MIN;
export const EVENT_MAP = { least: 3, max: 60, barMinutes: 10, keepHours: 23, leadMinutes: 30, sources: 4 };

// Country: map label, time zone and words for its side.
const LANDS = {
  IR: { name: 'Iran', on: 'Iran', tz: 'Asia/Tehran', at: [53.5, 32.6], side: 'iran(?:ian)?|irgc|tehran|revolutionary guards?' },
  IL: { name: 'Israel', on: 'Israel', tz: 'Asia/Jerusalem', at: [34.85, 31.6], side: 'israeli?|idf' },
  IQ: { name: 'Iraq', on: 'Iraq', tz: 'Asia/Baghdad', at: [43.7, 33], side: 'iraqi?' },
  LB: { name: 'Lebanon', on: 'Lebanon', tz: 'Asia/Beirut', at: [35.9, 33.9], side: 'hezbollah|lebanese' },
  SY: { name: 'Syria', on: 'Syria', tz: 'Asia/Damascus', at: [38.5, 35], side: 'syrian?' },
  JO: { name: 'Jordan', on: 'Jordan', tz: 'Asia/Amman', at: [36.6, 31.2], side: 'jordanian' },
  YE: { name: 'Yemen', on: 'Yemen', tz: 'Asia/Aden', at: [45.5, 15.6], side: 'houthis?|yemeni' },
  SA: { name: 'Saudi Arabia', on: 'Saudi Arabia', tz: 'Asia/Riyadh', at: [45, 24.5], side: 'saudi' },
  AE: { name: 'the UAE', on: 'United Arab Emirates', tz: 'Asia/Dubai', at: [54.3, 24], also: ['uae', 'emirates'], side: 'emirati' },
  QA: { name: 'Qatar', on: 'Qatar', tz: 'Asia/Qatar', at: [51.2, 25.3], side: 'qatari' },
  BH: { name: 'Bahrain', on: 'Bahrain', tz: 'Asia/Bahrain', at: [50.55, 26.05], side: 'bahraini' },
  KW: { name: 'Kuwait', on: 'Kuwait', tz: 'Asia/Kuwait', at: [47.6, 29.3], side: 'kuwaiti' },
  PS: { name: 'Gaza', on: 'Palestine', tz: 'Asia/Gaza', at: [34.4, 31.4], side: 'hamas|palestinian' },
  UA: { name: 'Ukraine', on: 'Ukraine', tz: 'Europe/Kyiv', at: [31.5, 49], side: 'ukrain(?:e|ian)|kyiv' },
  RU: { name: 'Russia', on: 'Russia', tz: 'Europe/Moscow', at: [40, 54], side: 'russian?|moscow|kremlin' },
  CU: { name: 'Cuba', on: 'Cuba', tz: 'America/Havana', at: [-79, 21.9], side: 'cuban?|havana' },
  VE: { name: 'Venezuela', on: 'Venezuela', tz: 'America/Caracas', at: [-66, 8], side: 'venezuelan?|caracas' },
};

// [country, lon, lat, other spellings]. `capital`: its name also means its government.
const capital = true;
const SPOTS = {
  Tehran: ['IR', 51.39, 35.69, ['teheran'], capital], Mashhad: ['IR', 59.61, 36.3, ['mashad']], Isfahan: ['IR', 51.67, 32.65, ['esfahan']], Tabriz: ['IR', 46.29, 38.08],
  Karaj: ['IR', 50.99, 35.84], Qazvin: ['IR', 50, 36.27], Qom: ['IR', 50.88, 34.64], Shiraz: ['IR', 52.53, 29.59], 'Bandar Abbas': ['IR', 56.28, 27.18], Bushehr: ['IR', 50.84, 28.92],
  Kermanshah: ['IR', 47.07, 34.31], Hamadan: ['IR', 48.52, 34.8, ['hamedan']], Ahvaz: ['IR', 48.67, 31.32, ['ahwaz']], Abadan: ['IR', 48.3, 30.34], Khorramshahr: ['IR', 48.17, 30.43],
  Khorramabad: ['IR', 48.36, 33.49], Dezful: ['IR', 48.4, 32.38], Ilam: ['IR', 46.42, 33.64], Marivan: ['IR', 46.18, 35.52], Sanandaj: ['IR', 47, 35.31], Urmia: ['IR', 45.08, 37.55, ['orumiyeh']],
  Hadishahr: ['IR', 45.66, 38.84], Ardabil: ['IR', 48.29, 38.25], Zanjan: ['IR', 48.49, 36.67], Rasht: ['IR', 49.58, 37.28], Sari: ['IR', 53.06, 36.57], Semnan: ['IR', 53.39, 35.57], Arak: ['IR', 49.69, 34.09],
  Kashan: ['IR', 51.44, 33.98], Yazd: ['IR', 54.36, 31.9], Kerman: ['IR', 57.08, 30.28], Zahedan: ['IR', 60.86, 29.5], Birjand: ['IR', 59.22, 32.87], Chabahar: ['IR', 60.64, 25.29], Jask: ['IR', 57.77, 25.64],
  Parchin: ['IR', 51.77, 35.52], Natanz: ['IR', 51.92, 33.51], Fordow: ['IR', 50.99, 34.88, ['fordo']], Khojir: ['IR', 51.66, 35.65], Asaluyeh: ['IR', 52.61, 27.48], 'Kharg Island': ['IR', 50.32, 29.24, ['kharg']], 'Qeshm': ['IR', 55.9, 26.8], Shahroud: ['IR', 54.97, 36.42],
  'Tel Aviv': ['IL', 34.78, 32.08], Jerusalem: ['IL', 35.21, 31.77, [], capital], Haifa: ['IL', 34.99, 32.79], Beersheba: ['IL', 34.79, 31.25, ['beer sheva', "be'er sheva"]], Eilat: ['IL', 34.95, 29.56], Ashdod: ['IL', 34.65, 31.8], Ashkelon: ['IL', 34.57, 31.67], Dimona: ['IL', 35.03, 31.07], 'Kiryat Shmona': ['IL', 35.57, 33.21],
  Baghdad: ['IQ', 44.37, 33.31, [], capital], Karbala: ['IQ', 44.02, 32.62, ['kerbala']], 'al-Qaim': ['IQ', 41.09, 34.37, ['al qaim', 'al-qa’im', "al-qa'im"]], Erbil: ['IQ', 44.01, 36.19, ['irbil']], Basra: ['IQ', 47.78, 30.51], Mosul: ['IQ', 43.13, 36.34], Kirkuk: ['IQ', 44.39, 35.47], Sulaymaniyah: ['IQ', 45.44, 35.56, ['sulaimaniyah']],
  Beirut: ['LB', 35.5, 33.89, ['dahiyeh', 'dahieh'], capital], Tyre: ['LB', 35.2, 33.27], Sidon: ['LB', 35.37, 33.56], Nabatieh: ['LB', 35.48, 33.38, ['nabatiyeh']], Baalbek: ['LB', 36.21, 34.01],
  Damascus: ['SY', 36.29, 33.51, [], capital], Aleppo: ['SY', 37.16, 36.2], Homs: ['SY', 36.72, 34.73], Latakia: ['SY', 35.78, 35.53], Daraa: ['SY', 36.1, 32.62], Palmyra: ['SY', 38.28, 34.56],
  Amman: ['JO', 35.93, 31.95, [], capital], Sanaa: ['YE', 44.21, 15.35, ["sana'a", 'sana’a'], capital], Hodeidah: ['YE', 42.95, 14.8, ['hudaydah', 'hodeida']], Aden: ['YE', 45.03, 12.79], Taiz: ['YE', 44.02, 13.58], Saada: ['YE', 43.76, 16.94],
  Riyadh: ['SA', 46.72, 24.69, [], capital], Jeddah: ['SA', 39.19, 21.49], 'Al-Kharj': ['SA', 47.31, 24.15, ['al kharj']], Dhahran: ['SA', 50.1, 26.3], Dubai: ['AE', 55.27, 25.2], 'Abu Dhabi': ['AE', 54.37, 24.45, [], capital], Fujairah: ['AE', 56.33, 25.13], Doha: ['QA', 51.53, 25.29, [], capital], Manama: ['BH', 50.58, 26.23, [], capital], 'Kuwait City': ['KW', 47.98, 29.38],
  Rafah: ['PS', 34.25, 31.29], 'Khan Younis': ['PS', 34.3, 31.35, ['khan yunis']], 'Gaza City': ['PS', 34.46, 31.51],
  Kyiv: ['UA', 30.52, 50.45, ['kiev'], capital], Kharkiv: ['UA', 36.23, 49.99], Odesa: ['UA', 30.72, 46.48, ['odessa']], Dnipro: ['UA', 35.05, 48.46], Zaporizhzhia: ['UA', 35.14, 47.84], Kherson: ['UA', 32.62, 46.64], Mykolaiv: ['UA', 32, 46.97], Poltava: ['UA', 34.55, 49.59], Sumy: ['UA', 34.8, 50.91], Lviv: ['UA', 24.03, 49.84], 'Kryvyi Rih': ['UA', 33.39, 47.91],
  Kramatorsk: ['UA', 37.56, 48.74], Pokrovsk: ['UA', 37.18, 48.28], Chernihiv: ['UA', 31.29, 51.5], Ternopil: ['UA', 25.59, 49.55], Vinnytsia: ['UA', 28.47, 49.23], Zhytomyr: ['UA', 28.66, 50.25], Khmelnytskyi: ['UA', 26.99, 49.42], Rivne: ['UA', 26.25, 50.62], Lutsk: ['UA', 25.33, 50.75], Cherkasy: ['UA', 32.06, 49.44], Kremenchuk: ['UA', 33.41, 49.07], 'Ivano-Frankivsk': ['UA', 24.71, 48.92], 'Bila Tserkva': ['UA', 30.12, 49.8],
  Moscow: ['RU', 37.62, 55.75, [], capital], Belgorod: ['RU', 36.59, 50.6], Bryansk: ['RU', 34.37, 53.24], Kursk: ['RU', 36.19, 51.73], Voronezh: ['RU', 39.2, 51.66], 'Rostov-on-Don': ['RU', 39.7, 47.24, ['rostov']], Novorossiysk: ['RU', 37.77, 44.72], Krasnodar: ['RU', 38.97, 45.04], Taganrog: ['RU', 38.9, 47.21], Sevastopol: ['RU', 33.52, 44.6],
  Havana: ['CU', -82.37, 23.11, ['la habana'], capital], 'Santiago de Cuba': ['CU', -75.82, 20.02], Holguín: ['CU', -76.26, 20.89, ['holguin']], Camagüey: ['CU', -77.92, 21.38, ['camaguey']], 'Santa Clara': ['CU', -79.96, 22.41], Cienfuegos: ['CU', -80.45, 22.15], Matanzas: ['CU', -81.58, 23.04], Mariel: ['CU', -82.75, 22.99], 'San Antonio de los Baños': ['CU', -82.5, 22.89, ['san antonio de los banos']], Guantánamo: ['CU', -75.21, 20.14, ['guantanamo']], Bejucal: ['CU', -82.39, 22.93], Varadero: ['CU', -81.25, 23.15], 'Pinar del Río': ['CU', -83.7, 22.42, ['pinar del rio']],
  Caracas: ['VE', -66.9, 10.49, [], capital], Maracaibo: ['VE', -71.61, 10.65], 'La Guaira': ['VE', -66.93, 10.6], 'Puerto Cabello': ['VE', -68.01, 10.47],
};

// Who is on the other side: what lands there is this side's fire, whoever says it.
const FOES = { IR: ['IL'], IL: ['IR', 'LB', 'YE', 'PS'], LB: ['IL'], PS: ['IL'], UA: ['RU'], RU: ['UA'] };

const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (list, flags = 'giu') => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(esc).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}])`, flags);
const SPOT = new Map();
for (const [name, [land, lon, lat, also = [], cap]] of Object.entries(SPOTS)) for (const w of [name, ...also]) SPOT.set(w.toLowerCase(), { id: name, name, land, lon, lat, strict: Boolean(cap) });
// A country itself is a place only for missiles sent at it ("fires missiles at Israel").
for (const [land, l] of Object.entries(LANDS)) for (const w of [l.name.replace(/^the /, ''), ...(l.also || [])]) SPOT.set(w.toLowerCase(), { id: land, name: l.name, land, lon: l.at[0], lat: l.at[1], strict: true, whole: true });
const SPOT_RE = wordRe([...SPOT.keys()]);

const STRIKE_RE = /\b(?:(?:air ?)?strikes?|airstrikes?|struck|bomb(?:s|ed|ing|ings|ardment)?|shell(?:s|ed|ing)|hits?|targeted|attacks?|attacked)\b/i;
const BLAST_RE = /\b(?:blasts?|explosions?|explod\w+|booms?|air defen[cs]es?(?: systems?)? (?:activated|active|firing|engag\w+)|under attack|projectiles?)\b/i;
const FIRE_RE = /\b(?:missiles?|rockets?|drones?|barrages?|projectiles?|salvos?|sirens?|intercept(?:s|ed|ions?|ing)?|shrapnel|impacts?)\b/i;
// Not something that happened now and there.
const NOT_RE = /\b(?:threat\w*|warn(?:s|ed|ing)?|vow(?:s|ed)?|could|may|might|(?:un)?likely|possible|potential(?:ly)?|next|considers?|would|will|if|plans?|ready to|prepar\w+|condemn\w*|denounc\w*|protest\w*|calls? (?:for|on)|urge[sd]?|den(?:y|ies|ied)|no (?:explosions?|strikes?|attacks?|damage|reports?)|not (?:hit|struck|targeted)|false|last (?:week|month|year|june|summer)|earlier this (?:week|month|year)|in (?:june|20\d\d)|(?:years?|months?|weeks?|days?) ago|previously|anniversary|heart attack|hunger strike|cyber\w*|pager|embass(?:y|ies)|flights? to|tankers?)\b/i;
// A side's media or officials are the source: outlets repeating them make it known, not sure.
const SAID_RE = /\b(?:(?:state|local|iranian|iraqi|syrian|cuban|russian|ukrainian|lebanese|yemeni|houthi|semi-?official)[ -](?:state |run |linked |affiliated |semi-?official )*(?:media|tv|television|outlets?|news (?:agenc(?:y|ies)|outlets?|sites?)|agenc(?:y|ies)|reports?)|irna|fars(?! province)|tasnim|mehr|press ?tv|isna|irib|reports? (?:in|from) [a-z]+|(?:saudi|arab) outlets?|unconfirmed|residents?|social media|reportedly)\b/i;
const IN_RE = /\b(?:including|such as|in|on|at|near|around|outside|across|over|into|towards?|against|targeting|target|targeted|targets|hit|hits|hitting|struck|strikes?|striking|bombs?|bombed|rock|rocks|rocked|shook|shake|shakes|of)\s+(?:(?:the|a|an|north|south|east|west|northern|southern|eastern|western|central|downtown|northwest\w*|northeast\w*|southwest\w*|southeast\w*|nearby|greater|several|parts|areas|area|city|cities|capital|province|region|of|iran(?:ian)?[’']?s?|iraq[’']?s?|cuba[’']?s?|ukraine[’']?s?|russia[’']?s?)\s+)*$/i;
const HIT_AFTER_RE = /^[\s,]*(?:(?:was|is|were|are|has been|have been|being|been|again|also|today|tonight)\s+)*(?:hit|struck|bombed|attacked|targeted|rocked|shaken|under (?:attack|fire)|comes? under|explosions?|blasts?|airport (?:hit|struck)|(?:air)?strikes?|bombing|attack)\b/i;
const CHAIN_RE = /^(?:\s+|(?:\s*(?:,|&|\/|and|as well as)\s*)+)(?:in\s+|near\s+|the\s+|cities of\s+)*$/i;
const SKY_RE = /\b(?:clos(?:e[sd]?|ing|ure of)|shut(?:s|ting)?(?: down)?|suspend\w*)\b[^.]{0,40}\bair ?space\b|\bair ?space\b[^.]{0,30}\b(?:closed|shut|closure|suspended)\b/i;
const sentences = (t) => t.replace(/https?:\/\/\S+/g, ' ').split(/(?<=[.!?…])\s+(?=[\p{Lu}"“‘#])|\n+|\s\|\s/u).map((s) => s.trim()).filter(Boolean);

/** The words a report is read by: a post's own text, or an article's headline and the start of its summary. Never Telegram's. */
export function wordsIn(p) {
  if (p.telegram || p.voice?.telegram || /(?:^|\/\/)(?:[\w-]+\.)*(?:t\.me|telegram\.\w+)\//i.test([p.url, ...(p.links || [])].join(' '))) return null;
  return [p.source === 'news' ? p.title : null, String(p.text || '').slice(0, 600), p.linkTitle].filter(Boolean).join('\n');
}

const lastAt = (re, t) => { let at = -1; for (const m of t.matchAll(new RegExp(re.source, 'gi'))) at = m.index; return at; };

/** What one report puts where: [{ spot, kind: 'hit'|'fire', strike, said }]. `home`: the event's country. */
export function placesIn(text, home) {
  const out = new Map();
  for (const s of sentences(text || '')) {
    if (NOT_RE.test(s)) continue;
    const strike = STRIKE_RE.test(s), blast = BLAST_RE.test(s), fire = FIRE_RE.test(s);
    if (!strike && !blast && !fire) continue;
    const ours = new RegExp(`\\b(?:${LANDS[home].side})\\b`, 'i').test(s);
    let last = null, hard = false; // where the place before this one ended, if the sentence put something there, and its word was a strike
    for (const m of s.matchAll(SPOT_RE)) {
      const spot = SPOT.get(m[0].toLowerCase()), end = m.index + m[0].length;
      const chained = last !== null && CHAIN_RE.test(s.slice(last, m.index));
      const there = chained || IN_RE.test(s.slice(0, m.index)) || HIT_AFTER_RE.test(s.slice(end));
      // "strikes across Iran, with explosions in Tabriz and Qom": blasts there, by the nearest word.
      if (!chained) hard = lastAt(STRIKE_RE, s.slice(0, m.index)) > lastAt(BLAST_RE, s.slice(0, m.index)) || (!blast && strike);
      if (there) last = end;
      if (!there && (spot.strict || !/,\s*$/.test(s.slice(0, m.index)))) continue;
      const mine = spot.land === home;
      if (spot.whole && (mine || !fire)) continue;
      const shot = !mine && (FOES[home]?.includes(spot.land) || (fire && ours)) && !/\b(?:us|u\.s\.|american|israeli) (?:air ?)?(?:strikes?|missiles?|drones?|warplanes|jets)\b/i.test(s);
      if (!mine && !shot && (spot.whole || !(strike || blast))) continue;
      if (mine && !strike && !blast) continue;
      const k = `${shot ? 'fire' : 'hit'}:${spot.id}`, was = out.get(k);
      out.set(k, { spot, kind: shot ? 'fire' : 'hit', strike: hard || Boolean(was?.strike), said: SAID_RE.test(s) && was?.said !== false });
    }
  }
  return [...out.values()];
}

/** Countries a report says closed their airspace. */
export function skiesIn(text) {
  const out = new Set();
  for (const s of sentences(text || '')) {
    if (!SKY_RE.test(s) || /\b(?:reopen\w*|could|may|might|will|would|if|avoid\w*|lifts?|ends?)\b/i.test(s)) continue;
    // Whoever comes right before it ("Israel closes its airspace after strikes on Iran"), else what follows ("closure of Iraq's airspace").
    const m = SKY_RE.exec(s);
    const named = (t) => Object.entries(LANDS).map(([id, l]) => [id, lastAt(new RegExp(`\\b(?:${[l.name.replace(/^the /, ''), ...(l.also || []), l.side].join('|')})\\b`), t)]).filter(([, at]) => at >= 0).sort((a, b) => b[1] - a[1])[0]?.[0];
    const id = named(s.slice(0, m.index)) || named(s.slice(m.index, m.index + m[0].length + 20));
    if (id) out.add(id);
  }
  return [...out];
}

const timeOf = (p) => Date.parse(p.createdAt);
const shaky = (p) => ['partisan', 'unverified', 'state-controlled'].includes(p.voice?.independence);

/** The country an event is in, by its name or its place's ("Strikes on Iran", "Kyiv"), or null. */
export function landOf(...names) {
  for (const n of names.filter(Boolean)) {
    for (const m of n.matchAll(SPOT_RE)) return SPOT.get(m[0].toLowerCase()).land;
  }
  return null;
}

/** The map that holds the event's country and most of its places, with those places; a place off it is left out. */
function mapFor(places, land) {
  const on = (v, [lon, lat]) => lon > v.west && lon < v.east && lat > v.south && lat < v.north;
  return ['middle-east', 'eastern-europe', 'east-asia', 'latin-america']
    .filter((id) => on(MAP_VIEWS[id], LANDS[land].at))
    .map((view) => ({ view, places: places.filter((p) => on(MAP_VIEWS[view], [p.lon, p.lat])) }))
    .sort((a, b) => b.places.length - a.places.length)[0] || { view: null, places: [] };
}

/**
 * The map of one event, or null when it has too few places.
 * @param {object} o
 * @param {Array} o.posts   the event's reports since it began
 * @param {string} o.land   the country it is in (landOf)
 * @param {object} [o.old]  the map the run before made
 */
export function eventMap({ posts, land, since, now, old = null, rules = EVENT_MAP }) {
  if (!LANDS[land]) return null;
  const found = new Map(), skies = new Map();
  const add = (k, spot, kind) => { if (!found.has(k)) found.set(k, { spot, kind, reports: [] }); return found.get(k); };
  const start = since - rules.leadMinutes * MIN;
  for (const p of [...posts].sort((a, b) => timeOf(a) - timeOf(b))) {
    const at = timeOf(p);
    const text = at >= start && at <= now.getTime() + 5 * MIN && p.voice ? wordsIn(p) : null;
    if (!text) continue;
    for (const x of placesIn(text, land)) add(`${x.kind}:${x.spot.id}`, x.spot, x.kind).reports.push({ p, at, ...x });
    if (!shaky(p)) for (const id of skiesIn(text)) {
      if (!skies.has(id)) skies.set(id, new Map());
      const who = skies.get(id);
      if (!who.has(p.voice.affiliation)) who.set(p.voice.affiliation, at);
    }
  }
  const was = new Map((old?.places || []).map((p) => [`${p.kind}:${p.id}`, p]));
  const places = [];
  for (const k of new Set([...found.keys(), ...was.keys()])) {
    const f = found.get(k), o = was.get(k);
    if (!f) { places.push(o); continue; }
    const own = new Set(f.reports.filter((r) => r.strike && !r.said).map((r) => witnessOf(r.p)).filter(Boolean));
    const outlets = new Set(f.reports.filter((r) => !shaky(r.p)).map((r) => r.p.voice.affiliation));
    const shots = new Set(f.reports.filter((r) => !r.said).map((r) => witnessOf(r.p)).filter(Boolean));
    const sure = f.kind === 'fire' ? (shots.size >= 2 ? 3 : 1) : own.size >= 2 ? 3 : outlets.size >= 2 ? 2 : 1;
    // An article rewritten under its first time can be stamped before anything happened: that is no time for a place (`late`: on the map, without a time).
    const timed = f.reports.find((r) => r.at >= since - 5 * MIN);
    const at = Math.min(timed ? timed.at : now.getTime(), o && !o.late ? Date.parse(o.at) : Infinity);
    // One report per outlet, independent ones first.
    const seen = new Set();
    const sources = [...f.reports].sort((a, b) => shaky(a.p) - shaky(b.p) || a.said - b.said || a.at - b.at)
      .filter((r) => r.p.url && !seen.has(r.p.voice.affiliation) && seen.add(r.p.voice.affiliation)).slice(0, rules.sources)
      .map((r) => [r.p.voice.affiliation || r.p.voice.name, r.p.url]);
    const now1 = { id: f.spot.id, name: f.spot.name, land: f.spot.land, lon: f.spot.lon, lat: f.spot.lat, kind: f.kind, sure, at: new Date(at).toISOString(), ...(timed || (o && !o.late && Date.parse(o.at) < now.getTime() - 24 * HOUR) ? {} : { late: true }), outlets: seen.size, sources };
    places.push(o && (o.sure > sure || (o.sure === sure && o.outlets > now1.outlets)) ? { ...o, at: now1.at, late: now1.late } : now1);
  }
  // A country is only on the map while none of its cities is.
  const cities = new Set(places.filter((p) => p.kind === 'fire' && p.id !== p.land).map((p) => p.land));
  const { view, places: near } = mapFor(places, land);
  const shown = near.filter((p) => p.id !== p.land || !cities.has(p.land))
    .sort((a, b) => b.sure - a.sure || b.outlets - a.outlets).slice(0, rules.max).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (!view || shown.length < rules.least) return null;
  const air = new Map((old?.air || []).map((a) => [a.land, a]));
  for (const [id, who] of skies) if (who.size >= 2 && !air.has(id)) air.set(id, { land: id, name: LANDS[id].on, at: new Date([...who.values()].sort((a, b) => a - b)[0]).toISOString() });
  const v = MAP_VIEWS[view];
  const names = Object.entries(LANDS).filter(([, l]) => l.at[0] > v.west && l.at[0] < v.east && l.at[1] > v.south && l.at[1] < v.north).map(([id, l]) => [id, l.name.replace(/^the /, ''), ...l.at]);
  return { asOf: now.toISOString(), view, land, country: LANDS[land].on, label: LANDS[land].name, foes: (FOES[land] || []).map((f) => LANDS[f].on), at: LANDS[land].at, tz: LANDS[land].tz, names, places: shown, air: [...air.values()], barMinutes: rules.barMinutes, bars: barsOf(posts, since, now, old, rules) };
}

/** Reports in each 10 minutes since the event began; the hours whose reports have left are kept. */
function barsOf(posts, since, now, old, rules) {
  const step = rules.barMinutes * MIN;
  const out = new Array(Math.max(1, Math.ceil((now - since) / step))).fill(0);
  for (const p of posts) { const i = Math.floor((timeOf(p) - since) / step); if (i >= 0 && i < out.length) out[i]++; }
  const gone = Math.floor((now - rules.keepHours * HOUR - since) / step);
  for (let i = 0; i < gone && i < (old?.bars?.length || 0); i++) out[i] = Math.max(out[i], old.bars[i]);
  return out;
}
