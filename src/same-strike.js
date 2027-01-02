// Strikes on one city, and denials of them (27 Dec 2026).
//
// Outlets word the first reports of a strike too differently for the wording
// match (src/similar.js): "Israel struck southern suburb of Beirut" and "Three
// Israeli strikes target Beirut's southern suburbs" stayed two stories with
// one source each, so neither was Breaking. Here two independent sources
// reporting a strike on the same city within 30 minutes are one story, unless
// a strike there was already being reported in the 6 hours before.
//
// The same evening Israel's army denied it, and nothing noticed: the denial
// counted as Israel's claim about the strikes. A side's denial that it struck
// now joins the story and makes it disputed (src/storylines.js); it does not
// stop an alert (src/live.js), which says who denies it.
//
// The same strike is also told as "3 explosions rock Hezbollah stronghold in
// Beirut", which sent a second alert, without the denial. Explosions in the
// city join a strike two sources report there; on their own they are never
// counted as a strike, so they can't make one Breaking.
//
// The same day two more events stayed split: "Houthis attack power
// transmission station in Jeddah" next to "Saudi Arabia vows firm response
// after Houthi attack on Jeddah power station", and a Russian drone that came
// down in Moldova. So a named side attacking a city is a strike on it, a
// government's reaction naming the attack backs up an outlet's report of it,
// and a drone or missile coming down in a country beside the war is one event
// per country.
//
// On 29 Dec 2026 strikes on Zaporizhzhia that killed five were told by six
// outlets over nine hours, in as many stories, so none was Hot. Four
// independent sources reporting strikes on one city, never more than 3 hours
// apart, are one story too.
//
// Rule-based, no AI. Browser-safe: no Node imports.

import { attributedSides, CONFLICTS, independenceOf, ownStrikeReporter, roleOf } from './credibility.js?v=9d267c68c4';
import { wordsOf } from './similar.js?v=9d267c68c4';

const MIN = 60_000;
const HOUR = 60 * MIN;
export const SAME_STRIKE = { withinMinutes: 30, quietHours: 6, denialHours: 6, blastMinutesBefore: 30, blastHours: 6, witnesses: 2, runGapHours: 3, runWitnesses: 4 };

// Cities that get struck, with their other spellings. Cities only: a country
// or a region ("Crimea", "Gaza") is too wide to be one event.
const CITIES = {
  Beirut: ['dahiyeh', 'dahieh', 'dahiya'], Tyre: [], Sidon: [], Baalbek: [], Nabatieh: ['nabatiyeh'],
  Haifa: [], 'Tel Aviv': [], Jerusalem: [], Eilat: [], Beersheba: ['beer sheva'],
  Rafah: [], 'Khan Younis': ['khan yunis'], Jabalia: [], 'Gaza City': [], Nablus: [], Jenin: [],
  Tehran: [], Isfahan: [], 'Bandar Abbas': [], Bushehr: [], 'Kharg Island': [], Abadan: [], Asaluyeh: [], Tabriz: [], Natanz: [], Mashhad: ['mashad'], Shiraz: [], Karaj: [], Qom: [], Ahvaz: ['ahwaz'], Kermanshah: [], Dezful: [], Urmia: [], Yazd: [],
  Damascus: [], Aleppo: [], Baghdad: [], Erbil: ['irbil'], Sanaa: ["sana'a", 'sana’a'], Hodeidah: ['hudaydah', 'hodeida'], Taiz: [], Aden: [], Mokha: ['mocha'],
  Riyadh: [], Jeddah: [], Dubai: [], 'Abu Dhabi': [], Doha: [], Manama: [], 'Kuwait City': [],
  Kyiv: ['kiev'], Kharkiv: [], Odesa: ['odessa'], Zaporizhzhia: [], Kherson: [], Mykolaiv: [], Poltava: [], Dnipro: [], Sumy: [], Lviv: [], 'Kryvyi Rih': [], Pokrovsk: [], Kramatorsk: [], Chernihiv: [], Ternopil: [],
  Moscow: [], Belgorod: [], Bryansk: [], Kursk: [], Rostov: [], Novorossiysk: [], Volgograd: [], Samara: [], Syzran: [], Kstovo: [], 'Ust-Luga': [], Primorsk: [], Engels: [], Krasnodar: [], Afipsky: [], Sevastopol: [], Taganrog: [], Votkinsk: [],
  Kabul: [], Peshawar: [],
};
const CITY_RE = Object.entries(CITIES)
  .map(([name, also]) => ({ name, re: new RegExp(`\\b(?:${[name, ...also].join('|')})\\b`, 'i') }))
  .sort((a, b) => a.name.localeCompare(b.name));

