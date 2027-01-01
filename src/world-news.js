// Breaking and Hot beyond our topics (26 Dec 2026, the editor's pick:
// "leadership changes, any country, plus big world news").
//
// The topic tree looks for wars and conflicts, so on 10 Dec 2026 a new Israeli
// prime minister matched no topic and never reached the Breaking check, while
// every big channel led with it. This reads all the outlets' reports, on topic
// or not, and adds two rules to the ones in live.js:
//
//   leadership  a country's leader or government comes in, goes or is removed.
//               2+ independent outlets report the change within an hour of each
//               other (30 minutes until 28 Dec 2026): Breaking for an hour. An
//               election result counts from the exit polls.
//   big         5+ of the big general outlets (BIG) carry it within 6 hours,
//               one of them in the last 2: Hot. Sport, show business, royals and
//               holiday stories don't count.
//   grave       3+ of them within 12 hours are enough when people were killed or a disaster
//               struck, and no topic of ours covers it (a bombing in Pakistan
//               that killed 27 stayed at 3 on 24 Dec 2026, and outlets
//               reach far-off disasters hours apart): Hot.
//
// A story our topics do cover is filed under its topic. The rest go under the
// 'world-news' node, which has no words of its own and no place on the map;
// `region` says which of our regions it is in, if any.
//
// Rules only, no AI, no Telegram. Runs in Node (the push service, the map's
// views, the storyline tracker).

import { independenceOf } from './credibility.js?v=4d5ef2c1e5';
import { cleanHeadline, headlineOf, isAnalysis, isEventText, looksLikeHeadline, storyCard, taggedBreaking, tallyOf, trail, witnessOf } from './live.js?v=4d5ef2c1e5';
import { USA, WORLD } from './places.js?v=4d5ef2c1e5';
import { wordsOf } from './similar.js?v=4d5ef2c1e5';
import { buildStorylines, isOpinion } from './storylines.js?v=4d5ef2c1e5';

const HOUR = 3_600_000;
export const WORLD_NODE = 'world-news';
export const WORLD_RULES = {
  lookbackHours: 24, withinMinutes: 60, witnesses: 2, lastsMinutes: 60, // leadership
  big: 5, grave: 3, graveHours: 12, windowHours: 6, activeHours: 2,
  threshold: 0.18, // a looser wording match than the map's: a split story would never reach the bar
};

/** The big general outlets, by affiliation: what they all carry is big news. */
export const BIG = new Set(['Reuters', 'Associated Press', 'BBC', 'CNN', 'Al Jazeera', 'Guardian', 'New York Times', 'Washington Post', 'NBC News', 'CBS News', 'ABC News',
  'USA Today', 'Wall Street Journal', 'Bloomberg', 'Financial Times', 'France 24', 'DW', 'Euronews', 'NPR', 'Independent', 'Sky News']);

const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const anyOf = (list) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'iu');

// Countries places.js leaves out, mostly the word for their people.
const MORE = ['philippine', 'filipino', 'malaysian', 'serbian', 'croatian', 'slovak', 'slovakian', 'slovenian', 'moldovan', 'armenian', 'azerbaijani', 'estonian', 'latvian', 'lithuanian', 'belarusian',
  'bosnia', 'bosnian', 'kosovo', 'albania', 'albanian', 'north macedonia', 'montenegro', 'cyprus', 'malta', 'icelandic', 'bulgarian', 'canada', 'canadian', 'mexico', 'mexican', 'greenland',
  'libyan', 'tunisian', 'algerian', 'moroccan', 'sudanese', 'south sudan', 'ethiopian', 'kenyan', 'ghanaian', 'south african', 'congolese', 'somali', 'uganda', 'ugandan', 'rwanda', 'rwandan', 'tanzania', 'zambia', 'zimbabwe',
  'mozambique', 'angola', 'namibia', 'botswana', 'madagascar', 'malawi', 'burundi', 'cameroon', 'gabon', 'chad', 'mali', 'niger', 'burkina faso', 'senegal', 'guinea', 'guinea-bissau', 'gambia', 'sierra leone', 'liberia', 'ivory coast', 'togo', 'benin',
  'iraqi', 'kuwaiti', 'qatari', 'bahraini', 'omani', 'yemeni', 'jordan', 'jordanian', 'palestinian', 'knesset',
  'indian', 'bangladeshi', 'sri lankan', 'nepali', 'nepalese', 'indonesian', 'thai', 'vietnamese', 'cambodia', 'cambodian', 'laos', 'singaporean', 'mongolia', 'kazakhstan', 'uzbekistan', 'kyrgyzstan', 'tajikistan', 'turkmenistan', 'turkey', 'maldives', 'fiji', 'papua new guinea',
  'ecuadorian', 'bolivian', 'haitian', 'panamanian', 'guatemalan', 'honduran', 'salvadoran', 'nicaraguan', 'paraguay', 'uruguay', 'costa rica', 'dominican republic', 'jamaica', 'trinidad and tobago', 'guyana', 'suriname'];
