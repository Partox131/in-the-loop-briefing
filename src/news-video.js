// The morning video's look (10 Dec 2026, after the editor picked ideas from a
// "last 24 hours in geopolitics" video): a satellite-style map with the story's
// countries filled with their flags, a caption at the top that builds word by word
// with its key words in red, the outlet's own headline on a card with the key
// phrase highlighted, and an evidence panel (status, outlets, first seen) where
// other channels put news footage (we can't use footage: it isn't ours).
//
// tools/news-video.cjs reads the day's stories from the live map (?clip=1,
// window.itlClipStories), builds the video's script with `newsVideoSpec` and draws
// it with tools/news-look.html. Pure functions only: test/news-video.test.js.
//
// Rules (AGENTS.md): no AI writes the words (the headline, or the morning drafts
// task's plain-words rewrite of a non-Telegram headline); a story whose headline
// comes from Telegram is left out; a story that isn't confirmed says so.

import { sayable, plainHead, clock } from './story-video.js?v=1a06a534fd';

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
};
/** Places a headline often names that aren't countries: a caption shows them in red. */
const PLACES = ['Zaporizhzhia', 'Kharkiv', 'Odesa', 'Kherson', 'Donetsk', 'Luhansk', 'Pokrovsk', 'Kursk', 'Belgorod', 'Crimea', 'Sevastopol',
  'Black Sea', 'Gaza', 'West Bank', 'Golan', 'Rafah', 'Hormuz', 'Red Sea', 'Gulf of Aden', 'Bab el-Mandeb', 'Isfahan', 'Natanz', 'Fordow',
  'Beirut', 'Damascus', 'Aleppo', 'Baghdad', 'Erbil', 'Sanaa', 'Hodeidah', 'Taiwan Strait', 'South China Sea', 'Kyiv', 'Moscow', 'Tehran', 'Jerusalem', 'Tel Aviv'];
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

const STATUS_LINE = { reported: 'Not yet confirmed.', claimed: "That's one side's claim.", disputed: 'Sources disagree.' };
const day = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Toronto', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
const shortDay = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Toronto', day: 'numeric', month: 'short' }).format(new Date(iso));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fromTelegram = (s) => s.telegram === true || /(^|\/\/|\.)t\.me\//i.test(String(s.url || ''));
const REGIONS = new Set(['middle-east', 'eastern-europe', 'east-asia']);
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

/**
 * The video's script from the clip's stories (window.itlClipStories): the opening, up to
 * `n` stories and the closing line. Leaves out Telegram-led stories and any without a
 * place on a region map. Returns null when no story is left.
 */
export function newsVideoSpec(stories, { n = 3, now = new Date(), segWord = 'in geopolitics' } = {}) {
  const picked = (stories || []).filter((s) => s && s.headline && !fromTelegram(s) && s.lonlat && Number.isFinite(s.lonlat.lon) && Number.isFinite(s.lonlat.lat) && REGIONS.has(s.region)).slice(0, n);
  if (!picked.length) return null;
  const segs = [{ kind: 'hook', say: `The last 24 hours ${segWord}.`, day: shortDay(now) }];
  for (const s of picked) {
    const head = sayable(s.headline, 200).replace(/…$/, '');
    const plain = s.plain ? String(s.plain).replace(/\s+/g, ' ').trim() : capNames(sayable(plainHead(s.headline), 130).replace(/…$/, ''));
    const words = plain.replace(/\*/g, '');
    const caveat = STATUS_LINE[s.status] || '';
    const marked = markKeys(plain, keyPhrases(words, s.place));
    const n2 = (s.sources || []).length;
    segs.push({
      kind: 'story',
      say: `${/[.?!]$/.test(words) ? words : `${words}.`}${caveat ? ` ${caveat}` : ''}`,
      show: marked,
      list: clip(words, 44),
      region: s.region,
      lonlat: s.lonlat,
      place: s.place || '',
      countries: countriesIn(`${s.headline} ${words} ${s.place || ''}`).filter((c) => MAP_FLAG[c]),
      card: { by: s.by || 'Top headline', date: day(s.at || s.firstSeen || now), text: head, marks: highlightOf(head, s.place) },
      evidence: { ...evidenceOf(s), first: s.firstSeen ? `first ${clock(s.firstSeen)} ET` : '', chips: [...(s.sources || []).slice(0, 4), ...(n2 > 4 ? [`+${n2 - 4} more`] : [])] },
    });
  }
  segs.push({ kind: 'end', say: 'Follow along on our live map. Link in bio.' });
  return { segs, stories: picked.length };
}
