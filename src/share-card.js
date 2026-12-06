// Share card (Amir, 2 Dec 2026, from the second Inspora review): one tall
// 1080×1920 image per story, for Studio's social posts and the "Share card"
// button in the story panel. It carries the story's area and time, its
// Breaking/Hot and status chips, the headline, a crop of the story's map with
// a marker, who reported (the source squares), the sources, when it was first
// reported, and our logo and address.
//
// Drawn on a 2D canvas, so it works in any browser with no library: the page
// builds the model (cardModel), waits for its fonts, then calls drawCard.
// The layout helpers (wrapLines, fitHeadline, mapCrop) are plain functions,
// tested in Node with a fake text measure.

export const CARD = { width: 1080, height: 1920 };
const PAD = 84;
const INNER = CARD.width - 2 * PAD;
const MAP_H = 620;

export const THEMES = {
  light: {
    bg: '#FFFFFF', ink: '#141729', muted: '#5F6476', line: '#EAECF1',
    sea: '#E6EAF3', land: '#FAFBFD', border: '#C9CEDC', focus: '#DCE2FB',
    loop: '#3047D6', dialTrack: '#E2E5EF',
    chip: {
      breaking: ['#C8102E', '#FFFFFF'], hot: ['#C2410C', '#FFFFFF'],
      corroborated: ['#E3F2EE', '#0F6B5C'], official: ['#E3F2EE', '#0F6B5C'],
      reported: ['#FBEFD8', '#8A5608'], claimed: ['#EEF0F5', '#5F6476'], disputed: ['#F8E6F1', '#9B2C74'],
    },
    sq: { source: '#0F6B5C', claim: '#5F6476', other: '#C9CDD8' },
  },
  dark: {
    bg: '#12142B', ink: '#E7E9F5', muted: '#A3A8C8', line: '#2A2D50',
    sea: '#161935', land: '#23274A', border: '#343A6A', focus: '#353E85',
    loop: '#7C8FFF', dialTrack: '#2A2E52',
    chip: {
      breaking: ['#C8102E', '#FFFFFF'], hot: ['#C2410C', '#FFFFFF'],
      corroborated: ['#123B36', '#7FD6C2'], official: ['#123B36', '#7FD6C2'],
      reported: ['#3A2E14', '#F0C27A'], claimed: ['#24284A', '#A3A8C8'], disputed: ['#3A1C33', '#F0A8D6'],
    },
    sq: { source: '#7FD6C2', claim: '#A3A8C8', other: '#3A3F68' },
  },
};

export const FONT = {
  body: "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif",
  wordmark: "'Bricolage Grotesque', Inter, system-ui, sans-serif",
};
/** Fonts the page should load (document.fonts.load) before drawing. */
export const FONTS_NEEDED = ['650 80px Inter', '600 34px Inter', '500 34px Inter', '700 34px Inter', "800 46px 'Bricolage Grotesque'"];

const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();

/**
 * Split `text` into lines no wider than `width` (measure(text) -> px). At most
 * `maxLines`; the last one ends with "…" when the text is cut.
 */
export function wrapLines(text, measure, width, maxLines = Infinity) {
  const words = clean(text).split(' ').filter(Boolean);
  const lines = [];
  let cur = '';
  let i = 0;
  for (; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (!cur || measure(next) <= width) { cur = next; continue; }
    lines.push(cur);
    cur = words[i];
    if (lines.length === maxLines) { cur = ''; break; }
  }
  if (cur) lines.push(cur);
  const cut = i < words.length;
  if (cut && lines.length) {
    let last = lines[lines.length - 1];
    while (last.includes(' ') && measure(`${last}…`) > width) last = last.slice(0, last.lastIndexOf(' '));
    lines[lines.length - 1] = `${last.replace(/[\s,;:–-]+$/, '')}…`;
  }
  // A single word wider than the line is left as it is (rare: long URLs are stripped upstream).
  return lines;
}

/** The biggest headline size (of `sizes`) that fits in `maxLines`; else the smallest, cut. */
export function fitHeadline(text, measureAt, width, { sizes = [84, 76, 68, 60, 54], maxLines = 5 } = {}) {
  for (const size of sizes) {
    const lines = wrapLines(text, (s) => measureAt(s, size), width);
    if (lines.length <= maxLines) return { size, lines };
  }
  const size = sizes.at(-1);
  return { size, lines: wrapLines(text, (s) => measureAt(s, size), width, maxLines) };
}

/**
 * The part of a map view to show around a story: a box of the card map's shape,
 * about `share` of the view wide, centred on the story's place and kept inside
 * the view. Returns { x, y, w, h } in view pixels.
 */
