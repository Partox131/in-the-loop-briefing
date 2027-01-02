// Text-first pages for search engines and readers who arrive from a search:
// one per region and segment (/middle-east/, /us-politics/, …) and an About
// page (/about/). Plan: docs/design/seo.md. The live map stays the product;
// these pages are the doors into it.
//
// build-site.js writes every page without live data (the backgrounder and the
// topics only), so the pages exist even if nothing else runs. The Pages
// workflow then runs tools/make-pages.js every 15 minutes, which reads the
// server's snapshot and rewrites them with the last 24 hours. No AI there: that
// summary is counts and the lead headlines of the biggest stories, as on the map.
// The "What's happening" text above it (data/region-summaries.json) is drafted
// with AI and read by the editor first (1 Jan 2027).

import { isTopic, mapChildren, regionsOf } from '../src/live.js?v=930f6e361c';
import { TIMELINES, timelinesOn } from '../src/timelines.js?v=930f6e361c';
import { SEGMENT_OF_REGION } from '../src/story-links.js?v=930f6e361c';

export const SITE = 'https://inthelooplive.com/';

// Pages, in the order they're linked. `node` is the hierarchy node the
// summary is built for; `map` opens the live map on the same view.
export const PAGES = [
  { slug: 'middle-east', node: 'middle-east', segment: 'geopolitics', seg: '', map: 'index.html?view=middle-east', title: 'Middle East: the war with Iran, Gaza and Lebanon, live' },
  { slug: 'eastern-europe', node: 'eastern-europe', segment: 'geopolitics', seg: '', map: 'index.html?view=eastern-europe', title: "Ukraine war and NATO's eastern flank, live" },
  { slug: 'east-asia', node: 'east-asia', segment: 'geopolitics', seg: '', map: 'index.html?view=east-asia', title: 'China and Taiwan, live' },
  { slug: 'latin-america', node: 'latin-america', segment: 'geopolitics', seg: '', map: 'index.html?view=latin-america', title: 'Latin America and the Caribbean: Venezuela, Cuba, Haiti and Mexico, live' },
  { slug: 'us-politics', node: 'us-politics', segment: 'us-politics', seg: 'us', map: 'index.html?segment=us', title: 'US politics today: the White House, Congress, courts and states' },
  { slug: 'canadian-politics', node: 'ca-politics', segment: 'ca-politics', seg: 'ca', map: 'index.html?segment=ca', title: 'Canadian politics today: Ottawa and the provinces' },
];

export const STATUS = { corroborated: 'Confirmed', official: 'Official', reported: 'Reported once', claimed: 'Claimed by one side', disputed: 'Sources disagree' };

// Labelled the way the live map labels them (CLAUDE.md, state media): a side's
// own claim reads "Iran claims", and a state-affiliated source names its state.
const SIDE_NAME = { PS: 'Palestinians', US: 'The US' };
const countryName = (c) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c); } catch { return c; } };
const sideName = (c) => SIDE_NAME[c] || (/^[A-Z]{2}$/.test(c || '') ? countryName(c) : c || 'One side');

/** "Iran claims", "Israel and The US claim", or the status word. */
export function statusText(s) {
  if (s.status !== 'claimed') return STATUS[s.status] || 'Reported';
  const names = (s.claimedBy?.length ? s.claimedBy : ['']).map(sideName);
  return `${names.join(' and ')} ${names.length > 1 || /s$/.test(names[0]) ? 'claim' : 'claims'}`;
}