// Countries beside the war in Ukraine where drones and missiles come down.
// There a country is one place: it happens rarely, and outlets seldom name the village.
const STRAY_COUNTRIES = ['Moldova', 'Poland', 'Romania', 'Latvia', 'Lithuania', 'Estonia', 'Finland', 'Belarus', 'Bulgaria', 'Hungary', 'Slovakia', 'Turkey'];
const STRAY_RE = new RegExp(`\\b(?:drones?|missiles?|uavs?)\\b.{0,40}?\\b(?:crash(?:es|ed)?|explode[sd]?|falls?|fell|land(?:s|ed)?|came down)\\b.{0,25}?\\b(?:in|on|near) (?:(?:north|south|east|west)\\w* )?(${STRAY_COUNTRIES.join('|')})\\b`, 'i');
const strayCountry = (text) => {
  const m = STRAY_RE.exec(text);
  return m ? STRAY_COUNTRIES.find((c) => c.toLowerCase() === m[1].toLowerCase()) : null;
};

// Missiles from Iran at other countries (1 Jan 2027: Iran's answer to the
// US-Israeli strikes was told as "sirens", "launch detected" and "under fire", each
// outlet its own story, and never broke). Outlets name many cities or none, so the
// volley is one place. Iran only: the Houthis' missiles also land inside Yemen.
const VOLLEY_RES = [
  /\b(?:missiles?|missile launch(?:es)?|rockets?|volleys?|salvos?|barrages?)\b(?:(?! (?:tests?|says?)\b)[^.:;]){0,30}?\bfrom iran\b/i,
  /\biran(?: has)? (?:fire[sd]?|launch(?:es|ed)?)\b[^.:;]{0,40}?\bmissiles?\b/i,
  /\biranian (?:ballistic )?missile (?:attacks?|strikes?|barrages?|salvos?|volleys?)\b/i,
  /\biranian (?:ballistic )?missiles? (?:fired|launched|hits?|strikes?)\b/i,
  /\bunder (?:fire|attack) from iranian missiles\b/i,
];
// Not a volley at someone: a test, an exercise, a shipment or talk about one.
const NOT_VOLLEY_RE = /\b(?:tests?|tested|test-fire[sd]?|drills?|exercises?|satellites?|possible|potential|brac(?:e|es|ing)|prepar\w*|deliver\w*|shipments?|smuggl\w*|parts)\b/i;
/** Where a headline says missiles are coming in, or null. */
function volleyIn(head) {
  if (NOT_VOLLEY_RE.test(head)) return null;
  for (const re of VOLLEY_RES) {
    const m = re.exec(head);
    if (m) return { at: m.index, place: 'missiles from Iran' };
  }
  return null;
}

/** Does this headline report missiles on their way from Iran? An event, without a word for one ("Sirens sound amid Iranian missile attack"). */
export function isVolley(head) {
  const v = volleyIn(head);
  return Boolean(v) && !DENIAL_RE.test(head) && !NOT_NEW_RE.test(head.slice(0, v.at));
}

/** The places a headline puts a strike in, by one spelling: cities in alphabetical order, then the country a stray drone or missile came down in. */
export function strikePlaces(text) {
  const stray = strayCountry(text);
  return [...CITY_RE.filter((c) => c.re.test(text)).map((c) => c.name), ...(stray ? [stray] : [])];
}

/** The same, plus whose missiles are coming: what joins reports, never shown as a place. */
function strikeSpots(text) {
  const volley = volleyIn(text);
  return [...strikePlaces(text), ...(volley ? [volley.place] : [])];
}

