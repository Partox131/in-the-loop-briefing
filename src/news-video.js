// The morning video's look. 10 Dec 2026: a satellite-style map with the story's
// countries filled with their flags, red key words, the outlet's headline. 11 Dec 2026
// (the editor approved a mock based on another "last 24 hours in 30 seconds" video):
// a globe opening that dives into the first story, per story a two-part headline
// ("Car blast in central Kyiv:" + a red box "4 people killed."), one big number that
// counts up with a row of icons, a NEXT chip, a one-line source, small toy objects
// that act the story out (`sceneOf`), and a globe ending with a Follow card. No news
// footage and no logos: none of it is ours.
//
// tools/news-video.cjs reads the day's stories from the live map (?clip=1,
// window.itlClipStories), builds the video's script with `newsVideoSpec` and draws
// it with tools/news-look.html. Pure functions only: test/news-video.test.js.
//
// Rules (AGENTS.md): no AI writes the words (the headline, or the morning drafts
// task's plain-words rewrite of a non-Telegram headline); a story whose headline
// comes from Telegram is left out; a story that isn't confirmed says so.

import { sayable, plainHead, clock } from './story-video.js?v=930f6e361c';
import { independenceOf } from './credibility.js?v=930f6e361c';
import { personOf } from './video-photos.js?v=930f6e361c';
import { adviceFor } from './travel-advice.js?v=930f6e361c';

/** Map country names (public/maps.json, Natural Earth) -> flag file (public/flags/<code>.svg). */
export const MAP_FLAG = {
  Afghanistan: 'af', Albania: 'al', Armenia: 'am', Austria: 'at', Azerbaijan: 'az', Bahrain: 'bh', Belarus: 'by',
  'Bosnia and Herz.': 'ba', Bulgaria: 'bg', Cambodia: 'kh', 'Central African Rep.': 'cf', Chad: 'td', China: 'cn',
  Croatia: 'hr', Cyprus: 'cy', Czechia: 'cz', Denmark: 'dk', Djibouti: 'dj', Egypt: 'eg', Eritrea: 'er', Estonia: 'ee',
  Ethiopia: 'et', Finland: 'fi', France: 'fr', Georgia: 'ge', Germany: 'de', Greece: 'gr', 'Hong Kong': 'hk',
  Hungary: 'hu', Iran: 'ir', Iraq: 'iq', Israel: 'il', Italy: 'it', Japan: 'jp', Jordan: 'jo', Kazakhstan: 'kz',
  Kosovo: 'xk', Kuwait: 'kw', Laos: 'la', Latvia: 'lv', Lebanon: 'lb', Libya: 'ly', Liechtenstein: 'li', Lithuania: 'lt',
  Macao: 'mo', Macedonia: 'mk', Malaysia: 'my', Moldova: 'md', Mongolia: 'mn', Montenegro: 'me', Myanmar: 'mm',
  'North Korea': 'kp', Norway: 'no', Oman: 'om', Pakistan: 'pk', Palau: 'pw', Palestine: 'ps', Philippines: 'ph',
  Poland: 'pl', Qatar: 'qa', Romania: 'ro', Russia: 'ru', 'S. Sudan': 'ss', 'San Marino': 'sm', 'Saudi Arabia': 'sa',
  Serbia: 'rs', Slovakia: 'sk', Slovenia: 'si', Somalia: 'so', 'South Korea': 'kr', Sudan: 'sd', Sweden: 'se',
  Switzerland: 'ch', Syria: 'sy', Taiwan: 'tw', Thailand: 'th', Turkey: 'tr', Turkmenistan: 'tm', Ukraine: 'ua',
  'United Arab Emirates': 'ae', Uzbekistan: 'uz', Vietnam: 'vn', Yemen: 'ye',
  // the Latin America map (19 Dec 2026: Cuba and Venezuela stories were left out of the videos)
  Venezuela: 've', Cuba: 'cu', Colombia: 'co', Mexico: 'mx', Brazil: 'br', Peru: 'pe', Ecuador: 'ec', Haiti: 'ht',
  Panama: 'pa', Nicaragua: 'ni', Honduras: 'hn', Guatemala: 'gt', 'El Salvador': 'sv', 'Costa Rica': 'cr',
  'Dominican Rep.': 'do', Jamaica: 'jm', Guyana: 'gy', Suriname: 'sr', Belize: 'bz',
};