/** A source's name, with "(Iran, state)" for state-affiliated ones. */
export function sourceText(name, s) {
  const c = s.flags?.[name];
  if (!c) return name;
  const cred = s.creds?.[name];
  const word = cred?.short && cred.short !== 'state' ? cred.short : 'state';
  return `${name} (${countryName(c)}, ${word})`;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const stamp = (d) => `${d.toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', hour12: false })} UTC`;

/** Every page URL, for the sitemap. */
export const pageUrls = () => [...PAGES.map((p) => `${SITE}${p.slug}/`), ...(timelinesOn() ? [`${SITE}timelines/`, ...TIMELINES.map((t) => `${SITE}timelines/${t.slug}/`)] : []), `${SITE}about/`];

/**
 * The sitemap. `extra` entries are URLs or { loc, lastmod } (story pages give
 * the day they last changed). Google only trusts lastmod when it's accurate
 * (seo.md, 12 Dec 2026 review), so a story keeps its own date instead of today's.
 */
export function sitemap(now = new Date(), extra = []) {
  const today = now.toISOString().slice(0, 10);
  const urls = [SITE, `${SITE}briefing.html`, ...pageUrls(), ...extra].map((u) => (typeof u === 'string' ? { loc: u } : u));
  const date = (d) => { const t = d ? new Date(d) : null; return t && !Number.isNaN(+t) ? t.toISOString().slice(0, 10) : today; };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${date(u.lastmod)}</lastmod></url>\n`).join('')}</urlset>\n`;
}

/**
 * Whether a story page is worth a search result: two or more sources. A story
 * one outlet reported is mostly that outlet's headline, so its page stays up for
 * readers (noindex, follow) but out of the index and the sitemap (seo.md rule).
 */
export const storyIndexable = (st) => (st?.sources?.length || 0) >= 2;

export function shell({ path, title, description, body, jsonLd, analytics = '', signup = true, image = 'og-image.png', type = 'website', css = '', wide = false, foot = '', noindex = false }) {
  const url = `${SITE}${path}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · In the Loop</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
${noindex ? '<meta name="robots" content="noindex, follow">\n' : ''}<meta property="og:type" content="${type}">
<meta property="og:site_name" content="In the Loop">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}${image}">
<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
${analytics}<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,800&family=Inter:wght@400..700&display=swap" rel="stylesheet">
<style>
  :root {
    --bg: #FFFFFF; --raise: #FFFFFF; --panel: #F6F7F9; --ink: #141729; --muted: #5F6476; --line: #EAECF1; --track: #E2E5EF;
    --loop: #3047D6; --on-loop: #FFFFFF;
    --reported: #8A5608; --confirmed: #0F6B5C; --disputed: #9B2C74;
    --display: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
    --wordmark: 'Bricolage Grotesque', 'Inter', system-ui, sans-serif;
    --body: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #12142B; --raise: #1B1E3B; --panel: #181A35; --ink: #E7E9F5; --muted: #A3A8C8; --line: #2A2D50; --track: #2A2E52;
      --loop: #7C8FFF; --on-loop: #12142B;
      --reported: #F0C27A; --confirmed: #7FD6C2; --disputed: #F0A8D6;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.6 var(--body); }
  a { color: var(--loop); }
  :focus-visible { outline: 3px solid var(--loop); outline-offset: 2px; border-radius: 4px; }
  .wrap { max-width: 760px; margin: 0 auto; padding: 0 16px 64px; }
  header.top { display: flex; flex-wrap: wrap; gap: 8px 20px; align-items: center; justify-content: space-between; padding: 18px 0; }
  .brand { display: flex; align-items: center; gap: 9px; font: 800 22px/1 var(--wordmark); color: inherit; text-decoration: none; }
  .brand:hover { color: var(--loop); }
  .brand .dial { color: var(--ink); flex: none; }
  nav.crumbs { display: flex; flex-wrap: wrap; gap: 4px 16px; color: var(--muted); font-size: 15px; }
  nav.crumbs a { color: inherit; }
  h1 { font: 650 clamp(30px, 6vw, 44px)/1.1 var(--display); letter-spacing: -0.02em; margin: 16px 0 8px; }
  h2 { font: 600 22px/1.2 var(--display); margin: 40px 0 12px; }
  h3 { font: 600 18px/1.3 var(--display); margin: 28px 0 8px; }
  .kicker { color: var(--muted); font-weight: 600; margin: 0; }
  .lede { font-size: 18px; }
  form.forget { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
  form.forget input { flex: 1 1 220px; min-height: 40px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--raise); color: inherit; font: inherit; }
  form.forget button { min-height: 40px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; }
  .cta { display: inline-block; margin: 12px 0 4px; padding: 12px 20px; border-radius: 999px; background: var(--loop); color: var(--on-loop); font-weight: 700; text-decoration: none; }
  .card { background: var(--panel); border: 0; border-radius: 14px; padding: 16px 20px; margin: 12px 0; }
  .stats { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 8px 0 0; padding: 0; list-style: none; color: var(--muted); }
  .stats b { color: var(--ink); font-size: 20px; }
  ol.stories { list-style: none; padding: 0; margin: 0; }
  ol.stories li { padding: 14px 0; border-top: 1px solid var(--line); }
  ol.stories li:first-child { border-top: 0; }
  .story { font-weight: 600; }
  .meta { color: var(--muted); font-size: 15px; }
  .st { font-weight: 700; }
  .st.corroborated, .st.official { color: var(--confirmed); }
  .st.reported { color: var(--reported); }
  .st.disputed { color: var(--disputed); }
  .st.claimed { color: var(--muted); font-style: italic; }
  ul.figures { padding-left: 20px; }
  .src { color: var(--muted); font-size: 14px; }
  ul.timeline { list-style: none; padding: 0; }
  ul.timeline li { padding: 6px 0 6px 16px; border-left: 3px solid var(--track); }
  ul.timeline time { font-weight: 700; display: block; font-size: 15px; }
  ul.topics { padding-left: 20px; }
  footer { margin-top: 48px; padding-top: 16px; border-top: 1px solid var(--line); color: var(--muted); font-size: 15px; }
  footer a { color: inherit; }
  footer p:first-child { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  .wrap.wide { max-width: 1240px; }
${css}</style>
</head>
<body>
<div class="wrap${wide ? ' wide' : ''}">
<header class="top">
  <a class="brand" href="/" title="Go to the home page"><svg class="dial" width="28" height="28" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="20" fill="none" stroke="currentColor" stroke-opacity=".26" stroke-width="9"/><path d="M32 12A20 20 0 1 1 12 32" fill="none" stroke="var(--loop)" stroke-width="9" stroke-linecap="round"/><circle cx="32" cy="32" r="7" fill="currentColor"/></svg>in the loop</a>
  <nav class="crumbs" aria-label="Sections">${PAGES.map((p) => `<a href="/${p.slug}/">${esc(shortLabel(p))}</a>`).join(' ')}${timelinesOn() ? ` <a href="/timelines/"${path.startsWith('timelines/') ? ' aria-current="page"' : ''}>Timelines</a>` : ''}</nav>
</header>
<main>
${body}
${signup ? '<itl-signup source="page"></itl-signup>' : ''}
</main>
<footer>
  <p>${PAGES.map((p) => `<a href="/${p.slug}/">${esc(shortLabel(p))}</a>`).join(' ')} ${timelinesOn() ? '<a href="/timelines/">Timelines</a> ' : ''}<a href="/">Live map</a> <a href="/briefing.html">Briefing</a> <a href="/about/">About and how it works</a> <a href="/privacy/">Privacy</a></p>
  <p>In the Loop gathers what credible outlets and reporters publish and shows where each story stands. Headlines belong to the outlets that wrote them; follow the links to read them.</p>
</footer>
</div>
${foot}</body>
</html>
`;
}

function shortLabel(p) {
  return { 'middle-east': 'Middle East', 'eastern-europe': 'Ukraine and NATO east', 'east-asia': 'China and Taiwan', 'latin-america': 'Latin America', 'us-politics': 'US politics', 'canadian-politics': 'Canadian politics' }[p.slug] || p.slug;
}

/** The broad topics on a page's map: the region's own, or a segment's home topics plus its city region's. */
export function topicsOf(h, page) {
  const roots = page.node === page.segment ? [page.node, ...regionsOf(h, page.node)] : [page.node];
  const ids = [...new Set(roots.flatMap((r) => mapChildren(h, r).filter((id) => isTopic(h, id))))];
  return ids.map((id) => ({ id, label: h.get(id).label, about: h.get(id).about || '' }));
}

/** Days a checked "What's happening" text stays up before it must be read again. */
export const SUMMARY_DAYS = 30;

/** "What's happening" for a page, or '' when there is none or its check is too old. */
export function happeningHtml(s, now = new Date()) {
  if (!s || now - new Date(`${s.checked}T00:00:00Z`) > SUMMARY_DAYS * 86_400_000) return '';
  return `<h2>What's happening</h2>
<p>${esc(s.text)}</p>
<p class="meta">Drafted with AI, checked by the editor on <time datetime="${esc(s.checked)}">${esc(day(s.checked))}</time>. Sources: ${s.sources.map((x) => `<a href="${esc(x.url)}" rel="nofollow noopener">${esc(x.name)}</a>`).join(', ')}.${s.note ? ` ${esc(s.note)}` : ''}</p>
`;
}

function summaryHtml(page, summary, now) {
  if (!summary) {
    return `<h2>The last 24 hours</h2>
<div class="card"><p>The latest stories, how many outlets carry each and whether they're confirmed or disputed are on the live map.</p><a class="cta" href="/${page.map}">Open the live map</a></div>`;
  }
  const stories = summary.top.length
    ? `<ol class="stories">${summary.top.map((s) => {
      const n = s.sources.length;
      const names = s.sources.slice(0, 3).map((x) => sourceText(x, s));
      const who = n === 1 ? `by ${esc(names[0])}` : `${n} sources: ${esc(names.join(', '))}${n > 3 ? ' and others' : ''}`;
      return `<li>${s.page ? `<a class="story" href="${esc(s.page)}">${esc(s.headline)}</a>` : `<a class="story" href="${esc(s.url)}" rel="nofollow noopener">${esc(s.headline)}</a>`}
  <div class="meta"><span class="st ${esc(s.status)}">${esc(statusText(s))}</span> · ${who}${s.place ? ` · ${esc(s.place.label)}` : ''} · first seen <time datetime="${esc(s.firstSeen)}">${esc(stamp(new Date(s.firstSeen)))}</time></div></li>`;
    }).join('\n')}</ol>`
    : '<p>A quiet day: no story is being carried by several outlets right now.</p>';
  return `<h2>The last 24 hours</h2>
<div class="card">
  <ul class="stats">
    <li><b>${summary.stories}</b> stories</li>
    <li><b>${summary.confirmed}</b> confirmed</li>
    <li><b>${summary.disputed}</b> disputed</li>
    <li><b>${summary.sources}</b> sources</li>
    <li><b>${summary.articles}</b> articles and <b>${summary.posts - summary.articles}</b> posts</li>
  </ul>
  <h3>Most covered</h3>
  ${stories}
  <p class="meta">Updated <time datetime="${now.toISOString()}">${esc(stamp(now))}</time>. Stories are grouped across outlets by shared links, quotes and wording; no AI.</p>
  <a class="cta" href="/${page.map}">See it all on the live map</a>
</div>`;
}

function conflictHtml(c) {
  const figures = c.figures?.length
    ? `<h3>In numbers</h3><ul class="figures">${c.figures.map((f) => `<li><b>${esc(f.value)}</b> ${esc(f.label)} <span class="src">(<a href="${esc(f.url)}" rel="nofollow noopener">${esc(f.source)}</a>, ${esc(day(f.asOf))})</span></li>`).join('')}</ul>`
    : '';
  const goals = c.goals?.length ? `<h3>What each side wants</h3><ul>${c.goals.map((g) => `<li><b>${esc(g.side)}:</b> ${esc(g.text)}</li>`).join('')}</ul>` : '';
  const timeline = c.timeline?.length
    ? `<h3>Timeline</h3><ul class="timeline">${c.timeline.map((t) => `<li><time datetime="${esc(t.date)}">${esc(day(t.date))}</time>${esc(t.text)}</li>`).join('')}</ul>`
    : '';
  return `<section>
<h2>${esc(c.title)}</h2>
${c.since ? `<p class="kicker">Since ${esc(day(c.since))}</p>` : ''}
${timelinesOn() && TIMELINES.some((t) => t.conflict === c.id) ? `<p><a href="/timelines/${TIMELINES.find((t) => t.conflict === c.id).slug}/">Read it as a timeline${TIMELINES.find((t) => t.conflict === c.id).recap ? ' or play it on the map' : ''}</a></p>` : ''}
${(c.started || []).map((p) => `<p>${esc(p)}</p>`).join('\n')}
${goals}
${c.now ? `<h3>Where it stands</h3><p>${esc(c.now)}</p>` : ''}
${figures}
${timeline}
</section>`;
}

/**
 * One region or segment page. `summary` is regionSummary()'s result, or null
 * for the build-time version. `bg` is the region's backgrounder, if any;
 * `happening` its entry in region-summaries.json.
 */
export function renderPage({ page, h, bg = null, reviewed = null, happening = null, summary = null, now = new Date(), analytics = '' }) {
  const n = h.get(page.node);
  const topics = topicsOf(h, page);
  const description = bg?.teaser
    || `${n.about || n.label} Where each story stands, how many outlets carry it, and what's confirmed or disputed, updated every 15 minutes.`;
  const intro = bg
    ? `<p class="kicker">${esc(bg.kicker)}</p><h1>${esc(bg.title)}</h1><p class="lede">${esc(bg.lede)}</p>`
    : `<p class="kicker">${esc(n.label)}</p><h1>${esc(page.title.split(':')[0])}</h1><p class="lede">${esc(n.about || '')}</p>`;
  const body = `${intro}
<a class="cta" href="/${page.map}">Open the live map</a>
${happeningHtml(happening, now)}${summaryHtml(page, summary, now)}
<h2>What we follow</h2>
<ul class="topics">${topics.map((t) => `<li><a href="/index.html?${page.seg ? `segment=${page.seg}&amp;` : ''}view=${esc(t.id)}"><b>${esc(t.label)}</b></a>${t.about ? `: ${esc(t.about)}` : ''}</li>`).join('')}</ul>
${(bg?.conflicts || []).map(conflictHtml).join('\n')}
${bg && reviewed ? `<p class="meta">Background written by hand and checked on ${esc(day(reviewed))}.${bg.conflicts.filter((c) => c.updated > reviewed).map((c) => ` ${esc(c.title)}: updated ${esc(day(c.updated))}.`).join('')} Every figure names who counted it.</p>` : ''}`;
  const url = `${SITE}${page.slug}/`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'CollectionPage', '@id': url, url, name: page.title, description, isPartOf: { '@id': `${SITE}#website` }, ...(summary ? { dateModified: now.toISOString() } : {}) },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'In the Loop', item: SITE }, { '@type': 'ListItem', position: 2, name: shortLabel(page), item: url }] },
    ],
  };
  return shell({ path: `${page.slug}/`, title: page.title, description, body, jsonLd, analytics });
}