export function mapCrop(view, at, { aspect = INNER / MAP_H, share = 0.62 } = {}) {
  const vw = view.width, vh = view.height;
  let w = Math.min(vw, vw * share), h = w / aspect;
  if (h > vh) { h = vh; w = h * aspect; }
  const [cx, cy] = at || [vw / 2, vh / 2];
  const x = Math.min(Math.max(cx - w / 2, 0), Math.max(vw - w, 0));
  const y = Math.min(Math.max(cy - h / 2, 0), Math.max(vh - h, 0));
  return { x, y, w, h };
}

/** "Dec 2 · 10:00 AM ET", Toronto time. */
export function cardTime(at) {
  const d = new Date(at);
  if (Number.isNaN(+d)) return '';
  const day = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', month: 'short', day: 'numeric' }).format(d);
  const time = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' }).format(d);
  return `${day} · ${time} ET`;
}

/** "35 min ago" / "3h ago" against `now`. */
export function agoText(at, now) {
  const m = Math.round((+new Date(now) - Date.parse(at)) / 60000);
  if (!(m >= 1)) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}

const plural = (n, w) => `${n} ${n === 1 ? w : `${w}s`}`;

/**
 * The title of a card with no headline we may show (a Telegram-only story): the
 * place and who reported it, never "What's happening in Lebanon" (Amir, 6 Dec 2026).
 */