/** Words in a headline that name a map country (its name, people, or capital). */
const NAMES = {
  Russia: ['Russia', 'Russian', 'Russians', 'Moscow', 'Kremlin', 'Putin'], Ukraine: ['Ukraine', 'Ukrainian', 'Ukrainians', 'Kyiv', 'Zelensky', 'Zelenskyy'],
  Israel: ['Israel', 'Israeli', 'Israelis', 'IDF', 'Netanyahu'], Iran: ['Iran', 'Iranian', 'Iranians', 'Tehran', 'IRGC'],
  Palestine: ['Gaza', 'Palestinian', 'Palestinians', 'West Bank', 'Hamas'], Lebanon: ['Lebanon', 'Lebanese', 'Beirut', 'Hezbollah'],
  Syria: ['Syria', 'Syrian', 'Damascus'], Iraq: ['Iraq', 'Iraqi', 'Baghdad'], Yemen: ['Yemen', 'Yemeni', 'Houthi', 'Houthis'],
  'Saudi Arabia': ['Saudi', 'Riyadh'], 'United Arab Emirates': ['UAE', 'Emirati', 'Abu Dhabi', 'Dubai'], Qatar: ['Qatar', 'Qatari', 'Doha'],
  Turkey: ['Turkey', 'Türkiye', 'Turkish', 'Ankara', 'Erdogan'], Egypt: ['Egypt', 'Egyptian', 'Cairo'], Jordan: ['Jordan', 'Jordanian', 'Amman'],
  Belarus: ['Belarus', 'Belarusian', 'Minsk'], Poland: ['Poland', 'Polish', 'Warsaw'], Moldova: ['Moldova', 'Moldovan'],
  Georgia: ['Tbilisi'], Estonia: ['Estonia', 'Estonian'], Latvia: ['Latvia', 'Latvian'], Lithuania: ['Lithuania', 'Lithuanian'],
  Finland: ['Finland', 'Finnish'], Romania: ['Romania', 'Romanian'], Germany: ['Germany', 'German', 'Berlin'], France: ['France', 'French', 'Paris'],
  China: ['China', 'Chinese', 'Beijing'], Taiwan: ['Taiwan', 'Taiwanese', 'Taipei'], Japan: ['Japan', 'Japanese', 'Tokyo'],
  'North Korea': ['North Korea', 'North Korean', 'Pyongyang'], 'South Korea': ['South Korea', 'South Korean', 'Seoul'],
  Philippines: ['Philippines', 'Philippine', 'Filipino', 'Manila'], Pakistan: ['Pakistan', 'Pakistani', 'Islamabad'], Afghanistan: ['Afghanistan', 'Afghan', 'Taliban'],
  Venezuela: ['Venezuela', 'Venezuelan', 'Venezuelans', 'Caracas', 'Maduro'], Cuba: ['Cuba', 'Cuban', 'Cubans', 'Havana'],
  Colombia: ['Colombia', 'Colombian', 'Bogotá', 'Bogota'], Mexico: ['Mexico', 'Mexican', 'Mexicans', 'Sheinbaum'], Brazil: ['Brazil', 'Brazilian', 'Lula'],
  Haiti: ['Haiti', 'Haitian', 'Port-au-Prince'], Panama: ['Panama', 'Panamanian'], Nicaragua: ['Nicaragua', 'Nicaraguan', 'Managua'],
  Ecuador: ['Ecuador', 'Ecuadorian', 'Quito'], Peru: ['Peru', 'Peruvian', 'Lima'],
};
/** Places a headline often names that aren't countries: a caption shows them in red. */
const PLACES = ['Zaporizhzhia', 'Kharkiv', 'Odesa', 'Kherson', 'Donetsk', 'Luhansk', 'Pokrovsk', 'Kursk', 'Belgorod', 'Crimea', 'Sevastopol',
  'Black Sea', 'Gaza', 'West Bank', 'Golan', 'Rafah', 'Hormuz', 'Red Sea', 'Gulf of Aden', 'Bab el-Mandeb', 'Isfahan', 'Natanz', 'Fordow',
  'Beirut', 'Damascus', 'Aleppo', 'Baghdad', 'Erbil', 'Sanaa', 'Hodeidah', 'Taiwan Strait', 'South China Sea', 'Kyiv', 'Moscow', 'Tehran', 'Jerusalem', 'Tel Aviv',
  'Caribbean', 'Havana', 'Caracas'];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (w) => new RegExp(`(?<![\\w'’])${esc(w)}(?![\\w])`, 'i');

