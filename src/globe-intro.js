// The globe opening of the live map (mock-up, 12 Dec 2026): when the home page
// opens, a turning globe passes over the US and Canada, swings east to the
// world map's own view, and unrolls into the flat map underneath, the way the
// morning video opens (tools/news-look.html). Drawn on one <canvas> laid over
// the map; tap, click or any key skips it. The page decides when it plays
// (public/live.html `maybeIntro`); this module only draws.
//
// How the globe becomes the map: every outline point has two places, one on
// the globe (orthographic, centred on lon0/lat0, radius r) and one on the flat
// map as it will be on screen (`toScreen`). The last second slides each point
// from the first to the second. Points on the far side of the globe are folded
// out past its rim (and hidden by the rim's clip) so they also have somewhere
// to slide from, and the country shapes stay whole while they fill.

const RAD = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
const rng = (a, b, t) => clamp((t - a) / (b - a));

/** Seconds each part takes. */
export const TIMES = { drift: 1.6, swing: 1.7, unroll: 0.8, fade: 0.45 };
export const TOTAL = TIMES.drift + TIMES.swing + TIMES.unroll + TIMES.fade;

/**
 * A point on a globe of radius r centred on (lon0, lat0): [dx, dy, z] from the
 * globe's centre, z > 0 on the near side. Far-side points are folded out past
 * the rim, r to 2r from the centre, so outlines stay continuous.
 */
export function onGlobe(lon, lat, lon0, lat0, r) {
  const l = (lon - lon0) * RAD, p = lat * RAD, p0 = lat0 * RAD;
  const cp = Math.cos(p), sP = Math.sin(p0), cP = Math.cos(p0);
  const x = cp * Math.sin(l), y = cP * Math.sin(p) - sP * cp * Math.cos(l), z = sP * Math.sin(p) + cP * cp * Math.cos(l);
  if (z >= 0) return [r * x, -r * y, z];
  const s = Math.hypot(x, y) || 1e-9; // sin of the angle from the centre
  const k = (2 - s) / s; // fold: the rim (s = 1) stays put, the far pole goes to 2r
  return [r * x * k, -r * y * k, z];
}

/** Outline rings in lon/lat from the world map's path strings (map pixels). */
export function ringsOf(countries, unproject) {
  return countries.map((c) => ({
    name: c.name,
    rings: c.d.split(/(?=M)/).map((r) => r.replace(/Z/gi, '').split(/[ML]/).filter((s) => s.trim()).map((s) => {
      const [x, y] = s.trim().split(/[ ,]+/).map(Number);
      return unproject(x, y);
    })).filter((r) => r.length > 1),
  }));
}

/**
 * The camera at time t (seconds): where the globe looks, how big it is, and
 * how far it has unrolled (k, 0 globe to 1 flat).
 */
export function cameraAt(t, end, start) {
  const { drift, swing, unroll } = TIMES;
  const a = clamp(t / drift), b = ease(rng(drift, drift + swing, t)), k = ease(rng(drift + swing - 0.15, drift + swing + unroll - 0.15, t));
  // Drift over North America, then swing east the short way round to the map's view.
  const lonA = lerp(start.lon - 14, start.lon + 10, a), latA = lerp(start.lat + 2, start.lat, a);
  let dl = end.lon - lonA; dl = ((dl + 540) % 360) - 180;
  const lon0 = lonA + dl * b, lat0 = lerp(latA, end.lat, b);
  // Zoom in from far away onto North America, then on to the map's scale while
  // it swings (log scale, so it feels steady).
  const rA = start.far * (start.r / start.far) ** ease(a);
  const r = rA * (end.r / rA) ** b;
  return { lon0, lat0, r, k, a, b };
}

/**
 * Play the opening. opts:
 *   host      element the canvas covers (its box on screen)
 *   world     { countries, unproject(x, y) -> [lon, lat] }
 *   toScreen  (lon, lat) -> [x, y] on screen where the flat map will show it
 *   end       { lon, lat, r }: the map's centre and its scale as a globe radius
 *   dots      [{ lon, lat, color, r }]: the map's bubbles, lit as the globe arrives
 *   pass      [{ name, label, fill, stroke, lon, lat }]: countries lit on the way (US, Canada)
 *   colors    { space, sea, land, border, loop, ink, muted }
 * Resolves when it is over or skipped.
 */
