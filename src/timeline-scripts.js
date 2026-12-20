// The played stories of the Timelines section (docs/research/timelines-visual-recap.md):
// one hand-written script per story, a list of moments. Each moment has a
// date, a day number, a title, a caption, its sources, a camera box
// (west, south, east, north) and the "acts" the player draws on the map:
// marks, hits, flights (arc), ground pushes, held land (area), zones and
// ships sailing (sail). Written by hand with sources and approved by the editor
// before they join; Telegram text never goes through AI.
//
// Sides (4 Dec 2026): the country the story happens in is indigo ('a'),
// the other side is ink ('b'). Israel, Gaza and Lebanon tints no country.
//
// Used by the player (public/timeline-player.html) and by the chapter pages
// (build/timeline-pages.js). Ported from the mock-up in
// docs/mockups/timelines/mockup/recap/index.html.

const A = 'a', B = 'b';

function iran() {
const A = 'b', B = 'a'; // the country the story happens in is indigo, the other side is ink (4 Dec 2026)
// Places (longitude, latitude)
const TEH = [51.39, 35.69], KAR = [50.97, 35.83], QOM = [50.88, 34.64], KSH = [47.07, 34.31], TBZ = [46.29, 38.08], SHZ = [52.53, 29.59],
  BSH = [50.84, 28.97], URM = [45.07, 37.55], ZNJ = [48.48, 36.67], ILM = [46.42, 33.64], MNB = [57.08, 27.13],
  ISR = [34.95, 31.5], TLV = [34.78, 32.08], FLEET = [61.2, 21.6], UDEID = [51.31, 25.12], MANAMA = [50.59, 26.22],
  SALEM = [47.52, 29.35], ARIFJAN = [48.1, 28.88], PSAB = [47.58, 24.06], LW = [48.7, 33.2], LS = [53.7, 28.5], LK = [49.6, 31.3],
  QESHM = [55.9, 26.75], BEIRUT = [35.5, 33.89], BAGHDAD = [44.36, 33.31], SANAA = [44.2, 15.35];
const LANE = [[52.5, 26.9], [54.5, 26.3], [55.8, 26.35], [56.55, 26.62], [57.0, 25.9], [58.3, 25.0], [60.5, 24.0]];
const BLOCKADE = [[57.5, 24.75], [58.8, 24.85], [60.2, 24.6], [61.5, 24.35]];
const CLOSED = [[56.3, 27.0], [56.42, 26.4]];
const blockade = (t = 0, out, quiet) => [
  { type: 'zone', pts: BLOCKADE, side: A, t, out },
  { type: 'mark', icon: 'warship', at: [58.3, 24.55], t: t + .5, out },
  { type: 'mark', icon: 'warship', at: [60.7, 24.2], t: t + .8, out, label: quiet ? '' : 'US blockade of Iranian ports', lp: 'b' },
];
const parked = (t = 0) => [[53.6, 26.55], [54.7, 26.2], [55.35, 26.42]].map((at, i) => ({ type: 'mark', icon: 'tanker', at, t: t + i * .25, size: .8 }));

const SCENES = [
  { day: 0, date: '27 Feb 2026', eye: 'The day before', title: 'Talks are still going on',
    text: "Iran and the United States are talking about Iran's nuclear programme. The US has its largest force in the region since 2003. About 68 ships a day pass through the Strait of Hormuz.",
    nums: [['68 a day', 'ships through Hormuz'], ['$71.32', 'a barrel of Brent oil']],
    src: 'In the Loop background notes; IMF PortWatch and US EIA via The Boston Report.',
    cam: [43, 19, 64, 39], dur: 9, acts: [
      { type: 'mark', icon: 'dome', at: TEH, t: 1.2, label: 'Tehran', lp: 'r' },
      { type: 'mark', icon: 'carrier', at: FLEET, t: 1.8, label: 'US Navy', tag: 'position illustrative', lp: 'b' },
      { type: 'mark', icon: 'warship', at: [59.4, 23.2], t: 2.2 },
      { type: 'sail', icon: 'tanker', path: LANE, t: 2.4, d: 6 },
      { type: 'sail', icon: 'tanker', path: [...LANE].reverse(), t: 3.4, d: 6 },
      { type: 'note', at: [56.5, 26.6], t: 3, label: 'Strait of Hormuz', lp: 't' },
    ] },
  { day: 1, date: '28 Feb 2026', eye: 'Day 1 · about 7 am in Tehran', title: 'The first strikes',
    text: "US and Israeli strikes hit Tehran and more than ten other places: command sites, air defences, missile and drone launch sites, airfields. Iran's Supreme Leader, Ali Khamenei, is killed.",
    chips: [['disputed', 'Disputed', "Deaths at the girls' school in Minab: at least 51 (Al Jazeera) to about 175 (later counts by Iranian media, cited by the Council on Foreign Relations)."]],
    src: 'Al Jazeera (places hit); US Central Command via USNI News (kinds of target); Britannica.',
    cam: [33, 21, 64, 40], dur: 11, acts: [
      { type: 'mark', icon: 'jet', at: ISR, t: 1.1, label: 'Israeli aircraft', lp: 'b', side: A },
      { type: 'mark', icon: 'carrier', at: FLEET, t: 1.1, label: 'US ships and aircraft', tag: 'position illustrative', lp: 'b', side: A },
      { type: 'arc', from: ISR, to: TEH, side: A, icon: 'jet', t: 2, d: 2.3, bend: .2 },
      { type: 'arc', from: FLEET, to: TEH, side: A, icon: 'missile', t: 2.1, d: 2.2, bend: -.16 },
      { type: 'hit', at: TEH, side: A, t: 4.3, big: true, label: 'Tehran', sub: 'Khamenei is killed', lp: 'r' },
      { type: 'arc', from: ISR, to: KSH, side: A, icon: 'jet', t: 3.2, d: 1.6, bend: .16, hit: { label: 'Kermanshah', lp: 't' } },
      { type: 'arc', from: ISR, to: TBZ, side: A, icon: 'jet', t: 3.7, d: 1.8, bend: .22, hit: { label: 'Tabriz', lp: 't' } },
      { type: 'arc', from: ISR, to: QOM, side: A, icon: 'jet', t: 4.4, d: 2, bend: .1, hit: { label: 'Qom', lp: 'b' } },
      { type: 'arc', from: FLEET, to: SHZ, side: A, icon: 'missile', t: 3.4, d: 1.7, bend: -.14, hit: { label: 'Shiraz', lp: 'r' } },
      { type: 'arc', from: FLEET, to: BSH, side: A, icon: 'missile', t: 4, d: 1.9, bend: -.2, hit: { label: 'Bushehr', lp: 'l' } },
      { type: 'hit', at: KAR, side: A, t: 5.2 }, { type: 'hit', at: URM, side: A, t: 5.6, label: 'Urmia', lp: 'l' },
      { type: 'hit', at: ZNJ, side: A, t: 6 }, { type: 'hit', at: ILM, side: A, t: 6.3 },
      { type: 'hit', at: MNB, side: A, t: 7, label: 'Minab', sub: "a girls' school is hit", lp: 'r', lpPhone: 'l' },
    ] },
  { day: 1, date: '28 Feb 2026', eye: 'Day 1 · within hours', title: 'Iran fires back across the region',
    text: 'Missiles and drones are fired at Israel and at US bases in Qatar, Bahrain, Kuwait and Saudi Arabia. Groups Iran backs in Lebanon, Iraq and Yemen join in.',
    chips: [['disputed', 'Disputed', "Missiles on the first day: about 170 at Israel (Israel's army), and at least 247 at the UAE, Bahrain and Qatar (Long War Journal). Saudi Arabia reported only interceptions."]],
    src: "FDD's Long War Journal, with Bloomberg counts for Qatar and Bahrain; In the Loop background notes.",
    cam: [33, 13, 62, 38], dur: 12, acts: [
      { type: 'mark', icon: 'launcher', at: LW, t: 1.1, side: B, size: .8 }, { type: 'mark', icon: 'launcher', at: LS, t: 1.1, side: B, size: .8, label: 'Launch sites', tag: 'positions illustrative', lp: 'r' },
      { type: 'mark', icon: 'launcher', at: LK, t: 1.1, side: B, size: .8 },
      { type: 'arc', from: LW, to: TLV, side: B, icon: 'missile', t: 2, d: 2.2, bend: -.2, hit: { label: 'Israel', lp: 'b' } },
      { type: 'arc', from: LW, to: [35.1, 32.7], side: B, icon: 'drone', t: 2.6, d: 2.6, bend: -.3 },
      { type: 'arc', from: LS, to: UDEID, side: B, icon: 'missile', t: 3, d: 1.5, bend: .25, hit: { label: 'Al Udeid, Qatar', sub: '65 missiles, 12 drones', lp: 'r' } },
      { type: 'arc', from: LS, to: MANAMA, side: B, icon: 'drone', t: 3.5, d: 1.6, bend: -.3, hit: { label: 'Manama, Bahrain', sub: '45 missiles, 9 drones', lp: 'l' } },
      { type: 'arc', from: LK, to: SALEM, side: B, icon: 'missile', t: 4.2, d: 1.2, bend: .3, hit: { label: 'Kuwait', sub: 'Ali Al Salem, Camp Arifjan', lp: 'l' } },
      { type: 'arc', from: LK, to: ARIFJAN, side: B, icon: 'drone', t: 4.6, d: 1.3, bend: -.3, hit: {} },
      { type: 'arc', from: LS, to: PSAB, side: B, icon: 'missile', t: 5.2, d: 1.8, bend: .22, hit: { label: 'Prince Sultan Air Base', sub: 'Saudi Arabia, intercepted', lp: 'b' } },
      { type: 'pulse', at: BEIRUT, side: B, t: 7.4, label: 'Lebanon', lp: 't' }, { type: 'pulse', at: BAGHDAD, side: B, t: 7.9, label: 'Iraq', lp: 't' },
      { type: 'pulse', at: SANAA, side: B, t: 8.4, label: 'Yemen', sub: 'groups Iran backs join in', lp: 'b' },
    ] },
  { day: 3, date: '1 to 2 Mar 2026', eye: 'Days 2 and 3', title: 'The Strait of Hormuz closes',
    text: 'Attacks on merchant ships begin on 1 March. A day later Iran\'s Revolutionary Guards confirm the strait is closed. Much of the world\'s oil passes through it.',
    src: 'US Congressional Research Service; Council on Foreign Relations.',
    cam: [51, 22.5, 61.5, 29.6], dur: 10, acts: [
      { type: 'sail', icon: 'tanker', path: LANE.slice(0, 5), t: 1.2, d: 2.6, stay: true },
      { type: 'hit', at: [57.0, 25.9], side: B, t: 3.8, label: 'Merchant ships attacked', tag: 'positions illustrative', lp: 'r' },
      { type: 'mark', icon: 'tanker', at: [58.0, 25.2], t: 3.4, size: .8 }, { type: 'hit', at: [58.0, 25.2], side: B, t: 4.8 },
      { type: 'zone', pts: CLOSED, side: B, t: 5.6 }, { type: 'note', at: [56.2, 27.05], t: 6, label: 'Closed', lp: 't', big: true },
      ...parked(6.6),
    ] },
  { day: 9, date: '8 Mar 2026', eye: 'Day 9', title: 'A new Supreme Leader',
    text: "Mojtaba Khamenei, Ali Khamenei's son, is named Supreme Leader. The strikes go on.",
    src: 'In the Loop background notes.',
    cam: [44, 31, 58, 39], dur: 7, acts: [
      { type: 'mark', icon: 'dome', at: [51.39, 35.2], t: 1.3, size: 1.5, label: 'Tehran', sub: 'Mojtaba Khamenei, the new Supreme Leader', lp: 'b' },
    ] },
  { day: 40, date: '8 Apr 2026', eye: 'Day 40', title: 'A ceasefire, then a blockade',
    text: 'A two-week ceasefire starts. Talks in Islamabad on 11 and 12 April end without a deal, and on 13 April the US Navy starts stopping ships going to or from Iranian ports.',
    nums: [['$138', 'a barrel in early April, the peak'], ['Day 45', 'the US blockade begins']],
    chips: [['note', 'Note', 'Some sources date the ceasefire 7 April.']],
    src: 'In the Loop background notes; US Congressional Research Service; US EIA via The Boston Report.',
    cam: [46, 21, 64, 37], dur: 11, acts: [
      ...parked(0), { type: 'zone', pts: CLOSED, side: B, t: 0 },
      { type: 'note', at: [54, 32.6], t: 1.4, label: 'Ceasefire', big: true, lp: 'c' },
      { type: 'mark', icon: 'talks', at: [62.2, 33.7], t: 3.6, label: 'Islamabad →', sub: 'talks end without a deal', lp: 'b' },
      ...blockade(6),
    ] },
  { day: 110, date: '17 Jun 2026', eye: 'Day 110', title: 'The Islamabad Memorandum',
    text: 'Iran and the United States sign a memorandum meant to end both sides\' blockades, and tankers start moving again.',
    src: 'In the Loop background notes; US Congressional Research Service.',
    cam: [50, 22, 62, 30], dur: 9, acts: [
      ...blockade(0, 2.4), { type: 'zone', pts: CLOSED, side: B, t: 0, out: 2.4 },
      { type: 'mark', icon: 'talks', at: [60.6, 28.6], t: 1.2, label: 'Signed in Islamabad', lp: 'b' },
      { type: 'sail', icon: 'tanker', path: LANE, t: 3, d: 5.5 }, { type: 'sail', icon: 'tanker', path: LANE, t: 4.4, d: 5.5 },
      { type: 'sail', icon: 'tanker', path: [...LANE].reverse(), t: 3.6, d: 5.5 },
    ] },
  { day: 130, date: '7 to 8 Jul 2026', eye: 'Days 130 and 131', title: 'The truce ends',
    text: 'Ships in Hormuz are attacked again on 7 July, and the next day President Trump says the truce is over. On 14 July the US blockade is back.',
    src: 'In the Loop background notes; Wikipedia, "2026 Iran war ceasefire" and "2026 Strait of Hormuz crisis".',
    cam: [50, 22, 62, 30], dur: 10, acts: [
      { type: 'sail', icon: 'tanker', path: LANE.slice(0, 4), t: 1, d: 2, stay: true },
      { type: 'hit', at: [56.55, 26.62], side: B, t: 3.1, label: 'Ships attacked in Hormuz', tag: 'positions illustrative', lp: 't' },
      { type: 'mark', icon: 'tanker', at: [57.4, 25.6], t: 2.6, size: .8 }, { type: 'hit', at: [57.4, 25.6], side: B, t: 4.1 },
      ...blockade(6.2),
    ] },
  { day: 263, date: '17 Nov 2026', eye: 'Day 263', title: 'Strikes on Qeshm Island',
    text: 'US jets strike an Iranian missile site on Qeshm Island, at the mouth of the strait. Iranian drones keep hitting Bahrain and Kuwait.',
    src: 'In the Loop background notes.',
    cam: [46, 22.5, 61.5, 31], dur: 10, acts: [
      ...blockade(0, undefined, true), ...parked(0),
      { type: 'mark', icon: 'launcher', at: QESHM, t: 1.2, side: B },
      { type: 'mark', icon: 'carrier', at: [60.3, 22.9], t: 1.2, side: A, label: 'US Navy', tag: 'position illustrative', lp: 'b' },
      { type: 'arc', from: [60.3, 22.9], to: QESHM, side: A, icon: 'jet', t: 2.2, d: 2, bend: -.22, hit: { label: 'Qeshm Island', sub: 'missile site struck', lp: 't', big: true } },
      { type: 'arc', from: [52.2, 28.6], to: MANAMA, side: B, icon: 'drone', t: 5, d: 1.8, bend: .25, hit: { label: 'Bahrain', lp: 'l' } },
      { type: 'arc', from: [50.6, 30.2], to: [47.9, 29.3], side: B, icon: 'drone', t: 5.6, d: 1.6, bend: -.3, hit: { label: 'Kuwait', lp: 'l' } },
    ] },
  { day: 293, date: '17 Dec 2026', eye: 'Day 293', title: 'There is no ceasefire',
    text: 'Fighting is at a lower level than in the spring, but ships are still being hit, at least six tankers in two days in mid-December after Iran said it would break the US blockade, and only a trickle gets through. Qatari mediators were in Tehran on 20 November.',
    nums: [['3.7 a day', 'ships through Hormuz (was 68)'], ['$83.33', 'a barrel of oil (was $71.32)'], ['3,636', 'killed in Iran in five weeks (HRANA)'], ['25 · 71', 'US troops · people in Israel killed']],
    src: 'In the Loop background notes, each figure with its own source and date there.',
    cam: [33, 13, 64, 40], dur: 9, last: true, acts: [...blockade(0), ...parked(0), { type: 'zone', pts: CLOSED, side: B, t: 0 }] },
];
const LAST_DAY = 293;
const ORDER = [10, 20, 30, 60, 70, 120, 150, 160, 180, 200];
SCENES.forEach((sc, i) => { sc.o = ORDER[i]; sc.key = true; });
const HORMUZ_SHUT = [...parked(0), { type: 'zone', pts: CLOSED, side: B, t: 0 }];
const MORE = [
  { o: 40, day: 2, date: '1 Mar 2026', eye: 'Day 2', title: 'The first American deaths',
    text: 'An Iranian drone hits a US base at Port Shuaiba in Kuwait and kills six American troops, the first US deaths of the war.',
    src: 'ABC News timeline of the first month.',
    cam: [44, 22.5, 58, 31.5], dur: 7, acts: [
      { type: 'mark', icon: 'base', at: [48.15, 29.03], t: 1.1, size: .8 },
      { type: 'arc', from: [50.4, 30.4], to: [48.15, 29.03], side: B, icon: 'drone', t: 1.8, d: 1.6, bend: -.3, hit: { label: 'Port Shuaiba, Kuwait', sub: 'six US troops killed', lp: 'r' } },
    ] },
  { o: 50, day: 3, date: '2 Mar 2026', eye: 'Day 3', title: 'Hezbollah joins the war',
    text: 'Hezbollah, the armed group Iran backs in Lebanon, starts attacking northern Israel.',
    chips: [['note', 'Note', 'Some sources date this 1 March.']],
    src: 'ABC News timeline of the first month.',
    cam: [32.5, 30.5, 39.5, 35.5], dur: 7, acts: [
      { type: 'mark', icon: 'launcher', at: [35.55, 33.4], t: 1.1, side: B, size: .8, label: 'Southern Lebanon', tag: 'position illustrative', lp: 'r' },
      { type: 'arc', from: [35.55, 33.4], to: [35.2, 32.85], side: B, icon: 'missile', t: 2, d: 1.2, bend: .35, hit: { label: 'Northern Israel', lp: 'l' } },
      { type: 'arc', from: [35.55, 33.4], to: [35.55, 32.95], side: B, icon: 'drone', t: 2.6, d: 1.3, bend: -.4, hit: {} },
    ] },
  { o: 80, day: 13, date: '12 Mar 2026', eye: 'Day 13', title: 'Fuel tanks burn in Bahrain',
    text: "An Iranian strike sets fuel storage tanks on fire in Muharraq, the part of Bahrain where its international airport is.",
    src: 'Wikipedia, "2026 in Bahrain".',
    cam: [46, 23.5, 57, 31], dur: 7, acts: [
      ...HORMUZ_SHUT,
      { type: 'arc', from: [52.3, 28.5], to: [50.63, 26.27], side: B, icon: 'drone', t: 1.6, d: 1.6, bend: .28, hit: { label: 'Muharraq, Bahrain', sub: 'fuel tanks on fire', lp: 't' } },
      { type: 'arc', from: [52.6, 28.2], to: [50.63, 26.27], side: B, icon: 'drone', t: 2.2, d: 1.7, bend: -.2 },
    ] },
  { o: 90, day: 18, date: '17 Mar 2026', eye: 'Day 18', title: 'Ali Larijani is killed',
    text: "An Israeli strike in Tehran kills Ali Larijani, the head of Iran's Supreme National Security Council and one of its most powerful officials.",
    src: 'ABC News timeline of the first month.',
    cam: [33, 27, 60, 40], dur: 8, acts: [
      { type: 'mark', icon: 'jet', at: ISR, t: 1.1, side: A, label: 'Israeli aircraft', lp: 'b' },
      { type: 'arc', from: ISR, to: TEH, side: A, icon: 'jet', t: 1.8, d: 2.4, bend: .2, hit: { label: 'Tehran', sub: 'Ali Larijani is killed', lp: 'r', big: true } },
    ] },
  { o: 100, day: 23, date: '22 Mar 2026', eye: 'Day 23', title: 'A 48-hour ultimatum',
    text: 'President Trump gives Iran 48 hours to open the Strait of Hormuz or face strikes on its energy sites. The strait stays shut.',
    src: 'ABC News timeline of the first month.',
    cam: [50, 22, 62, 30], dur: 7, acts: [
      ...HORMUZ_SHUT, { type: 'note', at: [56.2, 27.05], t: 1.2, label: 'Still closed', lp: 't', big: true },
      { type: 'mark', icon: 'carrier', at: [60.6, 23.4], t: 1.6, side: A, label: 'US Navy', tag: 'position illustrative', lp: 'b' },
    ] },
  { o: 110, day: 39, date: '7 Apr 2026', eye: 'Day 39', title: 'Five weeks in',
    text: 'By now 3,636 people have been killed in Iran, 1,701 of them civilians, by a rights group\'s count. Oil has passed $138 a barrel, almost double its price before the war.',
    nums: [['3,636', 'killed in Iran (HRANA)'], ['$138', 'a barrel, was $71.32']],
    chips: [['note', 'Note', 'The $138 is the US EIA spot price. The Brent futures price peaked lower, at about $126.']],
    src: 'HRANA and US EIA, via The Boston Report (In the Loop background notes).',
    cam: [33, 13, 64, 40], dur: 7, acts: [...HORMUZ_SHUT] },
  { o: 130, day: 53, date: '21 Apr 2026', eye: 'Day 53', title: 'The ceasefire gets no end date',
    text: 'The two weeks run out. President Trump says the ceasefire is extended with no end date. The blockade stays.',
    chips: [['note', 'Note', 'The exact day comes from one source.']],
    src: 'Wikipedia, "2026 Iran war ceasefire".',
    cam: [46, 21, 64, 37], dur: 7, acts: [...HORMUZ_SHUT, ...blockade(0), { type: 'note', at: [54, 32.6], t: 1.2, label: 'Ceasefire extended', big: true, lp: 'c' }] },
  { o: 140, day: 69, date: '7 May 2026', eye: 'Day 69', title: 'US strikes during the ceasefire',
    text: 'While the ceasefire is still in place, the United States strikes military sites around Bandar Abbas and on Qeshm Island, in southern Iran. Large explosions are also reported in western Tehran.',
    src: 'Wikipedia, "7 May 2026 United States strikes on Iran".',
    cam: [44, 21, 64, 38], dur: 8, acts: [
      ...blockade(0, undefined, true),
      { type: 'mark', icon: 'carrier', at: FLEET, t: 1.1, side: A, label: 'US ships and aircraft', tag: 'position illustrative', lp: 'b' },
      { type: 'arc', from: FLEET, to: TEH, side: A, icon: 'jet', t: 1.8, d: 2.2, bend: -.16, hit: { label: 'Tehran', sub: 'explosions reported', lp: 'r' } },
      { type: 'pulse', at: [56.1, 27.0], side: A, t: 4.2, label: 'Bandar Abbas and Qeshm', lp: 't' },
    ] },
  { o: 170, day: 246, date: 'October 2026', eye: 'Days 216 to 246', title: 'The most attacks on ships so far',
    text: 'About 31 attacks on ships in and around Hormuz in one month, the most of the war.',
    src: 'UKMTO count, from In the Loop background notes.',
    cam: [50, 22, 62, 30], dur: 8, acts: [
      ...blockade(0, undefined, true), ...parked(0),
      ...[[56.6, 26.5], [57.1, 25.8], [57.7, 25.3], [56.2, 26.2], [58.4, 24.95], [55.6, 26.3], [57.4, 25.55]].map((at, i) => ({ type: 'hit', at, side: B, t: 1.4 + i * .55, })),
      { type: 'note', at: [58.6, 27.3], t: 2, label: 'About 31 attacks in a month', tag: 'positions illustrative', lp: 'c', big: true },
    ] },
  { o: 190, day: 266, date: '20 Nov 2026', eye: 'Day 266', title: 'Qatari mediators go to Tehran',
    text: 'Three days after the Qeshm strike, mediators from Qatar are in Tehran.',
    src: 'In the Loop background notes.',
    cam: [44, 23, 60, 38], dur: 7, acts: [
      { type: 'note', at: [51.5, 25.3], t: 1.1, label: 'Doha', lp: 'b' },
      { type: 'arc', from: [51.5, 25.3], to: [51.39, 35.3], side: 'n', icon: 'jet', t: 1.6, d: 2.4, bend: .12 },
      { type: 'mark', icon: 'talks', at: [51.39, 35.69], t: 4, label: 'Tehran', sub: 'Qatari mediators visit', lp: 'r' },
    ] },
  { o: 195, day: 280, date: '4 Dec 2026', eye: 'Day 280', title: 'A US F-16 goes down at Hormuz',
    text: 'A US Air Force F-16 goes down near the Strait of Hormuz and its pilot ejects near the coast of Oman. A drone boat picks the pilot up within the hour. Two days later the US military says another US aircraft targeted it by mistake.',
    chips: [['claim', 'Iran says', 'The jet was hit by mistake by another US F-16.'], ['claim', 'US says', 'A first look found "incorrect targeting by another US aircraft"; a full investigation goes on (CENTCOM, 6 Dec).']],
    src: 'CBS News; AP via PBS; Al Jazeera; Military Times; Stars and Stripes.',
    cam: [53.5, 23, 60.5, 28], dur: 8, acts: [
      ...blockade(0, undefined, true), ...parked(0),
      { type: 'mark', icon: 'jet', at: [56.75, 25.85], t: 1.2, side: A, label: 'F-16 goes down', sub: 'pilot ejects', tag: 'position approximate', lp: 'r', big: true },
      { type: 'note', at: [57.6, 24.4], t: 2.6, label: 'Oman', lp: 'b' },
    ] },
  { o: 197, day: 283, date: '7 Dec 2026', eye: 'Day 283', title: 'A Qatari gas tanker burns at Hormuz',
    text: 'A projectile hits the Umm Slal, a giant Qatari gas tanker, as it leaves the Strait of Hormuz, and sets it on fire. Its crew is safe. It is the seventh tanker reported attacked in four days.',
    chips: [['claim', 'Qatar says', 'Iran carried out the attack (foreign ministry, 8 Dec).'], ['note', 'Note', 'Qatar is the main go-between in the US-Iran talks.']],
    src: 'UKMTO, via gCaptain, Maritime Executive and Baird Maritime; Bloomberg via gCaptain.',
    cam: [53.5, 23, 60.5, 28], dur: 8, acts: [
      ...blockade(0, undefined, true), ...parked(0),
      { type: 'mark', icon: 'tanker', at: [56.4, 26.3], t: 1.2, size: .9 },
      { type: 'hit', at: [56.4, 26.3], side: B, t: 2.2, label: 'Umm Slal', sub: 'Qatari gas tanker on fire', tag: 'position approximate', lp: 'r', big: true },
      { type: 'note', at: [56.25, 26.18], t: 3, label: 'Khasab, Oman', lp: 'l' },
    ] },
  { o: 198, day: 292, date: '16 to 17 Dec 2026', eye: 'Days 292 and 293', title: 'Iran says it will break the blockade',
    text: 'Iran\'s top security official, Mohsen Rezaei, says the armed forces have been given "the first order to break the blockade". Over the next two days at least six tankers are hit in and around the Strait of Hormuz, and the Revolutionary Guards announce "a new phase" of controlling shipping there.',
    chips: [['claim', 'Iran says', 'The tankers hit mines on "fake and unauthorised routes" (Revolutionary Guards navy).'], ['claim', 'US says', '"The threats to break the blockade are hollow and not new" (CENTCOM).'], ['note', 'Note', 'Two more tankers were hit by drones near Iraq\'s Basra oil terminal. Oil rose about 4% on 17 December.']],
    src: 'UKMTO notices, via Euronews; ABC News; Reuters via The Nation.',
    cam: [53.5, 23, 60.5, 28], dur: 8, acts: [
      ...blockade(0, undefined, true), ...parked(0),
      { type: 'note', at: [57.9, 26.9], t: 1.1, label: '"First order to break the blockade"', lp: 'c', big: true },
      ...[[56.5, 26.4], [56.8, 26.05], [56.55, 25.2], [56.7, 25.05], [56.45, 24.95]].map((at, i) => ({ type: 'hit', at, side: B, t: 2.4 + i * .5 })),
      { type: 'note', at: [56.2, 25.1], t: 3.4, label: 'Off Fujairah', lp: 'l' },
      { type: 'note', at: [57.2, 26.3], t: 4.2, label: 'At least six tankers hit', sub: 'in two days', tag: 'positions illustrative', lp: 'r' },
    ] },
];
const ALL = [...SCENES, ...MORE].sort((a, b) => a.o - b.o);
const CHAPTERS = [['The start', 60], ['Five weeks', 110], ['Ceasefire', 140], ['The deal', 160], ['Since July', 999]];
for (const sc of ALL) sc.ch = CHAPTERS.findIndex(([, max]) => sc.o <= max);
return { ALL, LAST_DAY, CHAPTERS, focus: ['Iran'], labels: [['IRAN', [54.6, 32.3], 1], ['IRAQ', [43.2, 32.6]], ['SAUDI ARABIA', [44.5, 23.4]], ['TURKEY', [35.5, 38.8]], ['SYRIA', [38.4, 35]], ['EGYPT', [29.5, 26.5]], ['OMAN', [57.2, 21.2]], ['UAE', [54.4, 23.7]], ['YEMEN', [47.5, 15.6]], ['AFGHANISTAN', [63, 33.6]], ['PAKISTAN', [63.2, 27.6]]],
  legend: ['Iran and groups it backs', 'US and Israel', 'Routes and ship positions are illustrative'], crumb: 'Timelines · The war with Iran', dayZero: 'The day before', cta: '/?view=middle-east' };
}
function ukraine() {
  const DAY0 = Date.UTC(2022, 1, 24);
  const dn = (iso) => Math.round((Date.parse(iso + 'T00:00:00Z') - DAY0) / 864e5) + 1;
  const U = A, R = B; // Ukraine in the indigo, Russia in the ink
  const KYIV = [30.52, 50.45], KHARKIV = [36.23, 49.99], KHERSON = [32.62, 46.64], MARIUPOL = [37.55, 47.1], ODESA = [30.73, 46.48], LVIV = [24.03, 49.84],
    DNIPRO = [35.05, 48.46], BAKHMUT = [38.0, 48.59], AVDIIVKA = [37.75, 48.14], POKROVSK = [37.18, 48.28], IZIUM = [37.26, 49.21], KUPIANSK = [37.62, 49.71],
    LYMAN = [37.81, 48.99], SUDZHA = [35.27, 51.19], ROSTOV = [39.72, 47.23], MOSCOW = [37.62, 55.75], BUCHA = [30.22, 50.55], BRIDGE = [36.55, 45.3];
  const WHOLE = [22, 44, 41, 53.2], EAST = [34.2, 46.4, 40.8, 50.6];
  // Land Russia holds, drawn loosely on purpose (soft edge, trimmed to the coast). Not a survey.
  const SOUTH_EAST = [[32.0, 46.1], [32.2, 45.2], [33.3, 44.2], [35.0, 44.1], [36.9, 44.8], [37.2, 45.6], [38.6, 46.8], [40.4, 47.5], [40.5, 49.95]];
  const AREAS = {
    pre: [[[32.5, 46.25], [32.2, 45.2], [33.3, 44.2], [35.0, 44.1], [36.9, 44.8], [36.9, 45.6], [35.4, 45.75], [34.9, 46.2], [33.7, 46.25]], [[38.2, 47.0], [37.75, 47.6], [37.7, 48.0], [38.0, 48.3], [38.7, 48.72], [39.3, 48.75], [40.3, 48.95], [40.4, 47.5], [38.6, 46.8]]],
    north: [[[28.9, 51.8], [29.6, 50.65], [30.2, 50.5], [30.6, 50.78], [31.0, 50.62], [31.6, 50.9], [32.6, 50.6], [33.6, 50.4], [34.6, 50.3], [35.2, 50.5], [35.7, 51.3], [34.4, 52.6], [31.5, 52.5], [30.5, 51.6]]],
    peak: [[[35.9, 50.6], [36.4, 50.2], [36.9, 49.9], [36.7, 49.5], [37.0, 49.0], [37.6, 48.95], [38.2, 48.8], [38.0, 48.3], [37.6, 48.0], [37.3, 47.6], [36.8, 47.5], [36.2, 47.55], [35.4, 47.5], [34.6, 47.45], [33.6, 47.35], [32.9, 47.2], [32.3, 46.95], [31.9, 46.6], ...SOUTH_EAST, [38.5, 50.3], [37.5, 50.7]]],
    sep22: [[[38.0, 49.95], [37.95, 49.5], [38.1, 49.0], [38.3, 48.8], [38.05, 48.55], [37.9, 48.3], [37.65, 48.05], [37.4, 47.75], [36.9, 47.6], [36.2, 47.5], [35.6, 47.4], [35.0, 47.45], [34.5, 47.4], [33.6, 47.35], [32.9, 47.2], [32.3, 46.95], [31.9, 46.6], ...SOUTH_EAST]],
    nov22: [[[38.0, 49.95], [37.95, 49.5], [38.1, 49.0], [38.3, 48.8], [38.05, 48.55], [37.9, 48.3], [37.65, 48.05], [37.4, 47.75], [36.9, 47.6], [36.2, 47.5], [35.6, 47.4], [35.0, 47.45], [34.5, 47.4], [33.6, 46.9], [33.0, 46.65], [32.4, 46.5], [31.9, 46.35], ...SOUTH_EAST]],
    y24: [[[38.0, 49.95], [37.9, 49.5], [38.05, 49.0], [38.15, 48.8], [37.9, 48.6], [37.75, 48.35], [37.6, 48.15], [37.35, 47.8], [36.9, 47.6], [36.2, 47.5], [35.6, 47.4], [35.0, 47.45], [34.5, 47.4], [33.6, 46.9], [33.0, 46.65], [32.4, 46.5], [31.9, 46.35], ...SOUTH_EAST]],
    now: [[[38.0, 50.0], [37.75, 49.6], [37.9, 49.1], [38.0, 48.85], [37.75, 48.6], [37.5, 48.42], [37.1, 48.3], [36.85, 47.95], [36.6, 47.75], [36.2, 47.6], [35.6, 47.45], [35.0, 47.45], [34.5, 47.4], [33.6, 46.9], [33.0, 46.65], [32.4, 46.5], [31.9, 46.35], ...SOUTH_EAST]],
  };
  const held = (key, t = 0, out) => AREAS[key].map((pts) => ({ type: 'area', pts, side: R, t, out, clip: true }));
  const town = (at, label, by, extra = {}) => ({ type: 'note', at, label, dot: by, lp: 'r', t: 1.2, ...extra });
  const NOTES = 'In the Loop background notes';
  const ALL = [
    { o: 10, ch: 0, key: true, day: 0, dayText: '2014', date: 'Eight years earlier', eye: 'Before the invasion', title: 'Crimea and the Donbas',
      text: "After protests in Kyiv toppled a pro-Russian president, Russia seized and annexed Crimea and backed armed separatists in the Donbas, in Ukraine's east. Fighting there simmered for eight years.",
      src: NOTES + '.', cam: WHOLE, dur: 9, acts: [
        ...held('pre', 1.4), town(KYIV, 'Kyiv', U, { t: 1 }),
        { type: 'note', at: [34.3, 45.25], t: 2.2, label: 'Crimea', sub: 'annexed by Russia, 2014', lp: 'b', big: true },
        { type: 'note', at: [38.9, 48.1], t: 3.2, label: 'Donbas', sub: 'separatists Russia backs', lp: 't', big: true },
      ] },
    { o: 20, ch: 1, key: true, day: 1, date: '24 Feb 2022', eye: 'Day 1', title: 'The full-scale invasion',
      text: 'Russia invades from the north, the east and the south, and drives for Kyiv. Missiles hit cities across the country.',
      src: NOTES + '.', cam: WHOLE, dur: 11, acts: [
        ...held('pre'), town(KYIV, 'Kyiv', U, { t: .6 }), town(KHARKIV, 'Kharkiv', U, { t: .6 }), town(KHERSON, 'Kherson', U, { t: .6, lp: 'l', lpPhone: 'b' }), town(MARIUPOL, 'Mariupol', U, { t: .6, lp: 'b' }),
        { type: 'push', from: [30.0, 52.3], to: [30.3, 50.8], side: R, icon: 'tank', t: 1.6, d: 2.4, bend: .06 },
        { type: 'push', from: [33.4, 52.4], to: [32.0, 51.0], side: R, icon: 'tank', t: 2, d: 2.4, bend: -.06 },
        { type: 'push', from: [36.9, 50.9], to: [36.35, 50.15], side: R, icon: 'tank', t: 2.4, d: 1.8, bend: .08 },
        { type: 'push', from: [39.4, 48.9], to: [37.9, 49.0], side: R, icon: 'troops', t: 2.8, d: 2, bend: .08 },
        { type: 'push', from: [34.0, 45.9], to: [32.95, 46.7], side: R, icon: 'tank', t: 3.2, d: 2, bend: -.1 },
        { type: 'push', from: [34.8, 46.0], to: [36.9, 46.95], side: R, icon: 'tank', t: 3.6, d: 2.4, bend: .1 },
        { type: 'arc', from: [38.8, 52.6], to: KYIV, side: R, icon: 'missile', t: 5.6, d: 1.8, bend: .16, hit: {} },
        { type: 'arc', from: [39.6, 51.4], to: KHARKIV, side: R, icon: 'missile', t: 6.2, d: 1.2, bend: -.2, hit: {} },
        { type: 'arc', from: [33.6, 44.3], to: ODESA, side: R, icon: 'missile', t: 6.8, d: 1.6, bend: -.2, hit: { label: 'Odesa', lp: 'l' } },
      ] },
    { o: 25, ch: 1, day: dn('2022-04-01'), dayText: 'Spring 2022', date: 'March to May 2022', eye: 'The first three months', title: 'The siege of Mariupol',
      text: "Russian forces surround and bombard the port city of Mariupol. Ukraine's government says 90% of the city was destroyed and at least 20,000 people were killed.",
      chips: [['claim', 'Ukraine says', "Both figures are the Ukrainian government's."]],
      src: 'PBS NewsHour and AP timeline.', cam: [33.5, 45.3, 40.5, 49.6], dur: 8, acts: [
        ...held('peak'),
        { type: 'push', from: [38.5, 47.35], to: [37.75, 47.15], side: R, icon: 'tank', t: 1.4, d: 1.6, bend: .1 },
        { type: 'push', from: [36.3, 46.9], to: [37.3, 47.05], side: R, icon: 'tank', t: 1.8, d: 1.6, bend: -.1 },
        { type: 'hit', at: MARIUPOL, side: R, t: 3.6, big: true, label: 'Mariupol', sub: 'besieged and destroyed', lp: 't' },
      ] },
    { o: 30, ch: 1, key: true, day: dn('2022-03-29'), date: '29 Mar 2022', eye: 'Day 34', title: 'Russia pulls back from Kyiv',
      text: 'After five weeks Moscow announces it is pulling its forces back from Kyiv and the north. Peace talks open in Istanbul the same day and break down within weeks.',
      src: 'PBS NewsHour and AP timeline; ' + NOTES + '.', cam: [24, 44.3, 40, 53], dur: 10, acts: [
        ...held('north', 0, 3.2), ...held('peak'), town(KYIV, 'Kyiv', U, { t: .4, lp: 'l' }),
        { type: 'push', from: [30.45, 50.7], to: [30.2, 51.7], side: U, icon: 'troops', t: 2.6, d: 2, bend: .05 },
        { type: 'push', from: [31.6, 50.8], to: [32.9, 51.9], side: U, icon: 'troops', t: 3, d: 2, bend: -.05 },
        { type: 'note', at: [31.6, 52.25], t: 5.2, label: 'Russian forces leave the north', lp: 't', big: true },
        { type: 'mark', icon: 'talks', at: [30.6, 44.75], t: 6.4, label: '↓ Istanbul', sub: 'south of this map: peace talks', lp: 'r' },
      ] },
    { o: 35, ch: 2, day: dn('2022-04-03'), date: 'Early April 2022', eye: 'About day 40', title: 'Bucha',
      text: 'As Russian troops leave the towns around Kyiv, evidence of mass killings of civilians is found in Bucha and other places they had held.',
      src: 'PBS NewsHour and AP timeline.', cam: [27.3, 48.8, 33.8, 52.3], dur: 7, acts: [
        town(KYIV, 'Kyiv', U, { t: .4 }),
        { type: 'pulse', at: BUCHA, side: 'n', t: 1.4, label: 'Bucha', sub: 'mass killings found', lp: 'l', big: true },
      ] },
    { o: 40, ch: 2, day: dn('2022-04-14'), date: '14 Apr 2022', eye: 'Day 50', title: 'The Moskva sinks',
      text: "Russia's Black Sea flagship, the cruiser Moskva, sinks.",
      chips: [['disputed', 'Disputed', 'Why it sank: two Ukrainian missiles (Ukraine) or an ammunition explosion on board (Russia). So no missile is drawn.']],
      src: 'PBS NewsHour and AP timeline.', cam: [28.3, 44.1, 35.2, 47.4], dur: 8, acts: [
        ...held('peak'), town(ODESA, 'Odesa', U, { t: .4, lp: 't' }),
        { type: 'mark', icon: 'warship', at: [31.0, 45.15], t: 1.2, side: R },
        { type: 'hit', at: [31.0, 45.15], side: 'n', t: 2.8, big: true, label: 'Moskva', tag: 'position approximate', lp: 'b' },
      ] },
    { o: 50, ch: 2, key: true, day: dn('2022-09-10'), date: 'September 2022', eye: 'About day 200', title: 'Ukraine breaks through at Kharkiv',
      text: 'In three weeks Ukraine drives Russian forces out of most of the Kharkiv region and retakes Izium, Kupiansk and Lyman.',
      src: 'Associated Press timeline (via The Week and ABC).', cam: [34.3, 47.6, 40.6, 50.9], dur: 9, acts: [
        ...held('peak', 0, 4), ...held('sep22', 4), town(KHARKIV, 'Kharkiv', U, { t: .4, lp: 'l' }),
        { type: 'push', from: [36.7, 49.85], to: [37.55, 49.72], side: U, icon: 'tank', t: 1.6, d: 2, bend: -.08 },
        { type: 'push', from: [36.5, 49.5], to: [37.2, 49.23], side: U, icon: 'tank', t: 2, d: 2, bend: .08 },
        { type: 'push', from: [37.3, 48.75], to: [37.78, 48.97], side: U, icon: 'troops', t: 2.4, d: 2, bend: .1 },
        town(KUPIANSK, 'Kupiansk', U, { t: 4.2 }), town(IZIUM, 'Izium', U, { t: 4.5, lp: 'l' }), town(LYMAN, 'Lyman', U, { t: 4.8 }),
      ] },
    { o: 60, ch: 2, key: true, day: dn('2022-09-30'), date: '30 Sep 2022', eye: 'Day 219', title: 'Russia claims four regions',
      text: 'Russia says it has annexed Donetsk, Luhansk, Zaporizhzhia and Kherson. It does not fully control any of them.',
      src: NOTES + '.', cam: [30, 44.3, 41, 50.6], dur: 8, acts: [
        ...held('sep22'),
        { type: 'note', at: [39.0, 49.2], t: 1.4, label: 'Luhansk', sub: 'claimed', lp: 'c', big: true }, { type: 'note', at: [37.4, 48.0], t: 2, label: 'Donetsk', sub: 'claimed', lp: 'c', big: true },
        { type: 'note', at: [35.6, 47.2], t: 2.6, label: 'Zaporizhzhia', sub: 'claimed', lp: 'c', big: true }, { type: 'note', at: [33.4, 46.7], t: 3.2, label: 'Kherson', sub: 'claimed', lp: 'c', big: true },
      ] },
    { o: 70, ch: 2, day: dn('2022-10-08'), date: '8 Oct 2022', eye: 'Day 227', title: 'The Crimea bridge',
      text: "A truck bomb damages the bridge between Russia and Crimea. Putin blames Ukraine, and Russia answers with missile strikes on Ukraine's power plants.",
      src: 'Associated Press timeline (via The Week and ABC).', cam: WHOLE, dur: 10, acts: [
        ...held('sep22'),
        { type: 'hit', at: BRIDGE, side: 'n', t: 1.4, big: true, label: 'Crimea bridge', sub: 'truck bomb', lp: 'b' },
        { type: 'arc', from: [39.4, 52.4], to: KYIV, side: R, icon: 'missile', t: 4, d: 1.8, bend: .16, hit: { label: 'Kyiv', lp: 'l' } },
        { type: 'arc', from: [39.9, 51.2], to: KHARKIV, side: R, icon: 'missile', t: 4.5, d: 1.2, bend: -.2, hit: {} },
        { type: 'arc', from: [39.6, 52.0], to: DNIPRO, side: R, icon: 'missile', t: 5, d: 1.7, bend: -.12, hit: {} },
        { type: 'arc', from: [33.4, 44.3], to: ODESA, side: R, icon: 'missile', t: 5.5, d: 1.6, bend: -.2, hit: {} },
        { type: 'arc', from: [39.2, 52.6], to: LVIV, side: R, icon: 'missile', t: 6, d: 2.4, bend: .12, hit: { label: 'Lviv', lp: 'b' } },
      ] },
    { o: 80, ch: 2, key: true, day: dn('2022-11-09'), date: '9 Nov 2022', eye: 'Day 259', title: 'Russia abandons Kherson',
      text: 'Russia orders its troops out of Kherson, the only regional capital it captured after the invasion. Days later the city is celebrating.',
      src: 'PBS NewsHour and AP timeline; Reuters and RTÉ photo reports.', cam: [29.8, 44.9, 36.8, 48.4], dur: 9, acts: [
        ...held('sep22', 0, 3.6), ...held('nov22', 3.6),
        { type: 'push', from: [32.1, 47.45], to: [32.55, 46.8], side: U, icon: 'troops', t: 1.6, d: 2, bend: .08 },
        { type: 'push', from: [33.3, 47.5], to: [33.3, 46.95], side: U, icon: 'tank', t: 2, d: 2, bend: -.06 },
        town(KHERSON, 'Kherson', U, { t: 4, sub: "back in Ukraine's hands", big: true, lp: 'b' }),
      ] },
    { o: 90, ch: 3, day: dn('2023-05-21'), date: '21 May 2023', eye: 'Day 452', title: 'Bakhmut',
      text: 'After months of fighting, Russia says it controls the city of Bakhmut.',
      chips: [['claim', 'Russia claims', 'Control of the city.']],
      src: 'Associated Press timeline (via The Week and ABC).', cam: EAST, dur: 7, acts: [
        ...held('nov22'), { type: 'push', from: [38.7, 48.62], to: [38.1, 48.6], side: R, icon: 'troops', t: 1.4, d: 2, bend: .05 },
        { type: 'hit', at: BAKHMUT, side: R, t: 3.4, big: true, label: 'Bakhmut', lp: 'l' },
      ] },
    { o: 95, ch: 3, day: dn('2023-06-08'), dayText: 'Summer 2023', date: 'June to autumn 2023', eye: 'Days 470 to about 600', title: "Ukraine's second counteroffensive",
      text: 'Ukraine attacks in the south and east. By the autumn it is over, with little change to the front line.',
      src: 'ABC News, key events of the second year.', cam: [32.5, 45.2, 40, 49.7], dur: 8, acts: [
        ...held('nov22'),
        { type: 'push', from: [35.75, 47.95], to: [35.82, 47.5], side: U, icon: 'tank', t: 1.4, d: 2.2, bend: .04 },
        { type: 'push', from: [36.9, 48.1], to: [36.85, 47.72], side: U, icon: 'tank', t: 1.9, d: 2.2, bend: -.04 },
        { type: 'note', at: [35.6, 46.75], t: 4.4, label: 'The front line barely moves', lp: 'c', big: true },
      ] },
    { o: 100, ch: 3, day: dn('2023-06-24'), date: '24 Jun 2023', eye: 'Day 486', title: 'The Wagner mutiny',
      text: 'Fighters of the Wagner mercenary group leave the front in Ukraine and move into the Russian city of Rostov-on-Don. Russian authorities call it an armed rebellion.',
      src: 'Associated Press timeline (via The Week and ABC).', cam: [34.5, 45.6, 42.5, 50.4], dur: 8, acts: [
        ...held('nov22'),
        { type: 'push', from: [38.6, 48.35], to: [39.6, 47.4], side: 'n', icon: 'troops', t: 1.4, d: 2.6, bend: -.1 },
        town(ROSTOV, 'Rostov-on-Don', 'n', { t: 4, sub: 'Wagner fighters enter', big: true, lp: 'b' }),
      ] },
    { o: 120, ch: 3, key: true, day: dn('2024-02-17'), date: '17 Feb 2024', eye: 'Day 724', title: 'Avdiivka falls',
      text: 'After months of combat, Russian forces take full control of the eastern city of Avdiivka.',
      src: 'Associated Press timeline (via The Week and ABC).', cam: EAST, dur: 8, acts: [
        ...held('nov22', 0, 3.6), ...held('y24', 3.6),
        { type: 'push', from: [38.3, 48.1], to: [37.85, 48.14], side: R, icon: 'tank', t: 1.4, d: 2, bend: .06 },
        town(AVDIIVKA, 'Avdiivka', R, { t: 3.8, sub: 'taken by Russia', big: true, lp: 'l' }), town(BAKHMUT, 'Bakhmut', R, { t: .4 }),
      ] },
    { o: 130, ch: 3, day: dn('2024-05-10'), date: '10 May 2024', eye: 'Day 807', title: 'A new push at Kharkiv',
      text: 'Russia opens a new offensive across the border into the Kharkiv region and captures a string of villages.',
      src: 'Associated Press timeline (via The Week and ABC).', cam: [34.4, 48.7, 39.2, 51.3], dur: 7, acts: [
        ...held('y24'), town(KHARKIV, 'Kharkiv', U, { t: .4, lp: 'b' }),
        { type: 'push', from: [36.95, 50.75], to: [36.93, 50.33], side: R, icon: 'troops', t: 1.4, d: 2, bend: .04 },
        { type: 'push', from: [36.25, 50.7], to: [36.3, 50.35], side: R, icon: 'tank', t: 1.8, d: 2, bend: -.04 },
      ] },
    { o: 140, ch: 3, key: true, day: dn('2024-08-06'), date: '6 Aug 2024', eye: 'Day 895', title: 'Ukraine crosses into Russia',
      text: "Ukrainian forces cross the border into Russia's Kursk region near the town of Sudzha. By spring 2026 they hold only a sliver: about 4 square miles there and in Belgorod.",
      src: 'Associated Press timeline; Russia Matters report card with ISW data, April 2026.', cam: [32, 49.4, 38.6, 52.7], dur: 9, acts: [
        ...held('y24'), town(KHARKIV, 'Kharkiv', U, { t: .4, lp: 'b' }),
        { type: 'push', from: [34.85, 50.9], to: [35.2, 51.15], side: U, icon: 'tank', t: 1.4, d: 2, bend: .06 },
        { type: 'area', pts: [[34.95, 51.2], [35.1, 51.42], [35.6, 51.45], [35.75, 51.2], [35.4, 51.05]], side: U, t: 3.4 },
        town(SUDZHA, 'Sudzha', U, { t: 3.6, sub: 'Kursk region, Russia', big: true, lp: 't' }),
      ] },
    { o: 150, ch: 4, key: true, day: dn('2025-08-15'), dayText: '2025', date: 'May to November 2025', eye: 'Days 1,178 to 1,367', title: 'A year of talks, and no deal',
      text: 'Russia and Ukraine meet in Istanbul in May and June, their first direct talks since 2022, and swap prisoners. In August President Trump hosts Putin in Alaska. In November a 28-point US plan leaks, then is rewritten after Kyiv and Europe object. The fighting does not stop.',
      src: 'Wikipedia (timeline, June to August 2025; peace negotiations); Russia Matters.', cam: WHOLE, dur: 11, acts: [
        ...held('y24'),
        { type: 'mark', icon: 'talks', at: [30.6, 44.75], t: 1.4, label: '↓ Istanbul, 2 June', sub: 'south of this map: talks, prisoner swaps', lp: 'r' },
        { type: 'mark', icon: 'talks', at: [26.5, 52.9], t: 3.6, label: '↑ Alaska, 15 August', sub: 'far off this map: Trump and Putin meet', lp: 'r', lpPhone: 'b' },
        { type: 'mark', icon: 'talks', at: [30.52, 50.75], t: 5.8, label: 'November', sub: 'Kyiv and Europe object to a US plan', lp: 'r' },
      ] },
    { o: 160, ch: 4, day: dn('2026-02-15'), dayText: 'Feb 2026', date: 'February 2026', eye: 'About day 1,450', title: 'Pokrovsk falls',
      text: 'Russian troops entered Pokrovsk in November 2025. In February 2026 the Institute for the Study of War confirms the city is under Russian control.',
      src: 'Wikipedia, "Pokrovsk offensive".', cam: EAST, dur: 8, acts: [
        ...held('y24', 0, 3.6), ...held('now', 3.6),
        { type: 'push', from: [37.7, 48.2], to: [37.28, 48.27], side: R, icon: 'tank', t: 1.4, d: 2, bend: .05 },
        town(POKROVSK, 'Pokrovsk', R, { t: 3.8, sub: 'under Russian control', big: true, lp: 'l' }),
      ] },
    { o: 170, ch: 4, day: dn('2026-09-15'), dayText: 'Sept 2026', date: 'September 2026', eye: 'About day 1,660', title: 'A pause for US envoys',
      text: 'Zelenskyy and Putin each announce a pause in strikes so that US envoys Steve Witkoff and Jared Kushner can visit Kyiv and Moscow.',
      src: 'Wikipedia timeline, September 2026 onward.', cam: [22, 45.2, 47, 58.5], dur: 7, acts: [
        ...held('now'),
        { type: 'mark', icon: 'talks', at: KYIV, t: 1.2, label: 'Kyiv', sub: 'US envoys visit', lp: 'l' },
        { type: 'mark', icon: 'talks', at: MOSCOW, t: 2.2, label: 'Moscow', sub: 'US envoys visit', lp: 'r' },
      ] },
    { o: 180, ch: 4, day: dn('2026-11-02'), date: '2 Nov 2026', eye: 'Day ' + dn('2026-11-02').toLocaleString('en'), title: 'A school is hit in Komyshuvakha',
      text: 'A strike on a school in Komyshuvakha kills 72 people, one of the deadliest attacks on civilians of the war.',
      chips: [['claim', 'Ukraine says', 'The death toll comes from Ukrainian authorities.']],
      src: NOTES + '.', cam: [32.3, 45.5, 39.6, 49.8], dur: 8, acts: [
        ...held('now'),
        { type: 'arc', from: [37.2, 46.9], to: [35.52, 47.72], side: R, icon: 'missile', t: 1.4, d: 1.6, bend: .2, hit: { label: 'Komyshuvakha', sub: 'a school is hit', tag: 'position approximate', big: true, lp: 't' } },
      ] },
    { o: 190, ch: 4, day: dn('2026-12-06'), date: '6 Dec 2026', eye: 'Day ' + dn('2026-12-06').toLocaleString('en'), title: 'Ukraine says it has won back 875 sq km',
      text: "On Ukraine's Armed Forces Day, President Zelensky says his troops have taken back 875 square kilometres and 37 villages this year, in the Donetsk, Dnipropetrovsk and Zaporizhzhia regions.",
      chips: [['claim', 'Ukraine says', '875 sq km and 37 settlements retaken in 2026.'], ['note', 'Note', 'ISW, which tracks the front, counted Russia\'s net gain in November at about 20 sq km.']],
      src: 'UNN; Kyiv Post; ISW, 1 Dec 2026.', cam: EAST, dur: 8, acts: [
        ...held('now'),
        { type: 'push', from: [35.6, 47.75], to: [36.2, 47.55], side: U, icon: 'troops', t: 1.4, d: 1.8, bend: .05 },
        { type: 'push', from: [36.5, 48.1], to: [36.95, 47.85], side: U, icon: 'troops', t: 1.8, d: 1.8, bend: -.05 },
        { type: 'note', at: [36.3, 47.95], t: 3, label: '875 sq km retaken', sub: 'Ukraine says', tag: 'arrows illustrative', lp: 'b', big: true },
      ] },
    { o: 195, ch: 4, key: true, day: dn('2026-12-11'), date: '11 Dec 2026', eye: 'Day ' + dn('2026-12-11').toLocaleString('en'), title: 'A short truce for the holidays',
      text: 'After a call with Vladimir Putin, President Trump says Russia and Ukraine will stop fighting from 31 December to 2 January and again from 6 to 8 January, and swap 3,404 prisoners. President Zelensky says Ukraine supports it.',
      chips: [['claim', 'Russia says', 'Putin proposed the truce and "Donald Trump immediately supported our proposal" (Kremlin aide Yuri Ushakov).'], ['note', 'Note', 'Ukraine also wants 24 to 26 December, which the US has asked for and Russia has not agreed to. The prisoner number comes from Trump.']],
      src: 'CBS News; Axios; ISW, 11 Dec 2026.', cam: WHOLE, camPhone: [29.5, 44.3, 40.6, 52.5], dur: 8, acts: [
        ...held('now'),
        { type: 'note', at: [37.6, 48.3], t: 1.4, label: 'Truce on the front', sub: '31 Dec to 2 Jan, 6 to 8 Jan', lp: 'b', big: true },
      ] },
    { o: 200, ch: 4, key: true, last: true, day: dn('2026-12-11'), date: '11 Dec 2026', eye: 'Day ' + dn('2026-12-11').toLocaleString('en'), title: 'No ceasefire, only a holiday pause',
      text: 'Russia holds about a fifth of Ukraine and in all of 2025 gained less than 1% more. More civilians have been killed in 2026 than in all of 2025, and since October Russia has stepped up strikes on the power grid. Beyond a few days over the holidays, there is no ceasefire.',
      nums: [['About 20%', 'of Ukraine held by Russia'], ['~18,000', 'civilians killed since 2022 (UN minimum)'], ['~1.5 million', 'Russian soldiers killed or wounded (UK estimate)'], ['96,821', 'Ukrainian soldiers confirmed killed by name']],
      chips: [['note', 'Note', 'Counts of land held range from 19% (DeepState) to 20% (Al Jazeera).']],
      src: NOTES + ', each figure with its own source there; Russia Matters with ISW data; Al Jazeera.', cam: WHOLE, camPhone: [29.5, 44.3, 40.6, 52.5], dur: 10, acts: [
        ...held('now'),
        { type: 'arc', from: [39.4, 52.4], to: KYIV, side: R, icon: 'missile', t: 1.6, d: 1.8, bend: .16, hit: { label: 'Kyiv', lp: 'l' } },
        { type: 'arc', from: [39.9, 51.2], to: KHARKIV, side: R, icon: 'drone', t: 2.2, d: 1.3, bend: -.2, hit: {} },
        { type: 'arc', from: [39.6, 52.0], to: DNIPRO, side: R, icon: 'missile', t: 2.8, d: 1.7, bend: -.12, hit: {} },
        { type: 'arc', from: [33.4, 44.3], to: ODESA, side: R, icon: 'drone', t: 3.4, d: 1.6, bend: -.2, hit: { label: 'Strikes on the power grid', tag: 'routes illustrative', lp: 'l' } },
      ] },
  ];
  return {
    ALL, LAST_DAY: dn('2026-12-11'), CHAPTERS: [['Before'], ['Invasion'], ['Fight back'], ['The grind'], ['Talks']],
    scars: false, phoneNote: 'Shaded land is drawn roughly; routes are illustrative.', focus: ['Ukraine', 'Crimea'], carve: [{ from: 'Russia', point: [34.1, 44.95], name: 'Crimea' }],
    labels: [['UKRAINE', [31.5, 49.1], 1], ['RUSSIA', [40.5, 53.3]], ['BELARUS', [28, 53.2]], ['POLAND', [20.5, 51.8]], ['ROMANIA', [25, 45.9]], ['MOLDOVA', [28.6, 47.2]], ['TURKEY', [33, 43.4]], ['BLACK SEA', [33.5, 44.0]], ['HUNGARY', [19.8, 47.1]]],
    legend: ['Ukraine', 'Russia', 'Shaded: land Russia holds, drawn roughly. Routes are illustrative.'], crumb: "Timelines · Russia's war on Ukraine", dayZero: 'Before', cta: '/?view=eastern-europe',
  };
}