/** Map countries a text names, in the order it names them. */
export function countriesIn(text) {
  const t = String(text || '');
  return Object.entries(NAMES)
    .map(([c, ws]) => [c, Math.min(...ws.map((w) => { const m = t.match(wordRe(w)); return m ? m.index : Infinity; }))])
    .filter(([, i]) => i < Infinity).sort((a, b) => a[1] - b[1]).map(([c]) => c);
}

const UNITS = 'vessels?|planes?|aircraft|civilians|children|sites?|villages?|settlements|towns?|km|kilomet(?:re|er)s?|miles?|metres?|meters?|people|dead|killed|injured|wounded|soldiers|troops|missiles?|drones?|rockets?|ships?|tankers?|jets?|days?|hours?|weeks?|years?|outlets|billion|million|percent|%';
// "three vessels", "dozens of drones": a spelled-out count only when it counts something
const WORDNUM = new RegExp(`\\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens of|hundreds of|thousands of) (?:${UNITS})\\b`, 'gi');
const NUM = new RegExp(`(?:under |over |about |nearly |at least |more than |\\$)?\\d[\\d,.]*\\s?(?:${UNITS})?`, 'gi');

/**
 * The words a caption shows in red: numbers (with what they count) and the places and
 * countries it names, at most 3, in reading order. Rule-based; the morning drafts task
 * can choose its own by writing *these words* in its rewrite.
 */
export function keyPhrases(text, place = '', max = 2) {
  const t = String(text || '');
  const found = []; // [index, phrase, rank]: numbers first, then places, then countries
  for (const m of t.matchAll(NUM)) if (/\d/.test(m[0]) && m[0].trim().length > 1) found.push([m.index, m[0].trim(), 0]);
  for (const m of t.matchAll(WORDNUM)) found.push([m.index, m[0].trim(), 0]);
  const tiers = [[place, ...PLACES], Object.keys(NAMES).flatMap((c) => NAMES[c].filter((w) => w === c || /^[A-Z][a-z]+$/.test(w) && !/(n|ian|ese|ish|i|s)$/.test(w) || w === 'Gaza'))];
  tiers.forEach((ws, r) => { for (const w of ws) { if (!w || w.length < 3) continue; const m = t.match(wordRe(w)); if (m) found.push([m.index, m[0], r + 1]); } });
  found.sort((a, b) => a[2] - b[2] || a[0] - b[0]);
  const out = [];
  for (const [i, f, r] of found) if (out.length < max && !out.some(([j, g]) => i < j + g.length && j < i + f.length)) out.push([i, f, r]);
  return out.sort((a, b) => a[0] - b[0]).map(([, f]) => f);
}

/** Proper names back in capitals (plainHead lowers the first word of a quote: "says syria"). */
const capNames = (t) => [...PLACES, ...Object.values(NAMES).flat()].reduce((s, w) => s.replace(new RegExp(`(?<![\\w'’])${esc(w)}(?![\\w])`, 'gi'), w), t);

/** "words *in red* here": marks the phrases (first time each) with asterisks, unless the text already has some. */
export function markKeys(text, phrases) {
  let t = String(text || '');
  if (/\*[^*]+\*/.test(t)) return t;
  for (const p of phrases) t = t.replace(wordRe(p), (m) => `*${m}*`);
  return t;
}