const FOREIGN_RE = anyOf([...WORLD, ...MORE]);
const US_RE = anyOf(USA);

// Our regions, by the countries in them (the map's own regions).
const REGION_RE = {
  'middle-east': anyOf(['israel', 'israeli', 'knesset', 'palestinian', 'gaza', 'lebanon', 'lebanese', 'syria', 'syrian', 'iraq', 'iraqi', 'iran', 'iranian', 'saudi', 'yemen', 'yemeni', 'kuwait', 'kuwaiti', 'qatar', 'qatari', 'bahrain', 'bahraini', 'oman', 'omani', 'uae', 'emirates', 'jordan', 'jordanian', 'egypt', 'egyptian', 'turkey', 'türkiye', 'turkish']),
  'eastern-europe': anyOf(['ukraine', 'ukrainian', 'russia', 'russian', 'kremlin', 'belarus', 'belarusian', 'poland', 'polish', 'estonia', 'estonian', 'latvia', 'latvian', 'lithuania', 'lithuanian', 'finland', 'finnish', 'moldova', 'moldovan', 'romania', 'romanian', 'hungary', 'hungarian', 'slovakia', 'slovak', 'czech']),
  'east-asia': anyOf(['china', 'chinese', 'taiwan', 'taiwanese', 'hong kong', 'japan', 'japanese', 'korea', 'korean', 'philippines', 'philippine', 'filipino']),
  'latin-america': anyOf(['cuba', 'cuban', 'venezuela', 'venezuelan', 'mexico', 'mexican', 'haiti', 'haitian', 'colombia', 'colombian', 'brazil', 'brazilian', 'argentina', 'argentine', 'chile', 'chilean', 'peru', 'ecuador', 'bolivia', 'panama', 'honduras', 'guatemala', 'el salvador', 'nicaragua', 'paraguay', 'uruguay']),
};