// "Attack" and "hit" count only from a named side: a grenade attack in Beirut
// is not a strike on Beirut, nor is "Israel hits back at critics".
const SIDE = '(?:houthis?|israeli?|russian?|ukrain(?:e|ian)|iran(?:ian)?|hezbollah|saudi)';
const SIDE_ATTACK_RE = new RegExp(`\\b${SIDE} (?:(?:drone|missile|rocket) )?(?:attack(?:s|ed)?|hits?)\\b(?! (?:back|out|by)\\b)`, 'i');
const STRIKE_WORD_RE = /\b(?:(?:air ?)?strikes?|struck|bomb(?:s|ed|ing)|shell(?:s|ed|ing)|(?:drones?|missiles?|rockets?) hits?)\b/i;
/** Where a headline's words for a strike start, or -1. */
const strikeAt = (head) => {
  const at = [STRIKE_WORD_RE, SIDE_ATTACK_RE, STRAY_RE].map((re) => re.exec(head)?.index ?? -1).concat(volleyIn(head)?.at ?? -1).filter((i) => i >= 0);
  return at.length ? Math.min(...at) : -1;
};
const isStrike = (head) => strikeAt(head) >= 0;
const BLAST_RE = /\b(?:blasts?|explosions?)\b/i;
// An explosion that is no strike.
const OTHER_BLAST_RE = /\b(?:gas|grenades?|car|suicide|firework\w*|port|anniversary|accident\w*|boiler|bombers?|IED|roadside)\b/i;
// Before the strike word: it hasn't happened, or this is a reaction to it.
const NOT_NEW_RE = /\b(?:threat\w*|warn\w*|vow\w*|plans?|could|may|might|would|will|if|condemn\w*|denounc\w*|protest\w*|mourn\w*|demand\w*|urge\w*|after|following|since|calls? for)\b/i;

// A government's reaction that names the attack it answers. Not the public's
// or others' (protests, condemnation, funerals), which run on for days.
const ANSWER_RE = new RegExp(`(?<!\\b(?:minutes?|hours?|days?|weeks?|months?|years?) )\\b(?:after|following|over) (?:an? |the )?${SIDE} (?:(?:drone|missile|rocket|air) ?)?(?:attacks?|strikes?) (?:on|in|at|against)\\b`, 'i');
const NOT_ANSWER_RE = /\b(?:protest\w*|condemn\w*|denounc\w*|mourn\w*|funerals?|rall(?:y|ies)|demand\w*|urge\w*|visits?)\b/i;

/** Is this headline a reaction to a strike on a place it names ("vows firm response after Houthi attack on Jeddah power station")? */
export function answersStrike(head) {
  return ANSWER_RE.test(head) && !NOT_ANSWER_RE.test(head) && !DENIAL_RE.test(head) && strikeSpots(head).length > 0;
}

const DENIAL_RE = new RegExp([
  // "denies carrying out strikes", "denies that the IDF carried out", "denies involvement"
  "\\bden(?:y|ies|ied|ying)\\s+(?:that\\s+)?(?:[\\w'’-]+\\s+){0,4}?(?:carrying out|carried out|conducting|conducted|launching|launched|striking|struck|bombing|bombed|(?:any )?(?:involvement|responsibility|role)|being behind|(?:was|is) behind)\\b",
  // the side said to be hit: "Iran denies reports of strikes on Bandar Abbas" (31 Dec 2026)
  "\\bden(?:y|ies|ied|ying)\\s+(?:(?:any|the|all|media|reports?|claims?|rumou?rs?|of)\\s+){0,4}(?:(?:us|u\\.s\\.|israeli|russian|ukrainian|american)\\s+)?(?:air ?|drone |missile )?strikes? (?:on|in|at|against|near)\\b",
  // "didn't conduct an air strike", "did not strike"
  "\\b(?:did(?:n['’]t| not)|has(?:n['’]t| not)|have(?:n['’]t| not))\\s+(?:carr(?:y|ied) out|conduct(?:ed)?|launch(?:ed)?|str(?:ike|uck)|bomb(?:ed)?|shell(?:ed)?)\\b",
  // "no strikes conducted"
  '\\bno\\s+(?:(?:israeli|russian|ukrainian|iranian|saudi)\\s+)?(?:air ?)?strikes?\\s+(?:were\\s+|was\\s+)?(?:conducted|carried out|launched)\\b',
  // "is not behind", "not responsible for"
  '\\bnot\\s+(?:behind|responsible for)\\b',
].join('|'), 'i');

/** An item's headline: its title or link card's title, else the first line of the post. */
const headOf = (p) => String(p.title || p.linkTitle || String(p.text || '').split('\n')[0] || '').slice(0, 300);
const timeOf = (p) => Date.parse(p.createdAt);
const witnessOf = (p) => roleOf(p, p.conflict).witness || ownStrikeReporter(p, p.conflict);

/**
 * The side (country code) an item says denies having carried out a strike, or
 * null. Only from an outlet that can witness, or the side's own officials and
 * state media: not an anonymous channel, nor the other side's media.
 */
