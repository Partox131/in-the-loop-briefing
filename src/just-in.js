// "Just in", then "Breaking" (19 Dec 2026, the editor picked it from how outlets
// word their alerts): a breaking story says JUST IN for its first 15 minutes,
// then BREAKING with how long ago it broke. Tiny on purpose, so the push
// service, Studio and the page can all use it.

export const JUST_IN_MINUTES = 15;

/** True in the first 15 minutes after `brokeAt` (an ISO time or ms). */
export function isJustIn(brokeAt, now = Date.now()) {
  const at = typeof brokeAt === 'number' ? brokeAt : Date.parse(brokeAt);
  return Number.isFinite(at) && +new Date(now) - at < JUST_IN_MINUTES * 60_000;
}

/** "just now", "12 min ago", "3h ago", "2d ago". */
export function agoText(at, now = Date.now()) {
  const m = Math.round((+new Date(now) - (typeof at === 'number' ? at : Date.parse(at))) / 60000);
  if (!(m >= 1)) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}