const TITLE = "(?:prime ministers?|premier|presidents?|vice[- ]presidents?|PM|VP|chancellor|supreme leader|chief justice|monarch|king|queen|emperor)";
// "Ousted Bangladeshi PM Hasina plans to return": the change is old news. Cut before looking.
const PAST_RE = new RegExp(`\\b(?:former|ex[- ]|ousted|deposed|late|then[- ]|outgoing|impeached|jailed|convicted)\\s*(?:[\\p{L}'’.-]+\\s+){0,2}?${TITLE}\\b`, 'giu');
// "The PM's chief of staff resigns": somebody else's job.
const THEIR_RE = new RegExp(`\\b${TITLE}['’]s\\s+(?!resignation|ouster|removal)`, 'giu');
// Between a verb and the title it acts on, nothing that starts another thought.
const GAP = "(?:(?!\\b(?:after|of|for|before|amid|when|while|to visit)\\b).){0,60}";
const CHANGE_RES = [
  // a leader comes in
  new RegExp(`\\b${TITLE}\\b.{0,80}\\b(?:sworn in|takes? office|took office|takes? power)\\b`, 'iu'),
  new RegExp(`\\b(?:sworn in|swears? in|takes? office|took office|elects?|elected|re-?elected|appointed|confirmed|approved|becomes?|became|names?|named|voted in)\\b${GAP}\\b${TITLE}\\b(?!\\s+(?:to|of (?!the (?:republic|country)))\\b)`, 'iu'),
  new RegExp(`\\b(?:wins?|won|loses?|lost|survives?)\\b.{0,30}\\b(?:confidence vote|vote of (?:no[- ])?confidence|no-confidence vote)\\b`, 'iu'),
  new RegExp('\\b(?:parliament|knesset|lawmakers|mps|legislature|assembly)\\b.{0,30}\\b(?:approves?|backs|votes? in|confirms?|swears? in)\\b.{0,40}\\bgovernment\\b', 'iu'),
  new RegExp('\\b(?:wins?|won|loses?|lost|concedes?|conceded)\\b.{0,40}\\b(?:presidential|general|parliamentary|national|snap|federal)\\b.{0,12}\\b(?:election|vote|runoff|run-off)\\b', 'iu'),
  new RegExp('\\b(?:wins?|won)\\b.{0,20}\\bpresidency\\b', 'iu'),
  // a leader or a government goes
  new RegExp(`\\b${TITLE}\\b.{0,60}\\b(?:resigns?|resigned|steps? down|stepped down|quits?|ousted|unseated|toppled|overthrown|deposed|impeached|removed from office|abdicates?|assassinated|flees|fled|announces? (?:his |her |their )?resignation)\\b`, 'iu'),
  new RegExp(`\\b(?:resigns?|resigned|steps? down|stepped down|quits?)\\b.{0,12}\\bas\\b.{0,30}\\b${TITLE}\\b`, 'iu'),
  new RegExp(`\\b(?:ousts?|ousting|unseats?|unseating|topples?|toppling|impeach(?:es)?|replac(?:es|ed|ing)|succeeds?|accepts? (?:the )?resignation of|removes?|removing|dismiss(?:es)?|sacks?|captures?|captured)\\b${GAP}\\b${TITLE}\\b`, 'iu'),
  new RegExp(`\\bconvicts?\\b.{0,40}\\b${TITLE}\\b.{0,80}\\b(?:remov\\w+|office|impeach\\w*)\\b`, 'iu'),
  new RegExp('\\b(?:government|coalition)\\b.{0,30}\\b(?:collapses?|collapsed|falls|toppled|resigns?|resigned|loses? (?:its )?majority)\\b', 'iu'),
  new RegExp('\\b(?:quits?|leaves?|pulls? out of|withdraws? from|withdraws? support (?:for|from))\\b.{0,50}\\b(?:government|(?:ruling|governing) coalition)\\b', 'iu'),
  new RegExp('\\b(?:military|army|soldiers|junta)\\b.{0,40}\\b(?:seizes? power|takes? power|coup)\\b', 'iu'),
];
// The title, then a name in capitals, then the word: "President X dies", not "President X says 10 died".
const DIES_RE = new RegExp(`\\b(?:[Pp]rime [Mm]inister|[Pp]resident|[Cc]hancellor|[Ss]upreme [Ll]eader|PM|King|Queen)(?:\\s+\\p{Lu}[\\p{L}'’.-]+){0,4}\\s+(?:has |is |was |confirmed )?(?:dies|died|dead|assassinated|killed(?=\\s+(?:in|by|during)\\b|\\s*$))`, 'u');
const MONARCH_RE = /\b(?:King|Queen|Emperor)\s+\p{Lu}\p{Ll}+\s+[IVX]+\s+(?:has )?(?:dies|died|dead|abdicates)\b/u;
// Before the change: not yet, or somebody's reaction to it.
const NOT_YET_RE = /\b(?:would|could|may|might|should|can|will|if|to|set|expected|poised|likely|ahead of|before|hopes?|wants?|urged?s?|told|asked|refus\w+|pressure\w*|demands?|calls?|vows?|plans?|threatens?|warns?|says|said|bid|race|who|what|why|how|whether|congratulat\w+|welcomes?|reacts?|hails?|mourns?|meets?|days? after|weeks? after|since|not|never|no|willing\w*|ready|offers?)\b/iu;
const NOT_NEWS_RE = /\?\s*$|\b(?:explained|explainer|analysis|opinion|what (?:to|we) know|timeline|profile|years? (?:ago|after|since)|last (?:month|year)|anniversary)\b|^\s*(?:who|what|why|how|when)\b/iu;
// A club, a company or a college has a president too.
const NOT_STATE_RE = /\b(?:university|college|club|fifa|uefa|ioc|olympic|bank|corp|inc|company|union|association|federation|foundation|congress north america|student (?:union|council|body|government)|board|airline|magazine|opposition party|party elects|party names|network|studio|episode|film|series|season)\b/iu;