export function isStrikeDenial(p, conflict = p.conflict) {
  const head = headOf(p);
  if (!conflict || !DENIAL_RE.test(head) || !(isStrike(head) || /\b(?:blasts?|explosions?|attacks?|shell)\b/i.test(head))) return null;
  const v = p.voice;
  if (!v) return null;
  const [side] = attributedSides(p, conflict);
  const own = ['official', 'state-controlled'].includes(v.independence || independenceOf(v)) && (CONFLICTS[conflict]?.parties || []).includes(v.country) ? v.country : null;
  if (own) return !side || side === own ? own : null;
  if (!side) return null;
  return roleOf(p, undefined).witness ? side : null;
}

/** Does this item report a strike that just happened? */
function reportsStrike(p) {
  const head = headOf(p);
  const at = strikeAt(head);
  return at >= 0 && !DENIAL_RE.test(head) && !NOT_NEW_RE.test(head.slice(0, at));
}

/** Does this item report explosions that a strike there could have caused? */
function reportsBlast(p) {
  const head = headOf(p);
  const m = BLAST_RE.exec(head);
  return Boolean(m) && !isStrike(head) && !DENIAL_RE.test(head) && !OTHER_BLAST_RE.test(head) && !NOT_NEW_RE.test(head.slice(0, m.index));
}

/**
 * The denial in a storyline of a strike the same storyline reports: { type:
 * 'denial', side, from }, or null. A denial that names a city must have a
 * report on that city; one of a strike reported within a few hours of it.
 */
export function denialIn(posts, conflict) {
  for (const p of posts) {
    const side = isStrikeDenial(p, conflict);
    if (!side) continue;
    const cities = strikeSpots(headOf(p));
    const denied = posts.some((q) => q !== p && reportsStrike(q)
      && timeOf(q) >= timeOf(p) - SAME_STRIKE.denialHours * HOUR && timeOf(q) <= timeOf(p) + HOUR
      && (!cities.length || strikeSpots(headOf(q)).some((c) => cities.includes(c))));
    if (denied) return { type: 'denial', side, from: p };
  }
  return null;
}

/**
 * The side denying a storyline's strike, when that is all its sources disagree
 * on; else null. With a headline, only when the denial is about what the
 * headline says (the same city, or two words in common): a long storyline
 * holds several events, and "Israel denies it" must not land on another one.
 */
export function deniedBy(s, headline = null) {
  const d = s.disagreements || [];
  if (!d.length || !d.every((x) => x.type === 'denial')) return null;
  const [{ side, from }] = d;
  if (headline == null) return side;
  const cities = strikeSpots(headOf(from));
  if (cities.length) return strikeSpots(headline).some((c) => cities.includes(c)) ? side : null;
  const words = new Set(wordsOf(headOf(from)));
  return new Set(wordsOf(headline).filter((w) => words.has(w))).size >= 2 ? side : null;
}

/** Mentions in time order, cut wherever nothing came for longer than `gap`. */
function runsOf(mentions, gap) {
  const runs = [];
  for (const m of mentions) {
    if (runs.length && m.at - runs.at(-1).at(-1).at <= gap) runs.at(-1).push(m);
    else runs.push([m]);
  }
  return runs;
}

/**
 * Join storylines that are the first reports of one strike on one city, the
 * denials of it, and the explosions heard there.
 * @param {Array<{posts: Array, matched: boolean}>} groups  from mergeSimilar
 */