function levant() {
  const DAY0 = Date.UTC(2023, 9, 7);
  const dn = (iso) => Math.round((Date.parse(iso + 'T00:00:00Z') - DAY0) / 864e5) + 1;
  const dayOf = (iso) => 'Day ' + dn(iso).toLocaleString('en');
  const H = 'a', I = 'b'; // Hamas and Hezbollah in the indigo (as groups Iran backs are in the Iran story), Israel in the ink
  const GAZA_CITY = [34.46, 31.5], KHAN = [34.3, 31.35], RAFAH = [34.25, 31.29], NUSEIRAT = [34.39, 31.45], BEIRUT = [35.5, 33.89], DAHIYEH = [35.52, 33.85],
    TYRE = [35.2, 33.27], NABATIEH = [35.48, 33.38], HAIFA = [34.99, 32.79], TEL_AVIV = [34.78, 32.08], JERUSALEM = [35.21, 31.77];
  const ALL_CAM = [33.7, 30.9, 36.7, 34.3], GAZA = [34.05, 31.12, 34.85, 31.72], LEB = [34.7, 32.7, 36.4, 34.2], SLEB = [34.9, 32.95, 36.0, 33.65];
  // Land Israel holds, drawn loosely on purpose (soft edge, trimmed to the borders). Not a survey.
  const YELLOW = [[34.18, 31.34], [34.27, 31.36], [34.33, 31.345], [34.385, 31.4], [34.43, 31.44], [34.485, 31.49], [34.5, 31.535], [34.47, 31.565], [34.44, 31.6], [34.65, 31.65], [34.65, 31.15], [34.15, 31.15]];
  const ZONE26 = [[35.0, 33.2], [35.25, 33.21], [35.45, 33.26], [35.62, 33.36], [35.8, 33.42], [36.0, 33.42], [36.0, 33.0], [35.0, 33.0]];
  const ZONE_JUL = [[35.0, 33.14], [35.3, 33.15], [35.5, 33.2], [35.65, 33.3], [35.85, 33.38], [36.0, 33.38], [36.0, 33.0], [35.0, 33.0]];
  const LITANI = [[35.24, 33.34], [35.38, 33.32], [35.52, 33.33], [35.61, 33.4], [35.65, 33.52]];
  const held = (pts, t = 0, out) => ({ type: 'area', pts, side: I, t, out, clip: true });
  const town = (at, label, extra = {}) => ({ type: 'note', at, label, dot: 'n', lp: 'r', t: .5, ...extra });
  const litani = (t = 1) => [{ type: 'zone', pts: LITANI, side: 'n', t }, { type: 'note', at: [35.66, 33.5], t: t + .4, label: 'Litani River', tag: 'drawn roughly', lp: 'r' }];
  const NOTES = 'In the Loop background notes';
  const ALL = [
    { o: 10, ch: 0, key: true, day: 1, date: '7 Oct 2023', eye: 'Day 1', title: 'The 7 October attack',
      text: 'Hamas, the armed group that ran Gaza, leads an attack on southern Israel. About 1,200 people are killed and around 250 are taken hostage. Israel declares war and begins bombing Gaza.',
      src: NOTES + '; Euronews timeline.', cam: [33.95, 31.05, 35.05, 31.85], dur: 11, acts: [
        { type: 'push', from: [34.52, 31.535], to: [34.62, 31.53], side: H, icon: 'troops', t: 1.4, d: 1.8, bend: .08 },
        { type: 'push', from: [34.44, 31.45], to: [34.53, 31.42], side: H, icon: 'troops', t: 1.8, d: 1.8, bend: -.08 },
        { type: 'push', from: [34.36, 31.36], to: [34.45, 31.33], side: H, icon: 'troops', t: 2.2, d: 1.8, bend: .08 },
        { type: 'note', at: [34.66, 31.3], t: 3.6, label: 'Southern Israel', sub: 'about 1,200 killed, around 250 taken hostage', tag: 'routes illustrative', lp: 'r', lpPhone: 'b', big: true },
        { type: 'arc', from: [34.95, 31.7], to: GAZA_CITY, side: I, icon: 'jet', t: 6, d: 1.8, bend: .2, hit: { label: 'Gaza', sub: 'Israeli air strikes begin', lp: 'l', big: true } },
        { type: 'arc', from: [34.95, 31.52], to: KHAN, side: I, icon: 'jet', t: 6.6, d: 1.8, bend: .2, hit: {} },
      ] },
    { o: 20, ch: 0, day: 2, date: '8 Oct 2023', eye: 'Day 2', title: 'A second front in the north',
      text: 'From 8 October, fighting between Israel and Hezbollah, the Iran-backed armed group in Lebanon, starts across the border. It goes on for almost a year.',
      src: 'NPR timeline.', cam: SLEB, dur: 7, acts: [
        town(TYRE, 'Tyre', { lp: 'l' }),
        { type: 'arc', from: [35.45, 33.3], to: [35.55, 33.12], side: H, icon: 'missile', t: 1.4, d: 1.4, bend: .2, hit: {} },
        { type: 'arc', from: [35.3, 33.24], to: [35.28, 33.03], side: H, icon: 'missile', t: 2, d: 1.4, bend: -.2, hit: { label: 'Northern Israel', lp: 'b' } },
        { type: 'arc', from: [35.2, 32.98], to: [35.38, 33.22], side: I, icon: 'jet', t: 3.4, d: 1.6, bend: .2, hit: { label: 'Southern Lebanon', tag: 'routes illustrative', lp: 't' } },
      ] },
    { o: 30, ch: 1, key: true, day: dn('2023-10-27'), date: '27 Oct 2023', eye: dayOf('2023-10-27'), title: 'Israel invades Gaza',
      text: 'Israeli ground forces enter northern Gaza. Over the following months the fighting moves through the whole territory and destroys much of it.',
      src: NOTES + '; Euronews timeline.', cam: GAZA, dur: 9, acts: [
        town(GAZA_CITY, 'Gaza City', { lp: 'l' }), town(KHAN, 'Khan Younis', { lp: 'l' }), town(RAFAH, 'Rafah', { lp: 'l' }),
        { type: 'push', from: [34.6, 31.585], to: [34.515, 31.56], side: I, icon: 'tank', t: 1.4, d: 2, bend: .08 },
        { type: 'push', from: [34.58, 31.5], to: [34.5, 31.505], side: I, icon: 'tank', t: 1.8, d: 2, bend: -.08 },
        { type: 'push', from: [34.5, 31.42], to: [34.405, 31.455], side: I, icon: 'tank', t: 2.2, d: 2, bend: .08 },
      ] },
    { o: 40, ch: 1, day: dn('2023-11-24'), date: '24 Nov 2023', eye: dayOf('2023-11-24'), title: 'A first truce, for seven days',
      text: 'After seven weeks of war a first truce comes into force. It lasts seven days.',
      src: 'Euronews timeline.', cam: GAZA, dur: 7, acts: [
        town(GAZA_CITY, 'Gaza City', { lp: 'l' }), { type: 'note', at: [34.42, 31.42], t: 1.2, label: 'Truce', sub: '24 to 30 November', big: true, lp: 'r' },
      ] },
    { o: 50, ch: 1, day: dn('2024-05-07'), date: '7 May 2024', eye: dayOf('2024-05-07'), title: 'Israel takes the Rafah crossing',
      text: 'Israeli tanks push into Rafah, in the far south of Gaza, and take the Gaza side of the crossing with Egypt, a main route for aid.',
      src: 'Associated Press (via ABC News); Al Jazeera.', cam: [34.02, 31.1, 34.62, 31.52], dur: 8, acts: [
        town(RAFAH, 'Rafah', { lp: 't' }), town(KHAN, 'Khan Younis', { lp: 'l' }),
        { type: 'push', from: [34.35, 31.235], to: [34.265, 31.255], side: I, icon: 'tank', t: 1.4, d: 2, bend: .08 },
        { type: 'hit', at: [34.245, 31.245], side: I, t: 3.4, big: true, label: 'Rafah crossing', sub: 'taken, and closed', lp: 'b' },
      ] },
    { o: 60, ch: 2, day: dn('2024-09-17'), date: '17 and 18 Sep 2024', eye: dayOf('2024-09-17'), title: 'Pagers explode across Lebanon',
      text: 'Thousands of pagers and hundreds of walkie-talkies used by Hezbollah explode over two days.',
      chips: [['note', 'Who did it', 'Hezbollah blamed Israel. NPR reports that Israel set off the explosions.']],
      src: 'NPR and Al Arabiya timelines.', cam: LEB, dur: 8, acts: [
        { type: 'pulse', at: BEIRUT, side: 'n', t: 1.2, label: 'Beirut', lp: 'l', big: true }, { type: 'pulse', at: NABATIEH, side: 'n', t: 1.7 }, { type: 'pulse', at: TYRE, side: 'n', t: 2.2 },
        { type: 'pulse', at: [35.9, 33.85], side: 'n', t: 2.7 }, { type: 'pulse', at: [35.37, 33.56], side: 'n', t: 3.2 },
        { type: 'note', at: [35.62, 33.6], t: 3.6, label: 'Explosions across Lebanon', tag: 'positions illustrative', lp: 'r', lpPhone: 'b' },
      ] },
    { o: 70, ch: 2, key: true, day: dn('2024-09-27'), date: '27 Sep 2024', eye: dayOf('2024-09-27'), title: "Hezbollah's leader is killed",
      text: "An Israeli air strike on Beirut's southern suburbs kills Hassan Nasrallah, the leader of Hezbollah. Four days later Israeli troops cross into southern Lebanon.",
      src: 'NPR timeline; The National; NPR (ground offensive).', cam: LEB, dur: 8, acts: [
        { type: 'arc', from: [34.95, 32.95], to: DAHIYEH, side: I, icon: 'jet', t: 1.4, d: 2.2, bend: -.2, hit: { label: 'Beirut', sub: 'Nasrallah is killed', lp: 'r', lpPhone: 't', big: true } },
        { type: 'push', from: [35.3, 33.02], to: [35.32, 33.15], side: I, icon: 'tank', t: 5, d: 1.6, bend: .05 },
        { type: 'note', at: [35.5, 33.1], t: 5.6, label: '1 Oct: troops cross the border', lp: 'r', lpPhone: 'b' },
      ] },
    { o: 80, ch: 2, day: dn('2024-10-01'), date: '1 Oct 2024', eye: dayOf('2024-10-01'), title: 'Israeli troops cross into Lebanon',
      text: 'Israel begins what it calls "limited, localised and targeted" ground raids against Hezbollah in villages near the border.',
      chips: [['claim', 'At the time', 'Hezbollah denied that Israeli forces had crossed.']],
      src: 'NPR; Al Jazeera.', cam: SLEB, dur: 8, acts: [
        town(TYRE, 'Tyre', { lp: 'l' }), town(NABATIEH, 'Nabatieh'),
        { type: 'push', from: [35.2, 33.02], to: [35.22, 33.14], side: I, icon: 'tank', t: 1.4, d: 2, bend: .05 },
        { type: 'push', from: [35.42, 33.02], to: [35.43, 33.15], side: I, icon: 'troops', t: 1.8, d: 2, bend: -.05 },
        { type: 'push', from: [35.62, 33.17], to: [35.56, 33.29], side: I, icon: 'tank', t: 2.2, d: 2, bend: .05 },
      ] },
    { o: 90, ch: 2, key: true, day: dn('2024-11-27'), date: '27 Nov 2024', eye: dayOf('2024-11-27'), title: 'A ceasefire in Lebanon',
      text: 'A ceasefire negotiated by the United States and France takes effect. Hezbollah is to pull back north of the Litani River and Israel is to withdraw its troops. Israeli strikes go on afterwards and some troops stay.',
      src: 'Al Jazeera ("Lebanon\'s terrible year"); NPR timeline.', cam: SLEB, dur: 9, acts: [
        town(TYRE, 'Tyre', { lp: 'l' }), ...litani(1.2),
        { type: 'note', at: [35.4, 33.14], t: 2.6, label: 'Ceasefire', sub: 'both to leave this area', big: true, lp: 'c' },
      ] },
    { o: 100, ch: 3, key: true, day: dn('2025-01-19'), date: '19 Jan 2025', eye: dayOf('2025-01-19'), title: 'A ceasefire in Gaza',
      text: 'A ceasefire negotiated by Qatar, Egypt and the United States takes effect. Hostages are exchanged in phases.',
      src: 'Euronews timeline; Wikipedia, "Timeline of the Gaza war".', cam: GAZA, dur: 8, acts: [
        town(GAZA_CITY, 'Gaza City', { lp: 'l' }), town(RAFAH, 'Rafah', { lp: 'l' }), { type: 'note', at: [34.42, 31.42], t: 1.2, label: 'Ceasefire', big: true, lp: 'r' },
      ] },
    { o: 110, ch: 3, key: true, day: dn('2025-03-18'), date: '18 Mar 2025', eye: dayOf('2025-03-18'), title: 'The ceasefire ends',
      text: 'The first phase ran out on 1 March with no agreement on a second, and Israel stopped aid going into Gaza. On 18 March Israel launches a surprise air assault and the war resumes.',
      src: 'Associated Press timeline (via Business Standard).', cam: GAZA, dur: 9, acts: [
        { type: 'arc', from: [34.8, 31.66], to: GAZA_CITY, side: I, icon: 'jet', t: 1.4, d: 1.8, bend: .2, hit: {} },
        { type: 'arc', from: [34.8, 31.42], to: [34.36, 31.42], side: I, icon: 'jet', t: 2, d: 1.8, bend: -.15, hit: {} },
        { type: 'arc', from: [34.75, 31.22], to: KHAN, side: I, icon: 'jet', t: 2.6, d: 1.8, bend: -.2, hit: { label: 'Air strikes across Gaza', tag: 'positions illustrative', lp: 'l', lpPhone: 'b' } },
      ] },
    { o: 120, ch: 3, key: true, day: dn('2025-10-10'), date: '10 Oct 2025', eye: dayOf('2025-10-10'), title: 'A new ceasefire, and the Yellow Line',
      text: 'A ceasefire brokered by the US takes effect. The living hostages are freed in its first days. Israeli troops pull back to a boundary called the Yellow Line and still hold the land behind it.',
      src: NOTES + '; Euronews timeline.', cam: GAZA, dur: 10, acts: [
        held(YELLOW, 2.2), town(GAZA_CITY, 'Gaza City', { lp: 'l' }), town(KHAN, 'Khan Younis', { lp: 'l' }),
        { type: 'note', at: [34.5, 31.39], t: 3.2, label: 'Behind the Yellow Line', sub: 'held by Israel', tag: 'drawn roughly', lp: 'r', lpPhone: 'b', big: true },
      ] },
    { o: 130, ch: 4, key: true, day: dn('2026-03-02'), date: '2 Mar 2026', eye: dayOf('2026-03-02'), title: 'Hezbollah joins the Iran war',
      text: 'Two days after the US and Israel attack Iran, Hezbollah fires on northern Israel for the first time since the 2024 ceasefire. Israel strikes Beirut and the south, and within days its troops push into villages across the border.',
      src: NOTES + '; Wikipedia, "2026 Lebanon war".', cam: LEB, dur: 10, acts: [
        held(YELLOW), held(ZONE26, 6.4),
        { type: 'arc', from: [35.5, 33.35], to: [35.3, 32.98], side: H, icon: 'missile', t: 1.4, d: 1.6, bend: .2, hit: { label: 'Northern Israel', lp: 'b' } },
        { type: 'arc', from: [34.95, 32.95], to: DAHIYEH, side: I, icon: 'jet', t: 3.2, d: 2, bend: -.2, hit: { label: 'Beirut', lp: 'r', lpPhone: 't', big: true } },
        { type: 'arc', from: [35.05, 32.9], to: NABATIEH, side: I, icon: 'jet', t: 3.8, d: 1.8, bend: .15, hit: {} },
        { type: 'push', from: [35.4, 33.03], to: [35.42, 33.17], side: I, icon: 'tank', t: 6, d: 1.8, bend: .05 },
      ] },
    { o: 140, ch: 4, day: dn('2026-03-16'), date: '16 Mar 2026', eye: dayOf('2026-03-16'), title: 'Israeli troops enter southern Lebanon',
      text: 'Israel announces a wider ground operation in southern Lebanon. A week later its defence minister says troops will hold a security zone up to the Litani River until Hezbollah is no longer a threat.',
      src: NOTES + '; Wikipedia, "2026 Lebanon war".', cam: SLEB, dur: 9, acts: [
        held(ZONE26, 3.6), town(TYRE, 'Tyre', { lp: 'l' }), ...litani(.6),
        { type: 'push', from: [35.2, 33.02], to: [35.22, 33.16], side: I, icon: 'tank', t: 1.4, d: 2, bend: .05 },
        { type: 'push', from: [35.42, 33.02], to: [35.43, 33.2], side: I, icon: 'tank', t: 1.8, d: 2, bend: -.05 },
        { type: 'push', from: [35.63, 33.17], to: [35.58, 33.31], side: I, icon: 'troops', t: 2.2, d: 2, bend: .05 },
        { type: 'note', at: [35.4, 33.1], t: 4.2, label: 'Held by Israel', tag: 'drawn roughly', lp: 'c', big: true },
      ] },
    { o: 150, ch: 4, day: dn('2026-04-16'), date: '16 Apr 2026', eye: dayOf('2026-04-16'), title: 'A truce between Israel and Lebanon',
      text: 'A US-brokered truce starts for ten days, described as the first direct diplomatic engagement between Israel and Lebanon in decades. On 23 April it is extended by three weeks, and in May by 45 days. Each side accuses the other of breaking it.',
      src: NOTES + '; Wikipedia, "2026 Israel–Lebanon ceasefire".', cam: SLEB, dur: 8, acts: [
        held(ZONE26), town(TYRE, 'Tyre', { lp: 'l' }), ...litani(.6), { type: 'note', at: [35.45, 33.5], t: 1.6, label: 'Truce', big: true, lp: 'c' },
      ] },
    { o: 160, ch: 4, day: dn('2026-06-26'), date: '26 Jun 2026', eye: dayOf('2026-06-26'), title: 'A framework for peace',
      text: 'The US Secretary of State, Marco Rubio, announces a framework deal between Israel and Lebanon for lasting peace and security. Hezbollah rejects it, as it rejected an earlier deal in June, and demands a full ceasefire and a full Israeli withdrawal.',
      src: 'Wikipedia, "2026 Israel–Lebanon ceasefire"; Reuters (via MarketScreener).', cam: LEB, dur: 8, acts: [
        held(ZONE26), town(BEIRUT, 'Beirut'),
        { type: 'mark', icon: 'talks', at: [34.95, 33.45], t: 1.4, label: '↑ Washington', sub: 'far off this map: agreement signed', lp: 'b' },
      ] },
    { o: 170, ch: 4, day: dn('2026-07-20'), date: '20 Jul 2026', eye: dayOf('2026-07-20'), title: 'Israel hands back part of its zone',
      text: 'The United States announces that Israel has handed parts of its buffer zone in southern Lebanon to the Lebanese government. The Lebanese army moves in the next day.',
      src: NOTES + '; Wikipedia, "2026 Lebanon war".', cam: SLEB, dur: 7, acts: [
        held(ZONE26, 0, 2.4), held(ZONE_JUL, 2.4), town(TYRE, 'Tyre', { lp: 'l' }), ...litani(.6),
        { type: 'note', at: [35.5, 33.27], t: 3.2, label: 'Handed to the Lebanese army', tag: 'drawn roughly', lp: 'r', lpPhone: 't' },
      ] },
    { o: 180, ch: 4, key: true, day: dn('2026-11-18'), date: '18 Nov 2026', eye: dayOf('2026-11-18'), title: 'Israeli tanks cross the Yellow Line',
      text: 'Israeli tanks and bulldozers move west of the Yellow Line near Nuseirat and Bureij to destroy what the military calls a tunnel. It is the first such ground operation Israel has announced since the ceasefire.',
      chips: [['claim', 'Hamas says', '"A flagrant violation of the ceasefire agreement."'], ['claim', 'Israel says', '"A precise operation" to remove a threat to its troops.']],
      src: 'NBC News; ' + NOTES + '.', cam: [34.18, 31.28, 34.66, 31.62], dur: 9, acts: [
        held(YELLOW), town(NUSEIRAT, 'Nuseirat', { lp: 'l' }), town([34.405, 31.435], 'Bureij', { lp: 'b' }),
        { type: 'push', from: [34.47, 31.455], to: [34.405, 31.452], side: I, icon: 'tank', t: 1.6, d: 2.2, bend: .05 },
      ] },
    { o: 185, ch: 4, day: dn('2026-12-01'), date: '1 to 6 Dec 2026', eye: dayOf('2026-12-01') + ' onward', title: 'Hezbollah supporters take to the streets',
      text: "After the government sends 13 people accused of smuggling explosives for Hezbollah to Lebanon's highest security court, the group's supporters block roads across Beirut for days. More than 80 soldiers and police are hurt. President Aoun calls for calm.",
      chips: [['claim', 'Hezbollah says', 'Naim Qassem calls the protests "the beginning of popular anger".']],
      src: 'Al Jazeera; The National.', cam: [35.2, 33.6, 35.85, 34.1], dur: 8, acts: [
        held(ZONE_JUL),
        town(BEIRUT, 'Beirut', { sub: 'roads blocked for days', lp: 'r', big: true }),
        { type: 'note', at: [35.49, 33.84], t: 1.6, label: 'Old airport road', sub: 'clashes with the army', tag: 'position approximate', lp: 'l' },
      ] },
    { o: 190, ch: 4, key: true, day: dn('2026-12-06'), date: '6 Dec 2026', eye: dayOf('2026-12-06'), title: "The head of Hamas's armed wing is killed",
      text: "An overnight Israeli strike on a home in Gaza City kills Nafez Sabih, whom Israel calls the head of Hamas's military wing. A Gaza hospital says at least four people died. Israel says he was rebuilding Hamas's forces in breach of the ceasefire.",
      chips: [['claim', 'Israel says', 'He is "the fifth head of Hamas\'s military wing to be killed" since October 2023.'], ['note', 'Hamas', 'No statement yet; sources close to Hamas told AFP he was killed.']],
      src: 'Al Jazeera; Euronews (with AFP).', cam: GAZA, dur: 8, acts: [
        held(YELLOW),
        { type: 'arc', from: [34.62, 31.62], to: GAZA_CITY, side: I, icon: 'jet', t: 1.2, d: 1.6, bend: -.2, hit: { label: 'Gaza City', sub: 'strike on a home', lp: 'l', big: true } },
      ] },
    { o: 195, ch: 4, key: true, day: dn('2026-12-10'), date: '10 Dec 2026', eye: dayOf('2026-12-10'), title: 'Netanyahu is out, Eisenkot is in',
      text: "Israel's parliament backs a new government led by Gadi Eisenkot, a former army chief, by 58 votes to 50, ending Benjamin Netanyahu's time as prime minister. It is a minority government that relies on an Arab party and an ultra-Orthodox party.",
      chips: [['claim', 'Netanyahu says', 'He will lead "a daily struggle against this evil, leftist and dangerous government to topple it".'], ['note', 'Note', 'On the new government\'s first day, Israeli attacks killed at least 10 Palestinians in Gaza and the West Bank (Al Jazeera).']],
      src: 'Al Jazeera; Drop Site News; The Times of Israel.', cam: ALL_CAM, camPhone: [34.0, 31.0, 36.2, 34.1], dur: 8, acts: [
        held(YELLOW),
        town(JERUSALEM, 'Jerusalem', { sub: 'Eisenkot sworn in', lp: 'r', big: true, t: 1.2 }),
      ] },
    { o: 197, ch: 4, key: true, day: dn('2026-12-16'), date: '16 Dec 2026', eye: dayOf('2026-12-16'), title: 'Israeli fire kills four UN peacekeepers',
      text: "An Israeli artillery shell hits a UN position near Mount Hermon, in the Golan buffer zone, and kills four Nepalese peacekeepers; 11 more are hurt. Israel's army calls it a mistake, and its chief limits artillery fire on all fronts to confirmed enemy targets.",
      chips: [['claim', 'Israel says', 'A reserve battery\'s shell "veered off course"; Prime Minister Eisenkot orders an investigation.'], ['claim', 'Nepal says', '"A heinous attack"; it wants a prompt and thorough investigation.'], ['note', 'Note', 'The UN first said two peacekeepers were killed, then four.']],
      src: 'Al Jazeera; Reuters via TimesLIVE; Enab Baladi; The Times of Israel.', cam: [35.0, 32.6, 36.6, 33.75], dur: 8, acts: [
        held(ZONE_JUL),
        { type: 'mark', icon: 'launcher', at: [35.62, 33.12], t: 1.1, side: I, size: .8, tag: 'position illustrative' },
        { type: 'arc', from: [35.62, 33.12], to: [35.85, 33.33], side: I, icon: 'missile', t: 1.8, d: 1.4, bend: -.3, hit: { label: 'UN position, Golan buffer zone', sub: 'four Nepalese peacekeepers killed', tag: 'position approximate', lp: 'r', big: true } },
        { type: 'note', at: [35.95, 33.42], t: 3.4, label: 'Mount Hermon', lp: 'r' },
      ] },
    { o: 200, ch: 4, key: true, last: true, day: dn('2026-12-16'), date: '16 Dec 2026', eye: dayOf('2026-12-16'), title: 'Two ceasefires, both fragile',
      text: "Israel has a new prime minister, Gadi Eisenkot, since 10 December; he says troops will stay in Gaza until Hamas is disarmed. In Gaza people are still killed most weeks and aid is limited. In Lebanon Israeli air strikes continue, Israeli troops still hold parts of the south, and Hezbollah's supporters are protesting against the government. The UN peacekeeping force's mandate there ends on 31 December.",
      nums: [['74,695', 'Palestinians killed in Gaza (Gaza Health Ministry)'], ['1,806', 'Israelis killed (Israeli figures)'], ['4,390', 'killed in Lebanon, civilians and fighters not separated (Lebanese Health Ministry)'], ['1 million+', 'people displaced in Lebanon']],
      chips: [['note', 'Note', 'How much of Gaza Israel holds: sources say from about 60% to about two-thirds; Israel\'s defence minister said "nearly 70%" on 6 Dec.']],
      src: NOTES + ', each figure with its own source and date there; NBC News; Euronews.', cam: ALL_CAM, camPhone: [34.0, 31.0, 36.2, 34.1], dur: 10, acts: [
        held(YELLOW), held(ZONE_JUL),
        { type: 'note', at: [34.3, 31.42], t: 1.2, label: 'Gaza', sub: 'ceasefire since Oct 2025', lp: 'l', big: true },
        { type: 'note', at: [35.4, 33.2], t: 2, label: 'Southern Lebanon', sub: 'truce since Apr 2026', lp: 'l', big: true },
        town(BEIRUT, 'Beirut', { t: 2.6 }),
      ] },
  ];
  return {
    ALL, LAST_DAY: dn('2026-12-16'), CHAPTERS: [['7 October'], ['Gaza'], ['Lebanon'], ['Ceasefires'], ['2026']],
    scars: false, soft: .2, phoneNote: 'Shaded land is drawn roughly; routes are illustrative.', focus: [], tint: ['Palestine', 'Lebanon'], clip: ['Palestine', 'Lebanon'],
    labels: [['ISRAEL', [34.95, 30.95]], ['LEBANON', [35.9, 34.0]], ['SYRIA', [36.45, 33.3]], ['JORDAN', [36.2, 31.3]], ['EGYPT', [33.95, 30.75]], ['WEST BANK', [35.27, 32.1]], ['GAZA', [34.2, 31.56]], ['MEDITERRANEAN SEA', [34.3, 32.9]]],
    legend: ['Hamas and Hezbollah', 'Israel', 'Shaded: land Israel holds, drawn roughly. Routes are illustrative.'], crumb: 'Timelines · Israel, Gaza and Lebanon', dayZero: 'Before', cta: '/?view=middle-east',
  };
}

const BUILDERS = { iran, ukraine, levant };
const cache = {};

/** The script of a played story ('iran', 'ukraine', 'levant'), or null. */
export function recapOf(key) {
  if (!BUILDERS[key]) return null;
  return (cache[key] ||= BUILDERS[key]());
}

export const RECAP_KEYS = Object.keys(BUILDERS);