/** Splits marked text into { w, k } words for the caption (k: red). */
export function captionWords(marked) {
  const out = [];
  let k = false;
  for (const raw of String(marked || '').split(/\s+/).filter(Boolean)) {
    const open = raw.startsWith('*');
    if (open) k = true;
    const w = raw.replace(/\*/g, '');
    if (w) out.push({ w, k });
    if (raw.indexOf('*', open ? 1 : 0) >= 0) k = false; // "*Isfahan*," closes here
  }
  return out;
}

/**
 * When each shown word is said: lines up the words on screen with the voice's own
 * word times (Kokoro's, tools/tts-kokoro.py writes them: [{ word, start, end }]).
 * Words match when their letters and digits do, one shown word may span several
 * spoken ones ("al-Sharaa"), and a shown word the voice says differently ("$5bn")
 * takes the time between its neighbours. Returns [{ start, end }] per shown word, or
 * null when fewer than half the words match (then the video keeps its estimate).
 */
export function alignWords(shown, spoken) {
  const norm = (w) => String(w || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const sp = (spoken || []).map((t) => ({ n: norm(t.word), start: +t.start, end: +t.end })).filter((t) => t.n && Number.isFinite(t.start));
  const out = [];
  let j = 0, hits = 0;
  for (const w of shown || []) {
    const n = norm(w);
    let hit = null;
    // the first word may sit after a spoken topic ("Strait of Hormuz: ..."); later ones close by
    for (let k = j; n && !hit && k < Math.min(sp.length, j + (hits ? 4 : 16)); k++) {
      let acc = '', m = k;
      while (m < sp.length && acc.length < n.length) acc += sp[m++].n;
      if (acc === n) hit = { start: sp[k].start, end: sp[m - 1].end, next: m };
    }
    if (hit) { out.push({ start: hit.start, end: hit.end }); j = hit.next; hits++; } else out.push(null);
  }
  if (!out.length || hits * 2 < out.length) return null;
  for (let i = 0; i < out.length; i++) {
    if (out[i]) continue;
    let b = i; while (b < out.length && !out[b]) b++;
    const from = i ? out[i - 1].end : Math.max(0, out[b].start - 0.25 * (b - i));
    const to = b < out.length ? out[b].start : from + 0.25 * (b - i);
    const step = (to - from) / (b - i);
    for (let x = i; x < b; x++) out[x] = { start: +(from + step * (x - i)).toFixed(3), end: +(from + step * (x - i + 1)).toFixed(3) };
  }
  return out;
}

const WORDN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, dozens: 24 };
const ICON_OF = [
  [/^(?:people|dead|killed|civilians|children|soldiers|troops|injured|wounded|casualties|hostages|prisoners)$/i, 'person'],
  [/^drones?$/i, 'drone'], [/^(?:missiles?|rockets?)$/i, 'missile'], [/^(?:ships?|tankers?|vessels?)$/i, 'ship'],
  [/^(?:jets?|planes?|aircraft)$/i, 'jet'],
];
/**
 * The big number a story shows, counted up with a row of icons: the first count of
 * people, drones, missiles, ships or planes its words give ("four people", "20
 * casualties", "2 tankers"); else, for a confirmed story, how many outlets confirm it
 * (newspaper icons). At most 12 icons: a bigger number shows one icon per `each`.
 */
export function countOf(text, s = {}) {
  const t = String(text || '').replace(/\*/g, '');
  const re = /\b(\d[\d,]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?)(?: of)?\s+([a-z-]+)(?:\s+([a-z]+))?/gi;
  for (const m of t.matchAll(re)) {
    const n = /\d/.test(m[1]) ? Number(m[1].replace(/,/g, '')) : WORDN[m[1].toLowerCase()];
    const word = [m[2], m[3]].find((w) => w && ICON_OF.some(([r]) => r.test(w)));
    const icon = word && ICON_OF.find(([r]) => r.test(word))[1];
    if (icon && n > 0 && n < 1e6) {
      const w = word.toLowerCase();
      const label = icon !== 'person' ? w : /injur|wound/.test(w) ? 'injured' : /casualt/.test(w) ? 'casualties' : /kill|dead/.test(w) || /\b(?:killed|dead|kills)\b/i.test(t) ? 'lives lost' : w;
      return { n, icon, each: n > 12 ? Math.ceil(n / 12) : 1, label };
    }
  }
  const outlets = (s.sources || []).length;
  if ((s.status === 'corroborated' || s.status === 'official') && outlets >= 2) return { n: outlets, icon: 'paper', each: outlets > 12 ? Math.ceil(outlets / 12) : 1, label: 'outlets confirm' };
  return null;
}

