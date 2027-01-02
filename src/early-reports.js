// Early reports (1 Jan 2027): several channels that can't confirm a story
// (Telegram war channels, Shin's ground reports) naming the same city in a
// strike or explosion within minutes. On the evening of the US-Israeli strikes
// on Iran three of them had Mashhad 5 minutes before the first independent
// outlet and 29 before our first alert. The evening before, they had strikes on
// Bandar Abbas that Iran and the US denied: early, never proof. So an early
// report is always worded as unconfirmed, is not Breaking or Hot, and never
// posts to social (the editor picked this from four options the same evening).
//
// Rule-based, no AI. Only our own words come out of here, with the channels'
// names and times: never a Telegram post's text (its terms). Browser-safe.

import { independenceOf, roleOf } from './credibility.js?v=31078e1e77';
import { isEventText } from './live.js?v=31078e1e77';
import { isStrikeDenial, strikePlaces } from './same-strike.js?v=31078e1e77';

const MIN = 60_000;
export const EARLY = { channels: 3, withinMinutes: 10, quietHours: 6, lastsMinutes: 60, confirmedBy: 2 };
const HIT_RE = /\b(?:explosions?|blasts?|(?:air ?)?strikes?|struck|bomb(?:s|ed|ing)|(?:drones?|missiles?|rockets?) hits?)\b/i;

// Where early reports are looked for: country, its region on the map, its
// conflict (src/credibility.js) for denials, and its cities. Gaza, the West Bank
// and the front in Ukraine are left out: strikes there are reported all day.
const COUNTRIES = [
  ['Iran', 'middle-east', 'iran-war', ['Tehran', 'Isfahan', 'Mashhad', 'Shiraz', 'Tabriz', 'Karaj', 'Qom', 'Kermanshah', 'Ahvaz', 'Dezful', 'Bandar Abbas', 'Bushehr', 'Kharg Island', 'Abadan', 'Asaluyeh', 'Natanz', 'Chabahar']],
  ['Israel', 'middle-east', 'iran-war', ['Haifa', 'Tel Aviv', 'Jerusalem', 'Eilat', 'Beersheba']],
  ['Lebanon', 'middle-east', 'lebanon', ['Beirut', 'Tyre', 'Sidon', 'Baalbek', 'Nabatieh']],
  ['Syria', 'middle-east', null, ['Damascus', 'Aleppo', 'Homs']],
  ['Iraq', 'middle-east', 'iran-war', ['Baghdad', 'Erbil']],
  ['Yemen', 'middle-east', 'yemen', ['Sanaa', 'Hodeidah', 'Taiz', 'Aden', 'Mokha']],
  ['Saudi Arabia', 'middle-east', 'yemen', ['Riyadh', 'Jeddah']],
  ['the UAE', 'middle-east', 'yemen', ['Dubai', 'Abu Dhabi']],
  ['Qatar', 'middle-east', 'iran-war', ['Doha']],
  ['Bahrain', 'middle-east', 'iran-war', ['Manama']],
  ['Kuwait', 'middle-east', 'iran-war', ['Kuwait City']],
  ['Ukraine', 'eastern-europe', 'ukraine-war', ['Kyiv', 'Odesa', 'Lviv', 'Ternopil', 'Dnipro', 'Kryvyi Rih', 'Poltava', 'Mykolaiv', 'Chernihiv']],
  ['Russia', 'eastern-europe', 'ukraine-war', ['Moscow', 'Novorossiysk', 'Volgograd', 'Samara', 'Syzran', 'Ust-Luga', 'Primorsk', 'Engels', 'Krasnodar', 'Taganrog', 'Votkinsk', 'Rostov']],
].map(([country, region, conflict, cities]) => ({ country, region, conflict, cities }));
const COUNTRY_OF = new Map(COUNTRIES.flatMap((c) => c.cities.map((city) => [city, c])));
const CITY_RE = [...COUNTRY_OF.keys()].map((name) => ({ name, re: new RegExp(`\\b${name}\\b`, 'i') }));
/** The cities a headline names, strikePlaces' other spellings included. */
const citiesIn = (text) => [...new Set([...strikePlaces(text), ...CITY_RE.filter((c) => c.re.test(text)).map((c) => c.name)])].filter((c) => COUNTRY_OF.has(c));