/** The About and how it works page. `counts` are the source counts from the config files. */
export function renderAbout({ counts, analytics = '' }) {
  const body = `<h1>About In the Loop</h1>
<p class="lede">In the Loop helps you stay on top of fast-moving stories without doom-scrolling. It follows credible outlets, reporters and analysts, groups what they publish into stories, and shows where each story stands: how many independent sources carry it, whether it's confirmed or disputed, and what changed since you last looked.</p>
<a class="cta" href="/">Open the live map</a>

<h2>What we cover</h2>
<p>Three segments today: <a href="/middle-east/">geopolitics</a> (the Middle East, <a href="/eastern-europe/">Ukraine and NATO's eastern flank</a>, <a href="/east-asia/">China and Taiwan</a>, <a href="/latin-america/">Latin America and the Caribbean</a>), <a href="/us-politics/">US politics</a> and <a href="/canadian-politics/">Canadian politics</a> (English-language sources for now). More topics come as we add sources.</p>

<h2>Where the stories come from</h2>
<ul>
  <li><b>${counts.voices} accounts on Bluesky</b>: news outlets, reporters, analysts, officials and open-source investigators, each checked by hand. Each has a type and, for state-affiliated outlets, the state's flag.</li>
  <li><b>${counts.outlets} news outlets' RSS feeds</b>, read every 10 to 15 minutes.</li>
  <li><b>${counts.telegram} public Telegram channels</b> (armies, ministries and newsrooms), where official statements often appear first. We show their headline and a link only.</li>
</ul>
<p>We don't post, like or follow anything on any network. We only read public posts and feeds.</p>

<h2>How a story is built</h2>
<p>When several outlets report the same event, we join their posts and articles into one story, using shared links, quotes and similar wording. The headline is the first sentence of the earliest report. Grouping, counts and labels are rules you can read below, not AI.</p>
<p><b>AI writes two things.</b> The first is the Hour by hour entries on the page of a big event, such as strikes on a country. They are written once an hour from the outlets' reports, are labelled "Written by AI", and link every line to its source. An automatic check drops lines whose numbers, quotes or names are not in the reports, but it can't catch every mistake, so follow the link for anything that matters.</p>
<p>The second is the short "What's happening" text at the top of some region pages. AI drafts it from the sources listed under it, and the editor reads it before it goes live. It carries the date it was checked and comes off the page after ${SUMMARY_DAYS} days unless it is checked again.</p>

<h2>What the labels mean</h2>
<ul>
  <li><span class="st corroborated">Confirmed</span>: carried by at least two independent outlets or reporters.</li>
  <li><span class="st official">Official</span>: an official account (a government, army or agency) is a source.</li>
  <li><span class="st reported">Reported once</span>: one source so far. Worth watching, not yet confirmed.</li>
  <li><span class="st disputed">Sources disagree</span>: credible sources contradict each other on the facts.</li>
  <li><b>Breaking</b>: a new event (a strike, an arrest, a resignation, a vote), reported by at least 2 independent sources within 30 minutes of the first report. It stays breaking for an hour. Statements, plans and old news are never breaking.</li>
  <li><b>Hot</b>: a story widely covered right now: at least 4 independent sources in the last 6 hours, or 3 while its topic is running at twice its usual pace.</li>
  <li>Independent sources are outlets, reporters and neutral officials. Analysts, partisan and state-controlled outlets don't count, state media from one country count once, and a side's own claims or a disputed story are never breaking or hot.</li>
</ul>

<h2>Political lean</h2>
<p>In the US and Canadian politics segments, each source carries a lean label (left, centre-left, centre, centre-right, right). These are our own first call, so you can see the mix behind a story at a glance. Bluesky leans left on North American politics, so we add right-of-centre outlets through their news feeds where we can.</p>

<h2>Who runs it</h2>
<p>In the Loop is an independent project.</p>

<h2>Background pages</h2>
<p>The region pages carry backgrounders written and checked by hand. Every figure names who counted it, the date and a link, and when sources disagree we say whose number it is.</p>
`;
  const jsonLd = { '@context': 'https://schema.org', '@type': 'AboutPage', '@id': `${SITE}about/`, url: `${SITE}about/`, name: 'About In the Loop', isPartOf: { '@id': `${SITE}#website` }, about: { '@id': `${SITE}#org` }, mainEntity: { '@type': 'Organization', '@id': `${SITE}#org`, name: 'In the Loop', url: SITE } };
  return shell({
    path: 'about/',
    title: 'About and how it works',
    description: 'How In the Loop picks its sources, groups reports into stories and decides what is confirmed, disputed or breaking, and the two places AI writes.',
    body,
    jsonLd,
    analytics,
  });
}