// A national election's result as outlets first give it, from exit polls (28 Dec
// 2026: "Serbia's Saičić set to win presidential election, exit polls suggest").
const RESULT_RE = /\b(?:(?:set|projected|on course|on track) to win|declares? victory)\b.{0,60}\b(?:presidency|(?:presidential|general|parliamentary|national|snap|federal) (?:election|vote|runoff|run-off))\b/iu;
// Before the vote it is only a forecast.
const FORECAST_RE = /(?<!\bexit )\bpolls?\b|\b(?:surveys?|forecasts?|bookmakers|odds|could|may|might|if|ahead of|before|falsely)\b/iu;

/** Does this headline report a country's leader or government changing? */
export function isLeadershipChange(text) {
  const t = String(text || '').replace(PAST_RE, ' ')
    .replace(THEIR_RE, ' ')
    .replace(/\b(votes?|voted) to\b/gi, '$1')
    .replace(/\bto (resign|step down)\b/gi, '$1'); // announced: "Trudeau to step down as prime minister"
  if (MONARCH_RE.test(t)) return true;
  if (NOT_NEWS_RE.test(t) || NOT_STATE_RE.test(t) || !(FOREIGN_RE.test(t) || US_RE.test(t))) return false;
  if (DIES_RE.test(t)) return true;
  if (RESULT_RE.test(t) && !FORECAST_RE.test(t)) return true;
  return CHANGE_RES.some((re) => {
    const m = re.exec(t);
    if (!m) return false;
    // Everything up to the change word itself: "Israel's parliament to vote", "Zelensky congratulates…".
    const verb = m[0].search(/\b(?:sworn|swears?|takes?|took|elect\w*|re-?elected|appointed|confirm\w*|approve[sd]?|becomes?|became|named|voted?s?|wins?|won|loses?|lost|survives?|backs|concede[sd]?|resign\w*|steps?|stepped|quits?|oust\w*|unseat\w*|toppl\w*|overthrown|deposed|impeach\w*|removed?s?|removing|abdicates?|assassinated|replac\w*|succeeds?|accepts?|convicts?|collapse[sd]?|falls|names?|flees|fled|announces?|dismiss\w*|sacks?|captured?s?|leaves?|pulls?|withdraws?|seizes?|coup)\b/iu);
    return !NOT_YET_RE.test(t.slice(0, m.index + Math.max(0, verb)));
  });
}

const SOFT_RE = /\b(?:christmas|xmas|santa|new year'?s|easter|thanksgiving|halloween|holiday (?:shopping|season)|stores? (?:are )?open|supermoon|pope(?:'s)? (?:christmas|easter)|lottery|powerball|royals?|royal family|king charles|queen camilla|prince(?:ss)? (?:harry|william|kate|andrew)|duchess|meghan|movie|film|box office|album|concert|actor|actress|singer|rapper|celebrity|oscars?|grammys?|emmys?|golden globes?|netflix|hbo|tv series|season finale|review|recipe|horoscope|nfl|nba|nhl|mlb|fifa|world cup|super bowl|premier league|champions league|olympics?|playoffs?|quarterback|touchdown|striker|goalkeeper|grand slam|wimbledon|formula 1|f1|grand prix|ufc|boxing|chess)\b/i;

// Three or more dead or missing, or a disaster by name. One death is left to the 5-outlet bar.
const MANY = "(?:(?!(?:19|20)\\d\\d\\b)(?:[3-9]|\\d{2,3}|\\d{1,3},\\d{3})|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:a )?dozens?|scores|hundreds|thousands|several|multiple)";
const GRAVE_RES = [
  new RegExp(`\\b${MANY}\\b[^.;:]{0,30}\\b(?:killed|dead|die|dies|died|deaths|missing|drown(?:ed)?)\\b`, 'iu'),
  new RegExp(`\\b(?:kills?|killed|killing|death toll)\\b[^.;:]{0,35}\\b${MANY}\\b(?!\\s*(?:years?|months?|weeks?|days?|hours?|-year))`, 'iu'),
  /\b(?:earthquake|tsunami|massacre|mass shooting|suicide bomb\w*|(?:plane|train|ferry|helicopter|bus) (?:crash(?:es)?|derails?|sinks?|capsizes?)|dam (?:collapses?|bursts?)|volcano erupts)\b/iu,
];
// The court case, the inquiry or the anniversary, not the event.
const AFTER_RE = /\b(?:trial|court|judge|jury|sentenc\w*|convict\w*|charged|pleads?|lawsuit|sues?|inquiry|report finds|study|anniversary|remember\w*|decades?|years? (?:ago|after|since|later)|could|may|might|would|drill|film|book)\b/iu;