const timeOf = (p) => Date.parse(p.createdAt);
const headOf = (p) => String(p.title || p.linkTitle || String(p.text || '').split('\n')[0] || '').slice(0, 300);
const nameOf = (p) => p.voice?.affiliation || p.voice?.name;
const isChannel = (p) => ['unverified', 'partisan'].includes(p.voice?.independence || independenceOf(p.voice));
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** Our words for it, never a channel's. */
const headlineFor = (country, places) => `Reports of strikes or explosions in ${places.length > 3 ? `${places.slice(0, 2).join(', ')} and ${places.length - 2} more cities` : list(places)}, ${country}`;

/** Does a Breaking headline already tell of a strike on one of these places, or on their country? */
function toldBy(headline, { country, places }) {
  const name = country.replace(/^the /, '');
  return HIT_RE.test(headline) && (citiesIn(headline).some((c) => places.includes(c)) || new RegExp(`\\b(?:on|in|against|across|hits?|struck|strikes?) (?:[\\w-]+ )?${name}\\b`, 'i').test(headline));
}

/**
 * The early reports open at `now`, newest first, one per country:
 * { id, country, region, places, at, latest, channels, headline, denied? }.
 * It opens when enough channels have named one city within minutes, after
 * hours without such a moment in that country; other cities join it. It is
 * over an hour after the last one, once independent sources report a strike
 * there too, or once one of the `breaking` headlines tells it.
 */
export function earlyReports(posts, now = new Date(), { breaking = [], rules = EARLY } = {}) {
  const t = +now;
  const by = new Map();
  const told = []; // what independent sources said of strikes, for a country as a whole
  for (const p of posts) {
    const at = timeOf(p);
    const head = headOf(p);
    if (!p.voice || !(at <= t) || !HIT_RE.test(head) || !isEventText(head, now)) continue;
    const witness = roleOf(p, p.conflict).witness || null;
    if (witness) told.push({ at, head, witness });
    for (const city of citiesIn(head)) by.set(city, [...(by.get(city) || []), { at, name: nameOf(p), channel: isChannel(p), witness }]);
  }
  const out = [];
  for (const c of COUNTRIES) {
    // Each moment enough channels were naming one city, in time order.
    const moments = c.cities.flatMap((city) => {
      const said = (by.get(city) || []).filter((x) => x.channel);
      return said.map((x) => ({ at: x.at, city, names: [...new Set(said.filter((y) => y.at <= x.at && y.at > x.at - rules.withinMinutes * MIN).map((y) => y.name))] }))
        .filter((m) => m.names.length >= rules.channels);
    }).sort((a, b) => a.at - b.at);
    if (!moments.length || t - moments.at(-1).at >= rules.lastsMinutes * MIN) continue;
    let from = moments.length - 1;
    while (from > 0 && moments[from].at - moments[from - 1].at <= rules.quietHours * 60 * MIN) from--;
    const mine = moments.slice(from);
    const places = [...new Set(mine.map((m) => m.city))];
    const { at } = mine[0];
    const witnesses = new Set(places.flatMap((city) => by.get(city)).filter((x) => x.witness && x.at >= at - 30 * MIN).map((x) => x.witness));
    // "US and Israel strike several targets in Iran" tells it without a city, and it stays told once Breaking is over.
    for (const x of told) if (x.at >= at - rules.withinMinutes * MIN && toldBy(x.head, { country: c.country, places })) witnesses.add(x.witness);
    if (witnesses.size >= rules.confirmedBy || breaking.some((h) => toldBy(h, { country: c.country, places }))) continue;
    const denied = c.conflict && posts.filter((p) => p.voice && timeOf(p) >= at && timeOf(p) <= t && citiesIn(headOf(p)).some((x) => places.includes(x))).map((p) => isStrikeDenial(p, c.conflict)).find(Boolean);
    out.push({
      id: `early:${c.country.replace(/\W+/g, '-').toLowerCase()}:${new Date(at).toISOString().slice(0, 16)}`,
      country: c.country,
      region: c.region,
      places,
      at: new Date(at).toISOString(),
      latest: new Date(mine.at(-1).at).toISOString(),
      channels: [...new Set(mine.flatMap((m) => m.names))],
      headline: headlineFor(c.country, places),
      ...(denied ? { denied } : {}),
    });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
