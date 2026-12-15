// Map views for the live page: a simple equirectangular projection, so the
// browser can place bubbles by longitude/latitude without a map library.
// The country outlines (public/maps.json) are drawn with the same function
// by build/make-maps.js, from Natural Earth data (public domain).

/** Each view: a lon/lat box and the pixel width it is drawn at. */
export const MAP_VIEWS = {
  'middle-east': { label: 'Middle East', west: 24, east: 64, south: 11, north: 41, width: 1000 },
  'eastern-europe': { label: 'Eastern Europe', west: 11, east: 47, south: 43, north: 63, width: 1000 },
  'east-asia': { label: 'East Asia', west: 100, east: 136, south: 8, north: 43, width: 1000 },
  'latin-america': { label: 'Latin America', west: -118, east: -58, south: -2, north: 33, width: 1000 },
  world: { label: 'World', west: -180, east: 180, south: -56, north: 78, width: 1000 },
  // US politics: the lower 48 states (home), and central Washington, D.C.
  usa: { label: 'United States', west: -126, east: -65, south: 23.5, north: 50, width: 1000 },
  dc: { label: 'Washington, D.C.', west: -77.062, east: -76.988, south: 38.878, north: 38.913, width: 1000 },
  // Canadian politics: the southern band where most Canadians live (home),
  // and downtown Ottawa along Wellington Street.
  canada: { label: 'Canada', west: -141, east: -52, south: 41.5, north: 63, width: 1000 },
  ottawa: { label: 'Ottawa', west: -75.716, east: -75.686, south: 45.4165, north: 45.4285, width: 1000 },
};

/** Horizontal squash so shapes look right at the view's middle latitude. */
function scales(v) {
  const k = Math.cos((((v.north + v.south) / 2) * Math.PI) / 180);
  const sx = v.width / (v.east - v.west);
  return { sx, sy: sx / k, height: Math.round(((v.north - v.south) * sx) / k) };
}

export function viewSize(v) {
  return { width: v.width, height: scales(v).height };
}

/** [x, y] in pixels inside the view for a longitude/latitude. */
export function project(v, lon, lat) {
  const { sx, sy } = scales(v);
  return [(lon - v.west) * sx, (v.north - lat) * sy];
}