/** The toy scene that acts a story out on the map, by its words; null when nothing fits. */
export function sceneOf(text) {
  const t = String(text || '').toLowerCase();
  if (/\b(?:car bomb|car blast|car explosion|explosion|blast|bombing)\b/.test(t)) return 'blast';
  if (/\b(?:intercept\w*|shot down|shoots? down|downs?|downed|air defen[cs]e)\b/.test(t)) return 'intercept';
  if (/\b(?:tankers?|ships?|vessels?|cargo|freighter|warship|navy|mines?)\b/.test(t)) return /\b(?:hit|struck|strikes?|attack\w*|mines?|fire|sinks?|sank|seized?)\b/.test(t) ? 'shipHit' : 'ship';
  if (/\b(?:drones?|missiles?|rockets?|strikes?|struck|shelling|airstrikes?|bombard\w*|attack\w*)\b/.test(t)) return 'strike';
  if (/\b(?:jets?|f-\d+|fighter|aircraft|plane|crash\w*)\b/.test(t)) return 'jet';
  if (/\b(?:troops|soldiers|forces|advance\w*|captur\w*|offensive|front ?line)\b/.test(t)) return 'troops';
  if (/\b(?:protest\w*|rall(?:y|ies)|demonstrat\w*|march\w*)\b/.test(t)) return 'protest';
  if (/\b(?:talks|meet\w*|summit|truce|ceasefire|deal|agreement|visit\w*|negotiat\w*|sanctions?|says|said|warns?)\b/.test(t)) return 'talks';
  return null;
}

/**
 * The two-part headline: a short topic and the punch line in the red box. The plain
 * words' own colon splits them ("Strait of Hormuz: Iran says 2 tankers hit mines");
 * else the topic is the place (or first place or country the words name) and the
 * punch is the whole line.
 */