/** /privacy/: what we collect (analytics, the email list) and how to remove an address. */
export function renderPrivacy({ analytics = '', updated = '26 November 2026' } = {}) {
  const body = `<h1>Privacy</h1>
<p class="kicker">Last updated ${updated}</p>
<p class="lede">In the Loop is a small independent project run from Canada. We collect as little as we can: visit counts, and your email address if you give it to us.</p>

<h2>Visit counts (Google Analytics)</h2>
<p>We use Google Analytics 4 to count visits and see which parts of the map people use. Ads features and Google signals are off, and we sell nothing. In the EU, the UK, Switzerland and Quebec analytics cookies stay off unless you press "OK" on the strip at the top of the page; anywhere, "No thanks" turns them off. Without cookies Google only receives anonymous pings that can't be tied to you.</p>

<h2>Your email address</h2>
<p>If you sign up for our email brief, we store your address on our own server in Canada, with the date you signed up and the sign-up box you used, as a record that you asked for it. We don't store your IP address. We use it only to send you In the Loop's brief, never share or sell it, and don't send anything else.</p>
<p>We haven't started sending yet. When we do, you'll first get one email asking you to confirm; if you don't, you won't hear from us again. Every email will have a one-click unsubscribe link, and will say who it's from.</p>
<p>When we start sending, the emails will go out through an email delivery service, which will process your address only to deliver them. We'll name it here before the first email.</p>

<h2>News alerts</h2>
<p>If you turn on alerts (the bell on the map), your browser gives us an address at its push service (Google, Mozilla, Apple or Microsoft) that only lets us send notifications to that browser. We keep it on our own server in Canada with the topics you picked, your time zone (so quiet hours work) and which alerts we sent you, for 30 days. It isn't linked to your name, email or IP address. The alerts themselves are encrypted so the push service can't read them.</p>
<p>To stop them, open the bell and press "Turn off alerts", or block notifications for this site in your browser; either way we delete the address.</p>

<h2>Remove your address</h2>
<p>Type the address you signed up with and we'll delete it from our list straight away.</p>
<form class="forget" onsubmit="event.preventDefault();var f=this,m=f.nextElementSibling;fetch('https://api.inthelooplive.com/forget',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:f.email.value})}).then(function(r){m.textContent=r.ok?'Done. If that address was on our list, it is gone.':'That didn\\'t work. Check the address and try again.'}).catch(function(){m.textContent='That didn\\'t work. Please try again in a minute.'})">
  <input type="email" name="email" required autocomplete="email" aria-label="Email address to remove" placeholder="you@example.com">
  <button type="submit">Remove my address</button>
</form>
<p role="status"></p>

<h2>How long we keep things</h2>
<ul>
  <li>Your email address: until you unsubscribe or remove it. After an unsubscribe we keep only the fact that the address unsubscribed, so we never email it again by mistake; removing it deletes that too.</li>
  <li>Alerts: the push address until you turn alerts off or your browser drops it; the record of which alerts we sent, 30 days.</li>
  <li>Our server keeps daily backups of the list and of alert sign-ups for 14 days.</li>
  <li>Google Analytics keeps visit data for its default 2 months.</li>
</ul>
`;
  return shell({
    path: 'privacy/',
    title: 'Privacy',
    description: 'What In the Loop collects (visit counts and, if you sign up, your email address), why, and how to remove it.',
    body,
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', '@id': `${SITE}privacy/`, url: `${SITE}privacy/`, name: 'Privacy', isPartOf: { '@id': `${SITE}#website` } },
    analytics,
    signup: false,
  });
}

