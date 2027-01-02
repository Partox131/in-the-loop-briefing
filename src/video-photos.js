// Photos of the people a video's story names (19 Dec 2026, after the Fort Emergency
// videos: real, credited photos of leaders beside the map). Only free photos from
// Wikimedia Commons (public domain, CC0, CC BY, CC BY-SA), always credited on screen
// and in the caption, and always marked as file photos, never as pictures of the event.
// No news footage, no agency photos.
//
// Pure helpers here (test/video-photos.test.js); tools/video-photos.cjs fetches them
// when the video is made (GitHub Actions can reach Wikimedia; it skips a photo it can't get).

/** Words in a story's text -> the English Wikipedia article whose lead photo is that person. */
export const PEOPLE = [
  [/\bNetanyahu\b/, 'Benjamin Netanyahu'], [/\bEisenkot\b/, 'Gadi Eisenkot'], [/\b(?:Israel )?Katz\b(?=.*\b(?:Israel|defen[cs]e)\b)/i, 'Israel Katz'],
  [/\bPutin\b/, 'Vladimir Putin'], [/\bLavrov\b/, 'Sergey Lavrov'], [/\bPeskov\b/, 'Dmitry Peskov'],
  [/\bZelensk(?:yy|y|iy)\b/, 'Volodymyr Zelenskyy'], [/\bZaluzhn(?:yi|y)\b/, 'Valerii Zaluzhnyi'], [/\bSyrskyi\b/, 'Oleksandr Syrskyi'], [/\bSybiha\b/, 'Andrii Sybiha'],
  [/\bTrump\b/, 'Donald Trump'], [/\bVance\b/, 'JD Vance'], [/\bRubio\b/, 'Marco Rubio'], [/\bHegseth\b/, 'Pete Hegseth'], [/\bWitkoff\b/, 'Steve Witkoff'],
  [/\bAli Khamenei\b/, 'Ali Khamenei'], [/\bKhamenei\b/, 'Mojtaba Khamenei'] /* supreme leader since March 2026 */, [/\bPezeshkian\b/, 'Masoud Pezeshkian'], [/\bAraghchi\b/, 'Abbas Araghchi'],
  [/\bErdo[gğ]an\b/, 'Recep Tayyip Erdoğan'], [/\b(?:al-)?Sharaa\b/, 'Ahmed al-Sharaa'], [/\bQassem\b/, 'Naim Qassem'],
  [/\bXi\b(?: Jinping)?/, 'Xi Jinping'], [/\bWang Yi\b/, 'Wang Yi'], [/\bLai Ching-te\b|\bPresident Lai\b/, 'Lai Ching-te'], [/\bKim Jong Un\b/, 'Kim Jong Un'],
  [/\bTakaichi\b/, 'Sanae Takaichi'], [/\bLee Jae[- ]myung\b/, 'Lee Jae-myung'],
  [/\bMaduro\b/, 'Nicolás Maduro'], [/\bD[ií]az-Canel\b/, 'Miguel Díaz-Canel'], [/\bSheinbaum\b/, 'Claudia Sheinbaum'], [/\bPetro\b(?=.*Colombia)|\bGustavo Petro\b/, 'Gustavo Petro'], [/\bLula\b/, 'Luiz Inácio Lula da Silva'],
  [/\bStarmer\b/, 'Keir Starmer'], [/\bMacron\b/, 'Emmanuel Macron'], [/\bMerz\b/, 'Friedrich Merz'], [/\bMeloni\b/, 'Giorgia Meloni'], [/\bTusk\b/, 'Donald Tusk'],
  [/\bvon der Leyen\b/, 'Ursula von der Leyen'], [/\bKallas\b/, 'Kaja Kallas'], [/\bRutte\b/, 'Mark Rutte'], [/\bGuterres\b/, 'António Guterres'],
  [/\bModi\b/, 'Narendra Modi'], [/\bCarney\b/, 'Mark Carney'], [/\bLukashenko\b/, 'Alexander Lukashenko'], [/\bOrb[aá]n\b/, 'Viktor Orbán'],
];

/** The article for the first person a text names (in reading order), or null. */
export function personOf(text) {
  const t = String(text || '');
  let best = null;
  for (const [re, title] of PEOPLE) {
    const m = t.match(re);
    if (m && (!best || m.index < best.i)) best = { i: m.index, title };
  }
  return best ? best.title : null;
}

/** Licences we use: public domain, CC0, CC BY and CC BY-SA (any version). Not NC, not ND, not fair use. */
export function freeLicence(short) {
  const s = String(short || '').trim();
  if (/\b(?:NC|ND)\b|non-?commercial|no ?deriv/i.test(s)) return false;
  return /^(?:public domain|pd\b|pd-|cc0|cc[- ]zero|cc[- ]by(?:-sa)?(?:[- ]\d(?:\.\d)?)?(?:[- ][a-z]{2,3})?$)/i.test(s);
}

/** The author from Commons' Artist field (HTML): plain text, short. */
export function cleanArtist(html) {
  let t = String(html || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
  // the video's font draws Latin, Cyrillic and Greek; for another script use the author's own Latin spelling in brackets
  if (/[^\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{P}\p{N}\p{Z}\p{S}]/u.test(t)) {
    const latin = t.match(/\(([\p{Script=Latin}][^()]*)\)/u);
    t = latin ? latin[1].replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim() : 'Wikimedia Commons';
  }
  return t.length > 48 ? `${t.slice(0, 46).replace(/\s+\S*$/, '')}…` : t;
}

/** One credit line: "Gadi Eisenkot: Author (CC BY-SA 4.0)"; public domain needs no author. */
export function creditOf({ name, artist, licence }) {
  const pd = /public domain|^pd|cc0|zero/i.test(licence || '');
  return `${name}: ${[!pd && artist ? artist : '', licence].filter(Boolean).join(', ')}`.replace(/: $/, '');
}

/**
 * A 500 px wide copy of a Commons file on upload.wikimedia.org from its original URL
 * (upload.wikimedia.org/wikipedia/commons/3/37/Name.jpg -> .../commons/thumb/3/37/Name.jpg/500px-Name.jpg).
 * 500 is one of Wikimedia's standard sizes, served without being made on demand. Null for other types.
 */
export function thumbOf(url, width = 500) {
  const m = String(url || '').split('?')[0].match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f]\/[0-9a-f]{2})\/([^/]+\.(?:jpe?g|png))$/i);
  return m ? `${m[1]}/thumb/${m[2]}/${m[3]}/${width}px-${m[3]}` : null;
}