export function playGlobeIntro(opts) {
  const { host, world, toScreen, end, dots = [], pass = [], colors: C } = opts;
  const box = host.getBoundingClientRect();
  const W = box.width, H = box.height;
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  const cv = document.createElement('canvas');
  cv.className = 'globe-intro';
  cv.setAttribute('aria-hidden', 'true');
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  Object.assign(cv.style, { position: 'absolute', left: `${box.left + window.scrollX}px`, top: `${box.top + window.scrollY}px`, width: `${W}px`, height: `${H}px`, zIndex: 60, borderRadius: getComputedStyle(host).borderRadius, cursor: 'pointer', touchAction: 'none' });
  const skipBtn = document.createElement('button');
  skipBtn.className = 'globe-skip';
  skipBtn.type = 'button';
  skipBtn.textContent = 'Skip';
  Object.assign(skipBtn.style, { position: 'absolute', zIndex: 61, left: `${box.left + window.scrollX + W - 76}px`, top: `${box.top + window.scrollY + H - 52 - (opts.bottomGap || 0)}px`, padding: '6px 14px', border: `1px solid ${C.border}`, borderRadius: '999px', background: C.space, color: C.muted, fontSize: '13px' });
  document.body.append(cv, skipBtn);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // A slow phone gets a lighter canvas: one pixel per CSS pixel once frames run long.
  let slow = 0, last = 0;
  const lighten = (now) => {
    if (last && now - last > 30 && ++slow >= 3 && dpr > 1) { dpr = 1; cv.width = Math.round(W); cv.height = Math.round(H); ctx.setTransform(1, 0, 0, 1, 0, 0); }
    last = now;
  };

  // Each ring's points as flat arrays with their sines and cosines worked out
  // once, so a frame is only multiplications (it runs on slow phones too).
  const shapes = ringsOf(world.countries, world.unproject).map((c) => ({
    name: c.name, lit: pass.find((p) => p.name === c.name),
    rings: c.rings.map((ring) => {
      const n = ring.length, q = { n, sl: new Float64Array(n), cl: new Float64Array(n), sp: new Float64Array(n), cp: new Float64Array(n), fx: new Float64Array(n), fy: new Float64Array(n) };
      ring.forEach(([lo, la], j) => {
        q.sl[j] = Math.sin(lo * RAD); q.cl[j] = Math.cos(lo * RAD); q.sp[j] = Math.sin(la * RAD); q.cp[j] = Math.cos(la * RAD);
        [q.fx[j], q.fy[j]] = toScreen(lo, la);
      });
      return q;
    }),
  }));
  const plain = shapes.filter((s) => !s.lit), lits = shapes.filter((s) => s.lit);
  const dotFlat = dots.map((d) => toScreen(d.lon, d.lat));
  const cx = W / 2, cy = H / 2;
  const start = { lon: -98, lat: 46, far: Math.min(W, H) * 0.17, r: Math.min(W, H) * 0.5 };

  let t0 = null, done, stopped = false, drawn = false;
  const finished = new Promise((ok) => { done = ok; });
  const stop = (ms = 250) => {
    if (stopped) return; stopped = true;
    opts.onStart?.();
    cv.style.transition = skipBtn.style.transition = `opacity ${ms}ms ease-out`;
    cv.style.opacity = skipBtn.style.opacity = '0';
    setTimeout(() => { cv.remove(); skipBtn.remove(); done(); }, ms + 10);
    window.removeEventListener('keydown', onKey, true);
  };
  const onKey = (e) => { e.preventDefault(); stop(); };
  cv.addEventListener('pointerdown', () => stop());
  skipBtn.addEventListener('click', () => stop());
  window.addEventListener('keydown', onKey, true);

  const mix = (a, b, t) => `color-mix(in srgb, ${b} ${(t * 100).toFixed(1)}%, ${a})`;
  // Never left half-drawn: anything that goes wrong ends the opening and shows the map.
  const frame = (now) => { try { draw(now); } catch { stop(0); } };
  function draw(now) {
    if (stopped) return;
    if (t0 == null) t0 = now;
    lighten(now);
    const t = (now - t0) / 1000;
    const { lon0, lat0, r, k, b } = cameraAt(t, end, start);
    const P = (lo, la, flat) => {
      const g = onGlobe(lo, la, lon0, lat0, r);
      const x = cx + g[0], y = cy + g[1];
      return k ? [lerp(x, flat[0], k), lerp(y, flat[1], k)] : [x, y];
    };
    ctx.globalAlpha = 1;
    ctx.fillStyle = k ? mix(C.space, C.sea, k) : C.space;
    ctx.fillRect(0, 0, W, H);
    // The globe's glow and its sea.
    const fadeIn = ease(clamp(t / 0.4));
    ctx.save();
    ctx.globalAlpha = fadeIn * (1 - k);
    const halo = ctx.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.25);
    halo.addColorStop(0, mix('transparent', C.loop, 0.22)); halo.addColorStop(1, 'transparent');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, r * 1.25, 0, 7); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = fadeIn;
    // Clip to the globe; the clip opens out as it unrolls.
    ctx.beginPath(); ctx.arc(cx, cy, r * (1 + 6 * k * k), 0, 7); ctx.clip();
    ctx.fillStyle = C.sea; ctx.fillRect(Math.max(0, cx - r * (1 + 6 * k * k)), Math.max(0, cy - r * (1 + 6 * k * k)), Math.min(W, 2 * r * (1 + 6 * k * k)), Math.min(H, 2 * r * (1 + 6 * k * k)));
    // A little shading so it reads as a ball.
    if (k < 1) {
      const sh = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
      sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(1, `rgba(10,11,28,${(0.12 * (1 - k)).toFixed(3)})`);
      ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    }
    const litOn = rng(0.55, 1.0, t) * (1 - rng(0.05, 0.4, b));
    ctx.lineJoin = 'round';
    // One path for every country, so the canvas fills and strokes once.
    const sL = Math.sin(lon0 * RAD), cL = Math.cos(lon0 * RAD), sP = Math.sin(lat0 * RAD), cP = Math.cos(lat0 * RAD);
    const trace = (list) => {
      ctx.beginPath();
      let lx = 0, ly = 0;
      for (const s of list) for (const q of s.rings) {
        for (let j = 0; j < q.n; j++) {
          const sl = q.sl[j] * cL - q.cl[j] * sL, cl = q.cl[j] * cL + q.sl[j] * sL; // sin and cos of (lon - lon0)
          let x = q.cp[j] * sl, y = cP * q.sp[j] - sP * q.cp[j] * cl;
          if (sP * q.sp[j] + cP * q.cp[j] * cl < 0) { const h = Math.hypot(x, y) || 1e-9, f = (2 - h) / h; x *= f; y *= f; } // far side: fold out past the rim
          let px = cx + r * x, py = cy - r * y;
          if (k) { px += (q.fx[j] - px) * k; py += (q.fy[j] - py) * k; }
          if (!j) { ctx.moveTo(px, py); lx = px; ly = py; } else if (j === q.n - 1 || Math.abs(px - lx) + Math.abs(py - ly) > 1.2) { ctx.lineTo(px, py); lx = px; ly = py; } // skip points closer than a pixel
        }
        ctx.closePath();
      }
    };
    trace(litOn > 0 ? plain : shapes);
    ctx.fillStyle = C.land; ctx.fill('evenodd');
    ctx.strokeStyle = C.border; ctx.lineWidth = 0.7; ctx.stroke();
    if (litOn > 0) for (const s of lits) {
      trace([s]);
      ctx.fillStyle = mix(C.land, s.lit.fill, litOn); ctx.fill('evenodd');
      ctx.strokeStyle = mix(C.border, s.lit.stroke, litOn); ctx.lineWidth = 0.8 + 0.6 * litOn; ctx.stroke();
    }
    ctx.restore();
    // The globe's rim.
    if (k < 1) {
      ctx.save(); ctx.globalAlpha = fadeIn * (1 - k);
      ctx.strokeStyle = mix(C.border, C.loop, 0.35); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke(); ctx.restore();
    }
    // The map's bubbles light up as the globe arrives, then become the real ones.
    const dotOn = rng(0.55, 0.95, b);
    if (dotOn) dots.forEach((d, i) => {
      const g = onGlobe(d.lon, d.lat, lon0, lat0, r);
      if (g[2] < 0.05 && k < 0.5) return;
      const [x, y] = P(d.lon, d.lat, dotFlat[i]);
      const ph = (t * 0.9 + i * 0.27) % 1, rr = lerp(5, d.r || 14, k);
      ctx.save();
      ctx.globalAlpha = dotOn * (1 - ph) * 0.9; ctx.strokeStyle = d.color; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, rr + 14 * ph, 0, 7); ctx.stroke();
      ctx.globalAlpha = dotOn; ctx.fillStyle = mix('transparent', d.color, 0.3); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, rr, 0, 7); ctx.fill(); ctx.stroke();
      ctx.restore();
    });
    // Labels for the countries we pass, and the name at the top.
    ctx.textAlign = 'center';
    if (litOn > 0.02) for (const p of pass) {
      const g = onGlobe(p.lon, p.lat, lon0, lat0, r);
      if (g[2] < 0.15) continue;
      ctx.save(); ctx.globalAlpha = litOn * clamp(g[2] * 2);
      ctx.font = '700 14px Inter, system-ui, sans-serif';
      ctx.lineWidth = 4; ctx.strokeStyle = C.space; ctx.lineJoin = 'round';
      ctx.strokeText(p.label, cx + g[0], cy + g[1]); ctx.fillStyle = p.stroke; ctx.fillText(p.label, cx + g[0], cy + g[1]);
      ctx.restore();
    }
    const brand = rng(0.1, 0.45, t) * (1 - rng(0.6, 0.95, t));
    if (brand > 0) {
      ctx.save(); ctx.globalAlpha = brand;
      const y = cy - start.far * 1.6 - 34;
      ctx.font = '800 26px "Bricolage Grotesque", Inter, system-ui, sans-serif'; ctx.fillStyle = C.ink;
      ctx.fillText('in the loop', cx, y);
      ctx.font = '500 13px Inter, system-ui, sans-serif'; ctx.fillStyle = C.muted;
      ctx.fillText('The world’s news, live on a map', cx, y + 22);
      ctx.restore();
    }
    if (!drawn) { drawn = true; opts.onStart?.(); } // the page's cover can go once the first frame is up
    if (t >= TOTAL - TIMES.fade) { stop(TIMES.fade * 1000); return; }
    requestAnimationFrame(frame);
  }
  if (!(W > 0 && H > 0)) { stop(0); return { finished, skip: stop }; }
  requestAnimationFrame(frame);
  return { finished, skip: stop };
}