/**
 * The "not found" page GitHub Pages serves for any missing address (404.html,
 * 12 Dec 2026 SEO review). Until then a story page that had left the server's
 * 7 days showed GitHub's own error. A missing /story/<key>/ address forwards to
 * the live map with that story's key, which opens it if the map still has it;
 * anything else gets links to every section. noindex: it is never a result.
 */
export function render404({ analytics = '' } = {}) {
  const body = `<h1>That page isn't here</h1>
<p class="lede">It may have moved, or it was a story that has dropped out of our archive. Everything we follow is on the live map.</p>
<a class="cta" id="go" href="/">Open the live map</a>
<h2>Sections</h2>
<ul class="topics">${PAGES.map((p) => `<li><a href="/${p.slug}/">${esc(p.title)}</a></li>`).join('')}${timelinesOn() ? '<li><a href="/timelines/">Timelines</a></li>' : ''}<li><a href="/briefing.html">Daily briefing</a></li><li><a href="/about/">About and how it works</a></li></ul>
<script>(function(){var m=location.pathname.match(/^\\/story\\/([0-9a-z]{8})\\/?$/);if(!m)return;var u='/index.html?story='+m[1];document.getElementById('go').href=u;location.replace(u);})();</script>`;
  return shell({
    path: '404.html',
    title: 'Page not found',
    description: 'This page is not on In the Loop any more. The live map has every story we follow.',
    body,
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Page not found', isPartOf: { '@id': `${SITE}#website` } },
    analytics,
    signup: false,
    noindex: true,
  });
}

