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
// Rule-based, no AI. Browser-safe: no Node imports.

import { attributedSides, CONFLICTS, independenceOf, ownStrikeReporter, roleOf } from './credibility.js?v=6e6c65f7a4';
import { wordsOf } from './similar.js?v=6e6c65f7a4';

const MIN = 60_000;
const HOUR = 60 * MIN;
export const SAME_STRIKE = { withinMinutes: 30, quietHours: 6, denialHours: 6, blastMinutesBefore: 30, blastHours: 6, witnesses: 2 };

// Cities that get struck, with their other spellings. Cities only: a country
// or a region ("Crimea", "Gaza") is too wide to be one event.
const CITIES = {
  Beirut: ['dahiyeh', 'dahieh', 'dahiya'], Tyre: [], Sidon: [], Baalbek: [], Nabatieh: ['nabatiyeh'],
  Haifa: [], 'Tel Aviv': [], Jerusalem: [], Eilat: [], Beersheba: ['beer sheva'],
  Rafah: [], 'Khan Younis': ['khan yunis'], Jabalia: [], 'Gaza City': [], Nablus: [], Jenin: [],
  Tehran: [], Isfahan: [], 'Bandar Abbas': [], Bushehr: [], 'Kharg Island': [], Abadan: [], Asaluyeh: [], Tabriz: [], Natanz: [],
  Damascus: [], Aleppo: [], Baghdad: [], Erbil: ['irbil'], Sanaa: ["sana'a", 'sana’a'], Hodeidah: ['hudaydah', 'hodeida'], Taiz: [], Aden: [],
  Riyadh: [], Jeddah: [], Dubai: [], 'Abu Dhabi': [], Doha: [], Manama: [], 'Kuwait City': [],
  Kyiv: ['kiev'], Kharkiv: [], Odesa: ['odessa'], Zaporizhzhia: [], Kherson: [], Mykolaiv: [], Poltava: [], Dnipro: [], Sumy: [], Lviv: [], 'Kryvyi Rih': [], Pokrovsk: [], Kramatorsk: [], Chernihiv: [], Ternopil: [],
  Moscow: [], Belgorod: [], Bryansk: [], Kursk: [], Rostov: [], Novorossiysk: [], Volgograd: [], Samara: [], Syzran: [], Kstovo: [], 'Ust-Luga': [], Primorsk: [], Engels: [], Krasnodar: [], Afipsky: [], Sevastopol: [], Taganrog: [], Votkinsk: [],
  Kabul: [], Peshawar: [],
};
const CITY_RE = Object.entries(CITIES)
  .map(([name, also]) => ({ name, re: new RegExp(`\\b(?:${[name, ...also].join('|')})\\b`, 'i') }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** The cities a headline names, by one spelling, in alphabetical order. */
export function strikePlaces(text) {
  return CITY_RE.filter((c) => c.re.test(text)).map((c) => c.name);
}

// "Attack" is left out: a grenade attack in Beirut is not a strike on Beirut.
const STRIKE_RE = /\b(?:(?:air ?)?strikes?|struck|bomb(?:s|ed|ing)|shell(?:s|ed|ing)|(?:drones?|missiles?|rockets?) hits?)\b/i;
const BLAST_RE = /\b(?:blasts?|explosions?)\b/i;
// An explosion that is no strike.
const OTHER_BLAST_RE = /\b(?:gas|grenades?|car|suicide|firework\w*|port|anniversary|accident\w*|boiler|bombers?|IED|roadside)\b/i;
// Before the strike word: it hasn't happened, or this is a reaction to it.
const NOT_NEW_RE = /\b(?:threat\w*|warn\w*|vow\w*|plans?|could|may|might|would|will|if|condemn\w*|denounc\w*|protest\w*|mourn\w*|demand\w*|urge\w*|after|following|since|calls? for)\b/i;

const DENIAL_RE = new RegExp([
  // "denies carrying out strikes", "denies that the IDF carried out", "denies involvement"
  "\\bden(?:y|ies|ied|ying)\\s+(?:that\\s+)?(?:[\\w'’-]+\\s+){0,4}?(?:carrying out|carried out|conducting|conducted|launching|launched|striking|struck|bombing|bombed|(?:any )?(?:involvement|responsibility|role)|being behind|(?:was|is) behind)\\b",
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
  if (!conflict || !DENIAL_RE.test(head) || !(STRIKE_RE.test(head) || /\b(?:blasts?|explosions?|attacks?|shell)\b/i.test(head))) return null;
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
  const m = STRIKE_RE.exec(head);
  return Boolean(m) && !DENIAL_RE.test(head) && !NOT_NEW_RE.test(head.slice(0, m.index));
}

/** Does this item report explosions that a strike there could have caused? */
function reportsBlast(p) {
  const head = headOf(p);
  const m = BLAST_RE.exec(head);
  return Boolean(m) && !STRIKE_RE.test(head) && !DENIAL_RE.test(head) && !OTHER_BLAST_RE.test(head) && !NOT_NEW_RE.test(head.slice(0, m.index));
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
    const cities = strikePlaces(headOf(p));
    const denied = posts.some((q) => q !== p && reportsStrike(q)
      && timeOf(q) >= timeOf(p) - SAME_STRIKE.denialHours * HOUR && timeOf(q) <= timeOf(p) + HOUR
      && (!cities.length || strikePlaces(headOf(q)).some((c) => cities.includes(c))));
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
  const cities = strikePlaces(headOf(from));
  if (cities.length) return strikePlaces(headline).some((c) => cities.includes(c)) ? side : null;
  const words = new Set(wordsOf(headOf(from)));
  return new Set(wordsOf(headline).filter((w) => words.has(w))).size >= 2 ? side : null;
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
      const strike = STRIKE_RE.test(head);
      const blast = reportsBlast(p);
      if (!strike && !blast && !DENIAL_RE.test(head)) continue;
      const cities = strikePlaces(head);
      if (!cities.length || Number.isNaN(timeOf(p))) continue;
      if (isStrikeDenial(p)) { denials.push({ at: timeOf(p), i, cities }); continue; }
      if (blast) { if (witnessOf(p)) blasts.push({ at: timeOf(p), i, cities }); continue; }
      const w = strike && witnessOf(p);
      if (!w) continue;
      for (const c of cities) {
        if (!byCity.has(c)) byCity.set(c, []);
        byCity.get(c).push({ at: timeOf(p), i, w, report: reportsStrike(p) });
      }
    }
  });
  if (!byCity.size) return groups;
  // A storyline already reporting strikes in the hours before (without naming
  // the city) may be about this one: leave it alone. Otherwise its older
  // reports are about something else, and only those on this city join.
  const busy = (i, from) => groups[i].posts.some((p) => {
    const at = timeOf(p);
    return at < from && from - at <= rules.quietHours * HOUR && STRIKE_RE.test(headOf(p)) && witnessOf(p);
  });
  const taken = new Set(); // posts moved to a strike's own storyline
  const strikes = [];
  for (const [city, mentions] of byCity) {
    mentions.sort((a, b) => a.at - b.at);
    let last = -Infinity;
    for (const m of mentions) {
      const quiet = m.at - last > rules.quietHours * HOUR;
      last = m.at;
      if (!quiet || !m.report) continue;
      const near = mentions.filter((x) => x.report && x.at >= m.at && x.at - m.at <= rules.withinMinutes * MIN && !busy(x.i, m.at));
      const deny = denials.filter((d) => d.cities.includes(city) && d.at >= m.at && d.at - m.at <= rules.denialHours * HOUR && !busy(d.i, m.at));
      const start = m.at - rules.blastMinutesBefore * MIN;
      const enough = new Set(near.map((x) => x.w)).size >= rules.witnesses;
      const heard = !enough ? [] : blasts.filter((b) => b.cities.includes(city) && b.at >= start && b.at - m.at <= rules.blastHours * HOUR && !busy(b.i, m.at));
      const from = new Set([...near, ...deny, ...heard].map((x) => x.i));
      if (from.size < 2 || (!enough && !(near.length && deny.length))) continue;
      const posts = [...from].flatMap((i) => {
        const g = groups[i].posts.filter((p) => !taken.has(p));
        // A storyline that began with this strike comes whole.
        const older = g.some((p) => timeOf(p) < start && witnessOf(p));
        return older ? g.filter((p) => timeOf(p) >= start && strikePlaces(headOf(p)).includes(city)) : g;
      });
      for (const p of posts) taken.add(p);
      strikes.push({ first: Math.min(...from), posts });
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