export function placeHeadline(label, lead) {
  const names = (lead?.sources || []).filter(Boolean);
  if (!names.length) return `New reports from ${label}`;
  const who = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names[0]}, ${names[1]} and ${plural(names.length - 2, 'other')}`;
  return `${label}: new reports from ${who}`;
}

/**
 * Everything the card shows, from one story as the live page has it.
 *   story: { label, place: {lon, lat}?, area: 'Middle East'? }
 *   lead:  the story's main storyline (headline, status, statusText, tally, sources, firstSeen, firstBy, telegram)
 *   alert: { kind: 'breaking' | 'hot', headline? } or null
 * Telegram text never goes on the card (Telegram's terms; Amir, 2 Dec 2026):
 * a Telegram-led story takes another outlet's headline (lead.plainHeadline),
 * else its place and who reported it.
 */
export function cardModel({ story, lead, alert = null, now = new Date(), statusText = (s) => s, url = 'inthelooplive.com', bio = false }) {
  const alertTelegram = Boolean(alert?.telegram || alert?.story?.telegram);
  const title = (alert?.headline && !alertTelegram && alert.headline)
    || (!lead?.telegram && lead?.headline)
    || lead?.plainHeadline || alert?.story?.plainHeadline
    || placeHeadline(story.label, lead);
  const headline = clean(String(title).replace(/https?:\/\/\S+/g, ''));
  const chips = [];
  if (alert?.kind === 'breaking') chips.push({ text: 'Breaking', tone: 'breaking', dot: true });
  else if (alert?.kind === 'hot') chips.push({ text: 'Hot', tone: 'hot', dot: true });
  if (lead?.status) chips.push({ text: statusText(lead), tone: lead.status });
  const tally = (lead?.tally || []).slice(0, 12);
  const independent = tally.filter((x) => x.kind === 'source').length;
  const rows = [];
  if (tally.length) rows.push({ label: 'Who reported', tally: tally.map((x) => x.kind), value: plural(independent, 'independent source') }); // the words storyFacts uses (UI review S1)
  const names = [...new Set(tally.filter((x) => x.kind === 'source').map((x) => x.name))];
  const srcs = names.length ? names : (lead?.sources || []);
  if (srcs.length) rows.push({ label: 'Sources', value: srcs.slice(0, 3).join(', ') + (srcs.length > 3 ? ` +${srcs.length - 3}` : '') });
  if (lead?.firstSeen) rows.push({ label: 'First reported', value: `${agoText(lead.firstSeen, now)}${lead.firstBy ? `, by ${lead.firstBy}` : ''}` });
  return {
    kicker: [story.area, story.label].filter((v, i, a) => v && a.indexOf(v) === i).join(' · '),
    when: cardTime(now),
    chips,
    headline,
    place: story.place && Number.isFinite(story.place.lon) ? { lon: story.place.lon, lat: story.place.lat, label: story.label } : null,
    rows,
    // An Instagram Story can't carry a link (Amir, 4 Dec 2026): it points to the profile's bio link, which opens this story.
    url: bio ? 'Full story: link in bio' : url,
    bio,
  };
}

/** Alt text for the image (Bluesky and screen readers). */
export function cardAlt(m) {
  return [
    m.chips.map((c) => c.text).join(', '),
    m.headline,
    m.place ? `Map of ${m.place.label}.` : '',
    ...m.rows.map((r) => `${r.label}: ${r.value}.`),
    `In the Loop, ${m.url}`,
  ].filter(Boolean).join('. ').replace(/\.\./g, '.').slice(0, 1000);
}

// ---------- drawing ----------

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Where the place's name goes beside the marker: right of it, else left, else
 * centred under it, always inside the map (cut with "…" if it is wider than the
 * map). Amir, 4 Dec 2026: a Story showed "s on the administration", cut by the edge.
 */
export function labelSpot(label, measure, { x, y }, box, gap = 84, edge = 20) {
  const room = box.w - 2 * edge;
  let text = String(label || '');
  if (measure(text) > room) { while (text && measure(`${text}…`) > room) text = text.slice(0, -1).trimEnd(); text = `${text}…`; }
  const w = measure(text);
  if (x + gap + w <= box.x + box.w - edge) return { text, x: x + gap, y };
  if (x - gap - w >= box.x + edge) return { text, x: x - gap - w, y };
  const lx = Math.min(Math.max(x - w / 2, box.x + edge), box.x + box.w - edge - w);
  const below = y + gap + 10 <= box.y + box.h - edge;
  return { text, x: lx, y: below ? y + gap + 10 : y - gap - 10 };
}

function drawMap(ctx, m, t, view, project, top, h = MAP_H) {
  const box = { x: PAD, y: top, w: INNER, h };
  ctx.save();
  roundRect(ctx, box.x, box.y, box.w, box.h, 36);
  ctx.fillStyle = t.sea;
  ctx.fill();
  ctx.clip();
  const at = project(view, m.place.lon, m.place.lat);
  const c = mapCrop(view, at, { aspect: box.w / box.h });
  const k = box.w / c.w;
  // The marker in card pixels (isPointInPath takes untransformed points).
  const x = box.x + (at[0] - c.x) * k, y = box.y + (at[1] - c.y) * k;
  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.scale(k, k);
  ctx.translate(-c.x, -c.y);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.6 / k;
  for (const country of view.countries || []) {
    if (!country.d) continue;
    const p = new Path2D(country.d);
    ctx.fillStyle = ctx.isPointInPath(p, x, y) ? t.focus : t.land;
    ctx.fill(p);
    ctx.strokeStyle = t.border;
    ctx.stroke(p);
  }
  ctx.restore();
  // The marker: a soft ring and a dot, with the place's name beside it.
  const tone = m.chips[0]?.tone === 'breaking' ? '#C8102E' : m.chips[0]?.tone === 'hot' ? '#C2410C' : t.loop;
  ctx.fillStyle = tone;
  ctx.globalAlpha = 0.16;
  ctx.beginPath(); ctx.arc(x, y, 64, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.3;
  ctx.beginPath(); ctx.arc(x, y, 36, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = t.bg; ctx.stroke();
  ctx.font = `600 34px ${FONT.body}`;
  const at2 = labelSpot(m.place.label, (s) => ctx.measureText(s).width, { x, y }, box);
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10; ctx.strokeStyle = t.sea; ctx.lineJoin = 'round';
  ctx.strokeText(at2.text, at2.x, at2.y);
  ctx.fillStyle = t.ink;
  ctx.fillText(at2.text, at2.x, at2.y);
  ctx.restore();
  roundRect(ctx, box.x, box.y, box.w, box.h, 36);
  ctx.lineWidth = 2; ctx.strokeStyle = t.line; ctx.stroke();
  ctx.textBaseline = 'alphabetic';
  return top + box.h;
}

function drawDial(ctx, t, x, y, size) {
  const s = size / 64;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineWidth = 9;
  ctx.strokeStyle = t.dialTrack;
  ctx.beginPath(); ctx.arc(32, 32, 20, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = t.loop;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(32, 32, 20, -Math.PI / 2, Math.PI, false); ctx.stroke();
  ctx.fillStyle = t.ink;
  ctx.beginPath(); ctx.arc(32, 32, 7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/**
 * Draw the card on a 1080×1920 canvas context.
 * `view` is the story's map view from maps.json (with `countries`), `project`
 * is src/geo.js project; without them, or without a place, the map is left out.
 */
export function drawCard(ctx, m, { theme = 'light', view = null, project = null } = {}) {
  const t = THEMES[theme] || THEMES.light;
  ctx.save();
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, CARD.width, CARD.height);
  ctx.textBaseline = 'alphabetic';

  // Top line: area · story, and the time.
  let y = 140;
  ctx.font = `600 30px ${FONT.body}`;
  ctx.fillStyle = t.muted;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';
  const when = m.when.toUpperCase();
  const ww = ctx.measureText(when).width;
  const kick = wrapLines(m.kicker.toUpperCase(), (s) => ctx.measureText(s).width, INNER - ww - 40, 1)[0] || '';
  ctx.fillText(kick, PAD, y);
  ctx.fillText(when, CARD.width - PAD - ww, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  // Chips.
  y += 64;
  let x = PAD;
  ctx.font = `700 34px ${FONT.body}`;
  for (const c of m.chips) {
    const [bg, fg] = t.chip[c.tone] || t.chip.reported;
    const tw = ctx.measureText(c.text).width + (c.dot ? 34 : 0);
    const w = tw + 60, h = 66;
    if (x + w > CARD.width - PAD) break;
    roundRect(ctx, x, y, w, h, 33);
    ctx.fillStyle = bg; ctx.fill();
    ctx.fillStyle = fg;
    if (c.dot) { ctx.beginPath(); ctx.arc(x + 42, y + h / 2, 9, 0, Math.PI * 2); ctx.fill(); }
    ctx.textBaseline = 'middle';
    ctx.fillText(c.text, x + 30 + (c.dot ? 34 : 0), y + h / 2 + 2);
    ctx.textBaseline = 'alphabetic';
    x += w + 16;
  }
  if (m.chips.length) y += 66;

  // Headline: as big as fits in 5 lines (6 without a map).
  const hasMap = Boolean(m.place && view && project);
  const hl = fitHeadline(m.headline, (s, size) => { ctx.font = `650 ${size}px ${FONT.body}`; return ctx.measureText(s).width; }, INNER, hasMap ? {} : { sizes: [96, 88, 80, 72, 64], maxLines: 7 });
  ctx.font = `650 ${hl.size}px ${FONT.body}`;
  ctx.fillStyle = t.ink;
  const lh = Math.round(hl.size * 1.08);
  y += 40;
  for (const line of hl.lines) { y += lh; ctx.fillText(line, PAD, y - Math.round(hl.size * 0.2)); }

  // Map.
  // The map takes the room left between the headline and the rows (420–760 px).
  const footTop = CARD.height - 96 - 64;
  const mapH = Math.round(Math.min(760, Math.max(420, footTop - 70 - (40 + m.rows.length * 88) - (y + 48))));
  if (hasMap) y = drawMap(ctx, m, t, view, project, y + 48, mapH);

  // Rows.
  y += 40;
  const rowH = 88;
  for (const r of m.rows) {
    ctx.fillStyle = t.line;
    ctx.fillRect(PAD, y, INNER, 2);
    const mid = y + rowH / 2 + 2;
    ctx.textBaseline = 'middle';
    ctx.font = `500 34px ${FONT.body}`;
    ctx.fillStyle = t.muted;
    ctx.fillText(r.label, PAD, mid);
    const lw = ctx.measureText(r.label).width;
    ctx.font = `700 34px ${FONT.body}`;
    const maxW = INNER - lw - 40;
    let val = r.value;
    if (r.tally) {
      // squares, then the count
      const sq = 30, gap = 8;
      const vw = ctx.measureText(val).width;
      const n = Math.min(r.tally.length, Math.floor((maxW - vw - 24) / (sq + gap)));
      let sx = CARD.width - PAD - vw - 24 - n * (sq + gap) + gap;
      for (const kind of r.tally.slice(0, n)) {
        roundRect(ctx, sx, mid - sq / 2, sq, sq, 7);
        if (kind === 'claim') { ctx.setLineDash([6, 5]); ctx.lineWidth = 3; ctx.strokeStyle = t.sq.claim; ctx.stroke(); ctx.setLineDash([]); }
        else { ctx.fillStyle = t.sq[kind] || t.sq.other; ctx.fill(); }
        sx += sq + gap;
      }
    } else {
      val = wrapLines(val, (s) => ctx.measureText(s).width, maxW, 1)[0] || '';
    }
    ctx.fillStyle = t.ink;
    ctx.fillText(val, CARD.width - PAD - ctx.measureText(val).width, mid);
    ctx.textBaseline = 'alphabetic';
    y += rowH;
  }

  // Footer: the dial, the wordmark and the address.
  const fy = CARD.height - 96 - 64;
  drawDial(ctx, t, PAD, fy, 64);
  ctx.textBaseline = 'middle';
  ctx.font = `800 46px ${FONT.wordmark}`;
  ctx.fillStyle = t.ink;
  ctx.fillText('in the loop', PAD + 86, fy + 34);
  ctx.font = `${m.bio ? 700 : 500} 34px ${FONT.body}`;
  ctx.fillStyle = m.bio ? t.loop : t.muted;
  ctx.fillText(m.url, CARD.width - PAD - ctx.measureText(m.url).width, fy + 34);
  ctx.restore();
}