/**
 * /llms.txt (llmstxt.org): a plain-language map of the site for AI assistants
 * and their crawlers, which don't run the map's JavaScript. Facts only, the
 * same ones the About page states; no instructions to the assistant.
 */
export function llmsTxt({ counts = null } = {}) {
  const c = counts ? ` (${counts.voices} accounts on Bluesky, ${counts.outlets} news outlets' feeds, ${counts.telegram} public Telegram channels)` : '';
  return `# In the Loop

> In the Loop is a free live map of world news, US politics and Canadian politics. It gathers what credible outlets and reporters publish${c}, groups reports of the same event across outlets, and shows where each story stands: reported once, confirmed by two independent sources, claimed by one side, or disputed. Headlines are the outlets' own, with links. AI writes only two things, both labelled and sourced: the Hour by hour entries on a big event's page, and the short "What's happening" text on some region pages, which the editor checks first.

Labels follow fixed rules, explained on the About page: "Confirmed" means two independent sources; a state-affiliated outlet is labelled with its country and its claims read as "Iran claims", never as confirmation; "Breaking" and "Hot" depend on how many outlets report a new event and how fast.

## Sections
- [Live map](${SITE}): the home page, updated every few minutes
- [Middle East](${SITE}middle-east/): the war with Iran, Gaza and Lebanon, with a backgrounder and the last 24 hours
- [Ukraine and NATO's eastern flank](${SITE}eastern-europe/)
- [China and Taiwan](${SITE}east-asia/)
- [Latin America and the Caribbean](${SITE}latin-america/): Venezuela, US strikes at sea, Cuba, Haiti and Mexico
- [US politics](${SITE}us-politics/): the White House, Congress, courts and states
- [Canadian politics](${SITE}canadian-politics/): Ottawa and the provinces
${timelinesOn() ? `- [Timelines](${SITE}timelines/): how each conflict got here, moment by moment, with sources
` : ''}- [Daily briefing](${SITE}briefing.html)

## Stories
- Each story that two or more outlets reported has its own page at ${SITE}story/<key>/ with who reported it, when, its status and how it developed. The sitemap lists them: ${SITE}sitemap.xml

## About
- [About and how it works](${SITE}about/): sources, how they are chosen, what each label means
- [Privacy](${SITE}privacy/)
`;
}