export function splitHead(words, place = '') {
  const t = String(words || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim().replace(/[.]$/, '');
  const c = t.indexOf(': ');
  if (c > 2 && c < 40) return { topic: `${t.slice(0, c)}:`, punch: `${t.slice(c + 2).replace(/^./, (x) => x.toUpperCase())}.` };
  const where = [place, ...PLACES].find((w) => w && w.length < 28 && wordRe(w).test(t)) || countriesIn(t)[0] || (place && place.length < 28 ? place : '');
  return { topic: where ? `${where}:` : '', punch: `${t}.` };
}

/** The NEXT chip: the next story's place (when short) or first country, in capitals. */
export const nextLabel = (seg) => (seg ? String((seg.place && seg.place.length <= 18 ? seg.place : '') || seg.countries?.[0] || seg.place || '').toUpperCase().slice(0, 18) : '');

/** The one-line source: who wrote it, how many confirm (or whose claim it is), when it was first seen. */
export function sourceLine(s) {
  const n = (s.sources || []).length;
  const status = s.status === 'corroborated' || s.status === 'official' ? `confirmed by ${plural(n, 'outlet')}`
    : s.status === 'claimed' ? `${s.statusWords || 'one side claims'} · not confirmed`
      : s.status === 'disputed' ? `sources disagree · ${plural(n, 'outlet')}` : n > 1 ? `${plural(n, 'outlet')} report it · not yet confirmed` : 'reported once · not yet confirmed';
  return [s.by, status, s.firstSeen ? `first ${clock(s.firstSeen)} ET` : ''].filter(Boolean).join(' · ');
}

const STATUS_LINE = { reported: 'Not yet confirmed.', claimed: "That's one side's claim.", disputed: 'Sources disagree.' };
const day = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Toronto', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
const shortDay = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Toronto', day: 'numeric', month: 'short' }).format(new Date(iso));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fromTelegram = (s) => s.telegram === true || /(^|\/\/|\.)t\.me\//i.test(String(s.url || ''));
const REGIONS = new Set(['middle-east', 'eastern-europe', 'east-asia', 'latin-america']);
/** Up to `n` characters, cut at a word, for the opening list. */
const clip = (s, n) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`);

/**
 * The part of a headline the card highlights: from its first key phrase to its last when
 * that is a short run (at most 7 words), else each key phrase on its own.
 */
export function highlightOf(head, place = '') {
  const keys = keyPhrases(head, place, 2);
  if (!keys.length) return [];
  const a = head.search(wordRe(keys[0])), lastM = head.match(wordRe(keys.at(-1)));
  const b = lastM ? lastM.index + lastM[0].length : -1;
  if (a >= 0 && b > a) { const run = head.slice(a, b); if (run.split(/\s+/).length <= 7) return [run]; }
  return keys;
}

/** The evidence panel's line for a story's status (the site's words). */
export function evidenceOf(s) {
  const n = (s.sources || []).length;
  if (s.status === 'corroborated' || s.status === 'official') return { tone: 'ok', label: `Confirmed by ${plural(n, 'outlet')}` };
  if (s.status === 'disputed') return { tone: 'bad', label: `Sources disagree · ${plural(n, 'outlet')}` };
  if (s.status === 'claimed') return { tone: 'warn', label: `${s.statusWords || 'One side claims'} · not confirmed` };
  return { tone: 'warn', label: `${n > 1 ? `${plural(n, 'outlet')} report it` : 'Reported once'} · not yet confirmed` };
}

const PERSONS = 'people|civilians|children|soldiers|troops|workers|journalists|migrants|police(?:men)?|officers|guards|fighters|militants|members|others|Palestinians|Israelis|Ukrainians|Russians|Iranians|Lebanese|Syrians';
const COUNT = `\\*?(?:at least |about |nearly |more than |over |up to )?(?:\\d[\\d,]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens|scores|hundreds|thousands)`;
const SOFT_VERB = { kills: 'takes', killing: 'taking', killed: 'took' };
const isOne = (n) => /(?:^|[\s*])(?:1|one)$/i.test(n);
// one death: "one", or "one person / soldier / Palestinian child", then the end, punctuation or a joining word
// ("kills one commander" and "kills one of its pilots" stay as written: "takes one life commander" would be nonsense)
const PERSON = 'person|civilian|child|man|woman|boy|girl|teenager|soldier|troop|worker|journalist|migrant|policeman|police officer|officer|guard|fighter|militant|member|other|Palestinian|Israeli|Ukrainian|Russian|Iranian|Lebanese|Syrian';
const AFTER_ONE = '(?=\\*?(?:$|[.,;:!?)]|\\s+(?:in|and|as|at|on|near|after|before|during|inside|outside|across|by|while|with|when|hours|days|overnight|amid|from|but|[-\u2013\u2014])(?:\\s|$)))';
/**
 * TikTok-safe words for deaths (19 Dec 2026, after the Fort Emergency videos: "lost their
 * lives", never "killed" or "dead", so videos about violence aren't held back): "4 people
 * killed" -> "4 people lost their lives", "kills 4" -> "takes 4 lives", "6 dead" -> "6 lives
 * lost", "death toll" -> "toll"; one death is "takes one life", "1 life lost". For the voice and the captions; the outlet's headline on
 * its card stays as written.
 */
export function softWords(text) {
  return String(text || '')
    .replace(new RegExp(`\\b(${COUNT})(?: of)? (${PERSONS})(?: (?:were|are|have been|had been))? (?:killed|dead|die|died)\\b`, 'gi'), '$1 $2 lost their lives')
    .replace(new RegExp(`\\b(kills|killing|killed) (${COUNT})(?: (?:${PERSON})){0,2}${AFTER_ONE}`, 'gi'), (all, v, n) => (isOne(n) ? `${SOFT_VERB[v.toLowerCase()]} ${n} life` : all))
    .replace(new RegExp(`\\b(kills|killing|killed) (${COUNT})(?: (?:${PERSONS}))?\\b`, 'gi'), (all, v, n) => (isOne(n) ? all : `${SOFT_VERB[v.toLowerCase()]} ${n} lives`))
    .replace(new RegExp(`\\b(${COUNT}) dead\\b`, 'gi'), (_, n) => `${n} ${isOne(n) ? 'life' : 'lives'} lost`)
    .replace(/\b(d)eath toll\b/gi, (_, d) => (d === 'D' ? 'Toll' : 'toll'));
}

/** "ir" -> 🇮🇷 (a flag emoji from its two-letter code; Kosovo's "xk" has none). */
export const flagEmoji = (code) => (/^[a-z]{2}$/.test(code || '') && code !== 'xk' ? String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '');

/** The opening line, morning or evening (19 Dec 2026: an evening video as well, like Fort's two a day). */
export const HOOKS = { morning: 'This morning', evening: 'The last 24 hours' };

/**
 * The post's caption (19 Dec 2026, from the Fort Emergency videos: the whole script in the
 * caption, then every outlet behind it, so TikTok search can read it and viewers can check
 * it): the opening, one line per story with its flag, the follow line, the sources and the
 * day, then hashtags. `limit` cuts story lines from the end to fit (Instagram 2,200, TikTok 4,000).
 */
export function videoCaption(spec, { now = new Date(), limit = 2200, skip = [] } = {}) {
  const told = spec.segs.filter((x) => x.kind === 'story');
  // each story's headline outlet first, then its others; no Telegram channels (`skip`), partisan or anonymous accounts
  const no = new Set(skip);
  const fit = (n) => n && n !== 'Top headline' && !no.has(n) && !['partisan', 'unverified'].includes(independenceOf({ affiliation: n }));
  const outlets = [...new Set([...told.map((x) => x.card?.by), ...told.flatMap((x) => (x.outlets || []).slice(0, 4))].filter(fit))].slice(0, 15);
  const tags = ['#geopolitics', '#news', ...[...new Set(told.flatMap((x) => x.countries || []))].slice(0, 3).map((c) => `#${c.toLowerCase().replace(/[^a-z]/g, '')}`)];
  const photos = [...new Set(told.map((x) => x.photo?.credit).filter(Boolean))];
  const lines = told.map((x) => `${flagEmoji(MAP_FLAG[x.countries?.[0]]) || '📍'} ${x.say}`);
  // what this means for you (19 Dec 2026): each country's US and UK travel warning, once
  const advice = [...new Set(told.map((x) => x.advice?.line).filter(Boolean))].slice(0, 3);
  const make = (ls) => [
    `${spec.segs[0].say} 👇`, '', ...ls, '', ...(advice.length ? ['✈️ What this means for you', ...advice, ''] : []),
    'Follow In the Loop. No opinions, just what the outlets report. Live map: link in bio.',
    `Sources: ${outlets.join(' · ')} · ${day(now)}`,
    `AI voice, real reports. Map: Natural Earth.${photos.length ? ` Photos (Wikimedia Commons): ${photos.join(' · ')}. File photos, not the events reported.` : ''}`, '', tags.join(' '),
  ].join('\n');
  let ls = lines;
  while (ls.length > 1 && make(ls).length > limit) ls = ls.slice(0, -1);
  return make(ls);
}