export function joinSameStrike(groups, rules = SAME_STRIKE) {
  // Every mention of a strike on each city by an independent source, reactions
  // included: those show the strike was already known.
  const byCity = new Map();
  const denials = [];
  const blasts = [];
  groups.forEach((g, i) => {
    for (const p of g.posts) {
      const head = headOf(p);
      const strike = isStrike(head);
      const blast = reportsBlast(p);
      if (!strike && !blast && !DENIAL_RE.test(head)) continue;
      const cities = strikeSpots(head);
      if (!cities.length || Number.isNaN(timeOf(p))) continue;
      if (isStrikeDenial(p)) { denials.push({ at: timeOf(p), i, cities }); continue; }
      if (blast) { if (witnessOf(p)) blasts.push({ at: timeOf(p), i, cities }); continue; }
      const w = strike && witnessOf(p);
      if (!w) continue;
      for (const c of cities) {
        if (!byCity.has(c)) byCity.set(c, []);
        byCity.get(c).push({ at: timeOf(p), i, w, report: reportsStrike(p), answer: answersStrike(head) });
      }
    }
  });
  if (!byCity.size) return groups;
  // A storyline already reporting strikes in the hours before (without naming
  // the city) may be about this one: leave it alone. Otherwise its older
  // reports are about something else, and only those on this city join.
  const busy = (i, from) => groups[i].posts.some((p) => {
    const at = timeOf(p);
    return at < from && from - at <= rules.quietHours * HOUR && isStrike(headOf(p)) && witnessOf(p);
  });
  const taken = new Set(); // posts moved to a strike's own storyline
  const strikes = [];
  for (const [city, mentions] of byCity) {
    mentions.sort((a, b) => a.at - b.at);
    let last = -Infinity;
    for (const m of mentions) {
      const quiet = m.at - last > rules.quietHours * HOUR;
      last = m.at;
      if (!quiet || !(m.report || m.answer)) continue;
      // A drone down in Moldova is told in the same storyline as the night's strikes on Ukraine.
      const stray = STRAY_COUNTRIES.includes(city);
      const near = mentions.filter((x) => (x.report || x.answer) && x.at >= m.at && x.at - m.at <= rules.withinMinutes * MIN && (stray || !busy(x.i, m.at)));
      if (!near.some((x) => x.report)) continue; // reactions alone report nothing
      const deny = denials.filter((d) => d.cities.includes(city) && d.at >= m.at && d.at - m.at <= rules.denialHours * HOUR && !busy(d.i, m.at));
      const start = m.at - rules.blastMinutesBefore * MIN;
      const enough = new Set(near.map((x) => x.w)).size >= rules.witnesses;
      const heard = !enough ? [] : blasts.filter((b) => b.cities.includes(city) && b.at >= start && b.at - m.at <= rules.blastHours * HOUR && !busy(b.i, m.at));
      const from = new Set([...near, ...deny, ...heard].map((x) => x.i));
      // All in one storyline, but one that began with something else: a missile on Taiz
      // told inside the week's fighting there is still a new event (30 Dec 2026).
      const buried = from.size === 1 && enough && groups[near[0].i].posts.some((p) => timeOf(p) < start && witnessOf(p));
      if ((from.size < 2 && !buried) || (!enough && !(near.length && deny.length))) continue;
      const posts = [...from].flatMap((i) => {
        const g = groups[i].posts.filter((p) => !taken.has(p));
        // A storyline that began with this strike comes whole.
        const older = g.some((p) => timeOf(p) < start && witnessOf(p));
        return older ? g.filter((p) => timeOf(p) >= start && strikeSpots(headOf(p)).includes(city)) : g;
      });
      for (const p of posts) taken.add(p);
      strikes.push({ first: Math.min(...from), posts });
    }
  }
  // One city's strikes told by several sources in their own words and hours
  // apart. A storyline that already holds them all is left as it is.
  for (const [city, mentions] of byCity) {
    for (const run of runsOf(mentions.filter((m) => m.report), rules.runGapHours * HOUR)) {
      const end = run.at(-1).at;
      const parts = [...new Set(run.filter((x) => end - x.at <= rules.quietHours * HOUR).map((x) => x.i))];
      const told = (ids) => new Set(run.filter((x) => ids.includes(x.i)).map((x) => x.w)).size;
      if (parts.length < 2 || told(parts) < rules.runWitnesses || parts.some((i) => told([i]) >= rules.runWitnesses)) continue;
      const posts = parts.flatMap((i) => {
        const g = groups[i].posts.filter((p) => !taken.has(p));
        const here = g.filter((p) => strikeSpots(headOf(p)).includes(city));
        // Mostly about this city: it comes whole. Else only its reports on the city.
        return here.length * 2 >= g.length ? g : here.filter((p) => timeOf(p) >= run[0].at && timeOf(p) <= end);
      });
      if (!posts.length) continue;
      for (const p of posts) taken.add(p);
      strikes.push({ first: Math.min(...parts), posts });
    }
  }
  if (!strikes.length) return groups;
  // Each joined storyline sits where its first part was; the rest keep their order.
  const out = [];
  groups.forEach((g, i) => {
    for (const s of strikes) if (s.first === i) out.push({ posts: s.posts, matched: true });
    const left = g.posts.filter((p) => !taken.has(p));
    if (left.length === g.posts.length) out.push(g);
    else if (left.length) out.push({ ...g, posts: left });
  });
  return out.filter((g) => g.posts.length);
}