// ---- Story pages (project review D4, 3 Dec 2026) ----
// One plain page per storyline the server keeps (stories.json, 7 days), at
// /story/<key>/ (src/story-links.js): the headline, where it stands, who
// reported it and how it developed. Written by tools/make-pages.js every 15
// minutes with the region pages. No AI: headlines and excerpts are the
// outlets' own words, with links; Telegram excerpts stay short.

const oneLine = (t, n) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1).replace(/[\s,;:–-]+\S*$/, '')}…` : x; };
const MOMENT = {
  corroborated: 'Now confirmed by two independent sources',
  claimed: 'Only one side says this so far',
  reported: 'Reported by one independent source',
  disputed: 'Sources disagree',
  official: 'Official',
};

/** The moments of a stored storyline worth showing, oldest first (like the briefing's "How it developed"). */
export function momentsOf(st) {
  let events = (st.events || []).filter((e) => !(e.kind === 'status' && !e.from));
  const first = events.find((e) => e.kind === 'first');
  const same = first && events.find((e) => (e.kind === 'claim' || e.kind === 'witness') && e.at === first.at && e.by === first.by);
  if (same) events = events.filter((e) => e !== first).map((e) => (e === same ? { ...e, isFirst: true } : e));
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** One moment as a sentence (HTML). */
export function momentHtml(e, claimed) {
  const quote = e.text ? `: <a href="${esc(e.url)}" rel="nofollow noopener">${esc(oneLine(e.text, 160))}</a>` : '';
  const lead = e.isFirst ? 'First report: ' : '';
  if (e.kind === 'first') return `<b>First reported</b> by ${esc(e.by)}${quote}`;
  if (e.kind === 'claim') return `<b>${lead}${esc(sideName(e.side))} ${/s$/.test(sideName(e.side)) ? 'claim' : 'claims'}</b>, via ${esc(e.by)}${quote}`;
  if (e.kind === 'witness') return `<b>${lead}${e.isFirst ? 'independent' : 'Independent'} report</b> from ${esc(e.by)}${quote}`;
  if (e.to === 'corroborated') return `<b>${claimed ? 'Now confirmed: a source outside the conflict reports it too' : MOMENT.corroborated}</b>${e.by ? ` (${esc(e.by)})` : ''}`;
  return `<b>${esc(MOMENT[e.to] || e.to)}</b>`;
}

/** Where a storyline sits: its place and region labels, from the hierarchy. */
export function placeOfStory(h, st) {
  const id = st.topicId && h.nodes.has(st.topicId) ? st.topicId : st.region;
  const place = h.nodes.has(id) ? h.get(id).label : '';
  const region = h.nodes.has(st.region) ? h.get(st.region).label : '';
  return { place, region: region && region !== place ? region : '' };
}

/**
 * A storyline's page. `st` is one stories.json storyline, `key` its short key,
 * `image` the preview image's path on the site.
 */
export function renderStoryPage({ st, key, h, now = new Date(), analytics = '', image = 'og-image.png' }) {
  const { place, region } = placeOfStory(h, st);
  const headline = oneLine(st.headline, 160);
  const n = st.sources?.length || 0;
  const status = statusText(st);
  const moments = momentsOf(st);
  const claimed = moments.some((e) => e.kind === 'claim');
  const firstBy = moments[0]?.by;
  const description = `${status}${n ? `, ${plural(n, 'source')}` : ''}. ${place}${region ? `, ${region}` : ''}. First reported ${stamp(new Date(st.firstSeen))}${firstBy ? ` by ${firstBy}` : ''}.`;
  const sides = st.sides?.length
    ? `<h2>What each side says</h2><ul>${st.sides.map((x) => `<li><b>${esc(sideName(x.side))}</b>, via ${esc(x.by)} (<time datetime="${esc(x.at)}">${esc(stamp(new Date(x.at)))}</time>): <a href="${esc(x.url)}" rel="nofollow noopener">${esc(oneLine(x.text, 200))}</a></li>`).join('')}</ul>${st.status === 'claimed' ? '<p class="meta">No source outside the conflict has reported this yet.</p>' : ''}`
    : '';
  const disputed = st.disputed?.length ? `<p class="meta">Sources disagree on this story; their reports are below, side by side.</p>` : '';
  const timeline = moments.length
    ? `<h2>How it developed</h2><ul class="timeline">${moments.map((e) => `<li><time datetime="${esc(e.at)}">${esc(stamp(new Date(e.at)))}</time>${momentHtml(e, claimed)}</li>`).join('')}</ul>`
    : '';
  const body = `<p class="kicker">${esc(place)}${region ? ` · ${esc(region)}` : ''}</p>