/** Does this headline report many deaths or a disaster? */
export function isGrave(text) {
  const t = String(text || '');
  return !NOT_NEWS_RE.test(t) && !AFTER_RE.test(t) && GRAVE_RES.some((re) => re.test(t));
}

/** An outlet whose own report counts towards a leadership change: independent or public. */
const isWitness = (v) => ['independent', 'public'].includes(v.independence || independenceOf(v));

/** Outlets only: independent, public or one of the BIG ones (Al Jazeera, France 24), no opinion, no Telegram, no replies. */
export function countsForWorld(p) {
  const v = p.voice;
  return Boolean(v) && Number(v.tier) === 1 && !v.telegram && !p.telegram && !p.isReply
    && (isWitness(v) || BIG.has(v.affiliation)) && !isOpinion(p);
}

const timeOf = (p) => Date.parse(p.createdAt);
const outletOf = (p) => p.voice.affiliation;
const headOf = (p) => (p.source === 'news' && p.title) || headlineOf(p);

/** Share of a story's outlets with a headline (or its first lines) matching `test`. */
function shareOf(posts, test) {
  const all = new Set(posts.map(outletOf));
  return new Set(posts.filter((p) => test(`${headOf(p)} ${p.text || ''}`.slice(0, 300))).map(outletOf)).size / all.size;
}

/** The region a story is in: named by more than half its outlets, the most named one. */
export function regionOfStory(posts) {
  const best = Object.entries(REGION_RE).map(([id, re]) => ({ id, n: shareOf(posts, (t) => re.test(t.replace(/\bnew mexico\b/gi, ' '))) })).sort((a, b) => b.n - a.n)[0];
  return best.n > 0.5 ? best.id : null;
}

