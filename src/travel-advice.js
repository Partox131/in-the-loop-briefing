// "What this means for you" (19 Dec 2026, from the Fort Emergency review, idea 6):
// a story's country with a serious US or UK travel warning gets one short line in the
// videos and their captions, from the server's events.json `advice` (US State Department,
// public domain; UK FCDO, Open Government Licence). Facts from the two governments only,
// in their own terms: no AI, no advice of ours.
//
// Pure functions: tested in test/travel-advice.test.js.

const HOUR = 3_600_000;
/** US levels worth a line (src/events.js US_LEVELS 3 and 4), as a chip says them and as the voice does. */
const US = { 3: ['reconsider travel', (c) => `reconsider travel to ${c}`], 4: ['do not travel', (c) => `do not travel to ${c}`] };
/** UK levels (src/events.js UK_LEVELS): 2 and up beside a US warning, 3 and up on their own. */
const UK = {
  1: ['against all but essential travel to parts', (c) => `against all but essential travel to parts of ${c}`],
  2: ['against all travel to parts', (c) => `against all travel to parts of ${c}`],
  3: ['against all but essential travel', (c) => `against all but essential travel to ${c}`],
  4: ['against all travel', (c) => `against all travel to ${c}`],
};
/** How the voice names a country where its map name reads oddly. */
const SPOKEN = { Palestine: 'Gaza', 'United Arab Emirates': 'the UAE' };

/**
 * The travel warning for the first of `countries` that has a serious one, or null.
 * @param {string[]} countries  map names (public/maps.json), first is the story's main country
 * @param {object} events       events.json: { advice: { [country]: { us: {level, url}, uk: {level, url} } }, changes: [...] }
 * @param {{now?: number}} o    a change in the last 48 hours is marked new
 * @returns {{country, chip, say, line, url, fresh}|null}
 *   chip  on screen: "US: do not travel · UK: against all travel"
 *   say   a sentence for a voice: "If you're travelling: the US says do not travel to Iran, and the UK advises against all travel to Iran."
 *   line  for a caption: "Travel: US says do not travel to Iran; UK advises against all travel (travel.state.gov, gov.uk)."
 */
export function adviceFor(countries, events, { now = Date.now() } = {}) {
  const advice = events?.advice || {};
  for (const country of countries || []) {
    const a = advice[country];
    if (!a) continue;
    const us = US[a.us?.level] || null;
    const ukLevel = a.uk?.level || 0;
    const uk = ukLevel >= (us ? 2 : 3) ? UK[ukLevel] : null;
    if (!us && !uk) continue;
    const name = SPOKEN[country] || country;
    const chip = [us && `US: ${us[0]}`, uk && `UK: ${uk[0]}`].filter(Boolean).join(' · ');
    const parts = [us && `the US says ${us[1](name)}`, uk && `the UK advises ${uk[1](name)}`].filter(Boolean);
    const fresh = (events?.changes || []).find((c) => c.country === country && c.raised && now - Date.parse(c.at) <= 48 * HOUR) || null;
    const sites = [us && 'travel.state.gov', uk && 'gov.uk'].filter(Boolean).join(', ');
    return {
      country,
      chip: fresh ? `New · ${chip}` : chip,
      say: `If you're travelling: ${parts.join(', and ')}.`,
      line: `Travel: ${parts.join('; ').replace(/^the /, '').replace(/; the /, '; ')}${fresh ? ` (${fresh.by} raised it ${new Date(fresh.at).toLocaleDateString('en-US', { timeZone: 'America/Toronto', month: 'short', day: 'numeric' })})` : ''} (${sites}).`,
      url: (us ? a.us.url : a.uk.url) || null,
      fresh: !!fresh,
    };
  }
  return null;
}