/** A story's travel warning ("what this means for you", src/travel-advice.js), unless the video already showed that country's. */
function adviceOnce(countries, events, warned, now) {
  const a = adviceFor(countries, events, { now });
  if (!a || warned.has(a.country)) return null;
  warned.add(a.country);
  return { country: a.country, chip: a.chip, line: a.line };
}

/**
 * The video's script from the clip's stories (window.itlClipStories): the opening, up to
 * `n` stories and the closing line. Leaves out Telegram-led stories and any without a
 * place on a region map. Returns null when no story is left.
 */
export function newsVideoSpec(stories, { n = 3, now = new Date(), segWord = 'in geopolitics', slot = 'morning', events = null } = {}) {
  const picked = (stories || []).filter((s) => s && s.headline && !fromTelegram(s) && s.lonlat && Number.isFinite(s.lonlat.lon) && Number.isFinite(s.lonlat.lat) && REGIONS.has(s.region)).slice(0, n);
  if (!picked.length) return null;
  const segs = [{ kind: 'hook', say: `${HOOKS[slot] || HOOKS.morning} ${segWord}.`, slot: HOOKS[slot] ? slot : 'morning', day: shortDay(now) }];
  const warned = new Set(); // a country's travel warning shows once a video
  for (const s of picked) {
    const head = sayable(s.headline, 200).replace(/…$/, '');
    const plain = s.plain ? String(s.plain).replace(/\s+/g, ' ').trim() : capNames(sayable(plainHead(s.headline), 130).replace(/…$/, ''));
    const words = softWords(plain.replace(/\*/g, ''));
    const caveat = STATUS_LINE[s.status] || '';
    const marked = markKeys(softWords(plain), keyPhrases(words, s.place));
    const n2 = (s.sources || []).length;
    const ok = s.status === 'corroborated' || s.status === 'official';
    segs.push({
      ...splitHead(words, s.place),
      count: countOf(words, s) || countOf(s.headline, s),
      scene: sceneOf(`${words} ${s.headline}`),
      source: sourceLine(s),
      tone: ok ? 'ok' : 'warn',
      kind: 'story',
      say: `${/[.?!]$/.test(words) ? words : `${words}.`}${caveat ? ` ${caveat}` : ''}`,
      show: marked,
      list: clip(words, 44),
      region: s.region,
      outlets: s.sources || [],
      uri: s.uri || null, // which story this was, for the evening video (src/told.js)
      person: personOf(`${words} ${s.headline}`),
      lonlat: s.lonlat,
      place: s.place || '',
      countries: countriesIn(`${s.headline} ${words} ${s.place || ''}`).filter((c) => MAP_FLAG[c]),
      advice: adviceOnce(countriesIn(`${s.headline} ${words} ${s.place || ''}`), events, warned, +now),
      card: { by: s.by || 'Top headline', date: day(s.at || s.firstSeen || now), text: head, marks: highlightOf(head, s.place) },
      evidence: { ...evidenceOf(s), first: s.firstSeen ? `first ${clock(s.firstSeen)} ET` : '', chips: [...(s.sources || []).slice(0, 4), ...(n2 > 4 ? [`+${n2 - 4} more`] : [])] },
    });
  }
  const told = segs.filter((x) => x.kind === 'story');
  told.forEach((x, i) => { x.next = nextLabel(told[i + 1]); });
  segs.push({ kind: 'end', say: 'Follow In the Loop for the next 24 hours.' });
  return { segs, stories: picked.length };
}