/** The topic more than half of a story's posts are about, or null when it is outside our topics. */
function topicOf(posts, h, region) {
  const counts = new Map();
  for (const p of posts) {
    const id = h.classify(p, 'politics', p.voice)[0]?.id;
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (total <= posts.length / 2) return null;
  const [id] = [...counts].sort((a, b) => b[1] - a[1])[0];
  // "Philippine Senate convicts VP Duterte" is not the US Congress.
  const us = id === 'us-politics' || h.ancestors(id).includes('us-politics');
  if (us && shareOf(posts, (t) => FOREIGN_RE.test(t) && !US_RE.test(t)) > 0.5) return null;
  if (us && region && shareOf(posts, (t) => US_RE.test(t)) < 0.5) return null;
  return id;
}

const MIN_SHARED = 3; // content words a report must share with the story's headline

/**
 * The story at the heart of a loosely matched group: the headline most outlets'
 * reports agree with, and only the reports that do. The loose match joined
 * "Australia's east coast battered by Christmas storms" to a US storm 9 outlets
 * carried (replay of 25 Dec 2026), and its headline must never stand for them.
 * A leadership change is always told by a headline that reports it.
 * Null when no usable headline is recent enough.
 */
function coreOf(s, now, rules) {
  const t = +now;
  const posts = s.posts.filter((p) => timeOf(p) <= t + 5 * 60_000);
  const usable = posts.filter((p) => t - timeOf(p) < rules.windowHours * HOUR)
    .map((p) => ({ p, h: cleanHeadline(headOf(p), p) }))
    .filter(({ h }) => looksLikeHeadline(h) && h.length <= 160 && !/(?:…|\.\.\.|\?)$/.test(h));
  const change = usable.filter(({ p, h }) => isWitness(p.voice) && isLeadershipChange(h));
  const words = new Map(posts.map((p) => [p, new Set(wordsOf(`${headOf(p)} ${p.text || ''}`.slice(0, 400)))]));
  const wire = (p) => Number(['Reuters', 'Associated Press'].includes(outletOf(p)));
  // Most big outlets, then most outlets, then a news agency's, then the earliest.
  const better = (a, b) => (a.big - b.big || a.all - b.all || wire(a.lead) - wire(b.lead) || timeOf(b.lead) - timeOf(a.lead)) > 0;
  let best = null;
  for (const { p, h } of change.length ? change : usable) {
    const mine = [...new Set(wordsOf(h))];
    const near = posts.filter((q) => q === p || mine.filter((w) => words.get(q).has(w)).length >= MIN_SHARED);
    const x = { lead: p, headline: h, near, big: new Set(near.map(outletOf).filter((o) => BIG.has(o))).size, all: new Set(near.map(outletOf)).size };
    if (!best || better(x, best)) best = x;
  }
  if (!best) return null;
  const times = best.near.map(timeOf);
  const ids = new Set(best.near.map((p) => p.did));
  const voices = (s.voices || []).filter((v) => best.near.some((p) => p.voice === v) || ids.has(v.did));
  return {
    ...s,
    lead: best.lead,
    headline: best.headline,
    posts: best.near,
    voices,
    sources: [...new Set(best.near.map(outletOf))],
    firstSeen: new Date(Math.min(...times)).toISOString(),
    lastSeen: new Date(Math.max(...times)).toISOString(),
  };
}

/** 'breaking' | 'hot' | null for one story. */
export function worldAlertOf(s, now, { rules = WORLD_RULES, onTopic } = {}) {
  const t = +now;
  if (s.status === 'disputed' || s.status === 'claimed') return null; // as in live.js
  const upTo = s.posts.filter((p) => timeOf(p) <= t + 5 * 60_000).sort((a, b) => timeOf(a) - timeOf(b));
  const recent = upTo.filter((p) => t - timeOf(p) < rules.windowHours * HOUR);
  const change = upTo.filter((p) => isWitness(p.voice) && isLeadershipChange(headOf(p)));
  if (change.length) {
    // Any hour, not only the one after the first report: results come in outlet by outlet.
    const seen = new Map();
    for (const p of change) {
      seen.set(witnessOf(p) || outletOf(p), timeOf(p));
      if ([...seen.values()].filter((x) => timeOf(p) - x <= rules.withinMinutes * 60_000).length < rules.witnesses) continue;
      if (t - timeOf(p) < rules.lastsMinutes * 60_000) return { kind: 'breaking', leadership: true, at: timeOf(p) };
      break;
    }
  }
  const big = new Set(recent.map(outletOf).filter((o) => BIG.has(o)));
  // onTopic undefined: not worked out yet, so nothing is ruled out on it.
  const lately = upTo.filter((p) => t - timeOf(p) < rules.graveHours * HOUR);
  const grave = onTopic !== true && new Set(lately.filter((p) => isGrave(headOf(p))).map(outletOf)).size >= 2
    && new Set(lately.map(outletOf).filter((o) => BIG.has(o))).size >= rules.grave;
  if ((!grave && big.size < rules.big) || !recent.some((p) => BIG.has(outletOf(p)) && t - timeOf(p) < rules.activeHours * HOUR)) return null;
  // "Christmas ceasefire collapses" is news on a topic of ours; "Pope's Christmas message" isn't, even if it names Gaza.
  const events = new Set(recent.filter((p) => isEventText(headOf(p))).map(outletOf)).size;
  if (!grave && !change.length && !(onTopic !== false && events >= 2) && shareOf(recent, (x) => SOFT_RE.test(x)) >= 0.5) return null;
  return { kind: 'hot', leadership: change.length >= 2 };
}

/**
 * The world's Breaking and Hot stories at `now`, in alertNews' shape.
 * @param {object} o
 * @param {Array}  o.posts      every post and article, each with its `voice`, whatever its topic
 * @param {object} o.hierarchy
 * @param {Date}   o.now
 * @returns {Array} Breaking first; `topicId` is a topic of ours or WORLD_NODE, `region` one of our regions or null,
 *   `s` the storyline itself (for the tracker)
 */
export function worldAlerts({ posts, hierarchy: h, now, rules = WORLD_RULES }) {
  const t = +now;
  if (!h.nodes.has(WORLD_NODE)) return [];
  const recent = posts.filter((p) => t - timeOf(p) < rules.lookbackHours * HOUR && timeOf(p) <= t + 5 * 60_000 && countsForWorld(p));
  return buildStorylines(recent, { textMatch: { threshold: rules.threshold } })
    .filter((s) => worldAlertOf(s, now, { rules })) // before the slower steps
    .map((s) => coreOf(s, now, rules))
    .filter((s) => s && worldAlertOf(s, now, { rules }))
    .map((s) => {
      const region = regionOfStory(s.posts);
      const topicId = topicOf(s.posts, h, region) || WORLD_NODE;
      return { s, region, topicId, a: worldAlertOf(s, now, { rules, onTopic: topicId !== WORLD_NODE }) };
    })
    .filter((x) => x.a)
    .map(({ s, a, region, topicId }) => {
      const { headline } = s;
      const outlets = new Set(s.posts.map((p) => witnessOf(p)).filter(Boolean)).size;
      return {
        id: s.lead.uri,
        kind: a.kind,
        world: true,
        ...(a.leadership ? { leadership: true } : {}),
        headline,
        url: s.lead.url,
        outlets,
        names: [...new Set(s.posts.map(outletOf))].sort((x, y) => BIG.has(y) - BIG.has(x)).slice(0, 3),
        uris: s.posts.map((p) => p.uri),
        tally: tallyOf(s),
        status: s.status,
        firstSeen: s.firstSeen,
        ...(a.at ? { brokeAt: new Date(a.at).toISOString() } : {}),
        topicId,
        region,
        topicLabel: topicId === WORLD_NODE && region ? h.get(region).label : h.get(topicId).label,
        trail: topicId === WORLD_NODE ? (region ? [region] : []) : trail(h, topicId).map((x) => x.id),
        story: { ...storyCard(s), headline },
        s,
      };
    })
    // Outlets weighing old news, with nothing new to tell (30 Dec 2026: "How Marco Rubio's ambition to change Cuba led to this moment").
    .filter((b) => !isAnalysis(b.headline))
    .sort((x, y) => Number(y.kind === 'breaking') - Number(x.kind === 'breaking') || y.outlets - x.outlets);
}

/**
 * What the big outlets are carrying at `now`, flagged by us or not: stories 3+
 * of them reported within 6 hours, or one marked BREAKING itself. For the
 * comparison with our own alerts (server/compare.js), never shown to readers.
 */
export function bigStories({ posts, hierarchy: h, now, atLeast = 3, rules = WORLD_RULES }) {
  const t = +now;
  const recent = posts.filter((p) => t - timeOf(p) < rules.lookbackHours * HOUR && timeOf(p) <= t + 5 * 60_000 && countsForWorld(p));
  const out = [];
  for (const g of buildStorylines(recent, { textMatch: { threshold: rules.threshold } })) {
    if (!g.posts.some((p) => BIG.has(outletOf(p)))) continue;
    const s = coreOf(g, now, rules);
    if (!s) continue;
    const big = s.posts.filter((p) => BIG.has(outletOf(p)));
    const inWindow = new Set(big.filter((p) => t - timeOf(p) < rules.windowHours * HOUR).map(outletOf));
    const tagged = [...new Set(big.filter((p) => t - timeOf(p) < rules.windowHours * HOUR && taggedBreaking(p.text || p.title)).map(outletOf))];
    if (!big.length) continue;
    if (inWindow.size < atLeast && !tagged.length) continue;
    const region = regionOfStory(s.posts);
    const topic = topicOf(s.posts, h, region);
    out.push({
      headline: s.headline,
      url: s.lead.url,
      big: [...inWindow],
      peak: inWindow.size,
      tagged,
      topic,
      region,
      leadership: s.posts.some((p) => isLeadershipChange(headOf(p))),
      soft: !topic && shareOf(s.posts, (x) => SOFT_RE.test(x)) >= 0.5,
      firstSeen: new Date(Math.min(...big.map(timeOf))).toISOString(),
      lastSeen: s.lastSeen,
      uris: s.posts.map((p) => p.uri),
    });
  }
  return out;
}

/**
 * A world story ready for the storyline store (server/stories.js): only the
 * reports no topic of ours covers, so it never swallows a storyline we already
 * keep. Null when fewer than two are left.
 */
export function storedStory(b, h) {
  if (b.topicId !== WORLD_NODE) return null;
  const posts = b.s.posts.filter((p) => !h.classify(p, 'politics', p.voice).length).map((p) => ({ ...p, topicId: WORLD_NODE }));
  if (posts.length < 2) return null;
  return { ...b.s, posts, lead: posts.find((p) => p.uri === b.s.lead.uri) || posts[0], conflict: null };
}

/** Every post and article of a snapshot with its voice, whatever its topic. */
export function snapshotPosts(snap, voices, news) {
  const byHandle = new Map(voices.filter((v) => v.handle).map((v) => [v.handle, v]));
  return [
    ...(snap.posts || []).map((p) => ({ ...p, voice: byHandle.get(String(p.handle || '').toLowerCase()) })),
    ...(news?.posts || []).map((p) => ({ ...p, voice: news.voices.get(p.did) })),
  ].filter((p) => p.voice);
}