<h1>${esc(headline)}</h1>
<ul class="stats">
  <li><span class="st ${esc(st.status)}">${esc(status)}</span></li>
  <li><b>${n}</b> ${n === 1 ? 'source' : 'sources'}</li>
  <li><b>${st.postCount || 0}</b> reports</li>
  <li>First reported <time datetime="${esc(st.firstSeen)}">${esc(stamp(new Date(st.firstSeen)))}</time></li>
  <li>Latest <time datetime="${esc(st.lastSeen)}">${esc(stamp(new Date(st.lastSeen)))}</time></li>
</ul>
${st.region === 'world-news' ? '<a class="cta" href="/">See what else is happening on the live map</a>' : `<a class="cta" href="/index.html?${SEGMENT_OF_REGION[st.region] ? `segment=${SEGMENT_OF_REGION[st.region]}&amp;` : ''}story=${esc(key)}">Open it on the live map</a>`}
${disputed}
${n ? `<h2>Who reported it</h2><p>${st.sources.map(esc).join(', ')}</p>` : ''}
${sides}
${timeline}
${st.url ? `<p><a href="${esc(st.url)}" rel="nofollow noopener">Read the main report</a></p>` : ''}
<p class="meta">Updated <time datetime="${now.toISOString()}">${esc(stamp(now))}</time>. Reports are grouped across outlets by shared links, quotes and wording, and "confirmed" means two independent sources; <a href="/about/">how it works</a>. No AI.</p>`;
  const path = `story/${key}/`;
  const url = `${SITE}${path}`;
  const regionPage = PAGES.find((p) => p.node === st.region);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': url, url, name: headline, description, isPartOf: { '@id': `${SITE}#website` }, datePublished: st.firstSeen, dateModified: st.lastSeen },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'In the Loop', item: SITE }, ...(region ? [{ '@type': 'ListItem', position: 2, name: region, item: regionPage ? `${SITE}${regionPage.slug}/` : SITE }] : []), { '@type': 'ListItem', position: region ? 3 : 2, name: headline, item: url }] },
    ],
  };
  return shell({ path, title: headline, description, body, jsonLd, analytics, image, type: 'article', noindex: !storyIndexable(st) });
}