/**
 * Captions for the video channels from the script: the whole script and its sources
 * (`videoCaption`), cut to fit each channel, and a YouTube title naming the first stories'
 * topics. tools/news-video.cjs writes them beside the video as <name>.captions.json.
 */
export function videoCaptions(spec, opts = {}) {
  const topics = spec.segs.filter((x) => x.kind === 'story').map((x) => x.topic.replace(/:$/, '')).filter(Boolean);
  let title = `${spec.segs[0].say.replace(/\.$/, '')}: `;
  for (const t of [...new Set(topics)]) if ((title + t).length <= 88) title += `${t}, `; else break;
  return {
    tiktok: { text: videoCaption(spec, { ...opts, limit: 4000 }) },
    instagram: { text: videoCaption(spec, { ...opts, limit: 2200 }) },
    youtube: { title: title.replace(/(, |: )$/, ''), text: videoCaption(spec, { ...opts, limit: 4800 }) },
  };
}

/**
 * The evening video's captions as Studio posts them (server/studio.js): the captions file's,
 * checked, or a short stand-in when the file is missing or broken.
 */
export function eveningCaptions(j) {
  const stand = 'The last 24 hours in geopolitics. 👇\n\nFollow In the Loop. Live map: link in bio.\n\n#geopolitics #news';
  const t = (x, n) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, n) : null);
  return {
    tiktok: { text: t(j?.tiktok?.text, 4000) || stand },
    instagram: { text: t(j?.instagram?.text, 2200) || stand },
    youtube: { title: t(j?.youtube?.title, 90) || 'The last 24 hours in geopolitics', text: t(j?.youtube?.text, 4800) || stand },
  };
}
