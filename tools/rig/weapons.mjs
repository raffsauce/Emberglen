// Pixel-art weapons for the hero, drawn in the same 64x128 design space and sampled onto
// half-size pixel canvases (about 16x40 px) with flat tones and a 1px dark outline.
// Each maker trims the result and returns the grip point as a fraction of the height
// from the top, so the hand always lands on the handle.
import { canvas, finish, trim, rect, ell, cap, poly, smooth, tone, flat, lgrad, ball, cyl, setPixelMode, addOutline } from './paint.mjs';

const STEEL = { light: [252, 253, 255], base: [198, 208, 224], dark: [104, 118, 148] };
const GOLD = { light: [255, 238, 152], base: [226, 172, 70], dark: [140, 88, 40] };
const WOOD = { light: [196, 144, 88], base: [140, 92, 54], dark: [78, 48, 32] };
const WRAP = { light: [150, 100, 66], base: [108, 68, 44], dark: [62, 38, 30] };
const CYAN = { light: [228, 250, 255], base: [96, 196, 232], dark: [40, 120, 170] };
const RED = { light: [250, 120, 108], base: [204, 66, 62], dark: [128, 34, 42] };
const WHITE = [255, 255, 255];
const INK = [36, 26, 40];
const INK_OUT = [34, 24, 40];

// Stroke along a polyline with round joins.
function line(cv, pts, r0, r1, paint) {
  for (let i = 0; i < pts.length - 1; i++) {
    const t0 = i / (pts.length - 1), t1 = (i + 1) / (pts.length - 1);
    cap(cv, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], r0 + (r1 - r0) * t0, r0 + (r1 - r0) * t1, paint);
  }
}
const curve = (pts, seg = 8) => smooth(pts, false, seg);
// Trim, add the 1px dark outline, and report the grip as a fraction of the height.
function done(cv, gripY) {
  const img = addOutline(finish(cv), INK_OUT);
  const t = trim(img);
  return { img: t.img, grip: (gripY * 0.5 - t.y0 + 1) / t.img.h };
}

// Straight sword: tapered blade with a fuller and a blue gem, curved gold guard, wrapped grip.
export function makeSword() {
  setPixelMode(true);
  const cv = canvas(32, 78, 0.5), X = 16;
  const pts = [[X, 2.6], [X + 2.0, 7.4], [X + 3.4, 13.0], [X + 4.2, 18.6], [X + 4.2, 51.6], [X - 4.2, 51.6], [X - 4.2, 18.6], [X - 3.4, 13.0], [X - 2.0, 7.4]];
  poly(cv, smooth(pts, true, 4), (x, y) => { const c = tone(STEEL, ((X - x) / 4.2) * 1.05 - (y > 42 ? 0.12 : 0)); return [c[0], c[1], c[2], 1]; });
  cap(cv, X, 13, X, 44, 0.85, 0.75, flat(STEEL.dark, 0.5));
  cap(cv, X - 2.6, 19, X - 2.6, 49.5, 0.7, 0.55, flat(WHITE, 0.7));
  rect(cv, X - 1, 44, 2, 4, flat(CYAN.light));
  rect(cv, X - 1, 46, 2, 2, flat(CYAN.base));
  line(cv, curve([[X - 11.4, 52.6], [X - 6.0, 54.8], [X, 55.6], [X + 6.0, 54.8], [X + 11.4, 52.6]]), 2.0, 2.6, cyl(GOLD, 0.62));
  ell(cv, X, 55.2, 2.1, 2.1, ball(GOLD, 0.6));
  rect(cv, X - 1, 54, 2, 2, flat(CYAN.base));
  cap(cv, X, 57.6, X, 68.6, 2.3, 2.1, (x, y) => { const c = tone(WRAP, ((X - x) / 2.2) * 0.8 + Math.sin((y - 57) * 2.4) * 0.35); return [c[0], c[1], c[2], 1]; });
  ell(cv, X, 71.2, 2.8, 2.3, ball(GOLD, 0.62));
  rect(cv, X - 2, 70, 1, 1, flat([255, 250, 220]));
  return done(cv, 62.6);
}

// Orb staff: glowing blue orb in a gold cradle, wooden shaft with gold bands, red ribbon.
export function makeStaff() {
  setPixelMode(true);
  const cv = canvas(38, 90, 0.5), X = 19;
  cap(cv, X, 20.0, X, 84.0, 2.4, 2.0, cyl(WOOD, 0.64));
  cap(cv, X, 41.0, X, 43.6, 3.1, 3.1, cyl(GOLD, 0.6));
  cap(cv, X, 80.6, X, 83.4, 3.0, 3.1, cyl(GOLD, 0.6));
  ell(cv, X, 85.4, 2.7, 1.9, ball(GOLD, 0.6));
  line(cv, curve([[X + 2.6, 20.2], [X + 7.6, 26.0], [X + 6.2, 32.6]]), 1.5, 0.9, cyl(RED, 0.6));
  line(cv, curve([[X - 9.8, 11.0], [X - 8.0, 17.4], [X, 21.0], [X + 8.0, 17.4], [X + 9.8, 11.0]]), 1.8, 2.2, cyl(GOLD, 0.62));
  line(cv, [[X - 9.4, 12.2], [X - 8.4, 6.8]], 1.2, 0.7, cyl(GOLD, 0.6));
  line(cv, [[X + 9.4, 12.2], [X + 8.4, 6.8]], 1.2, 0.7, cyl(GOLD, 0.6));
  ell(cv, X, 12.0, 7.3, 7.3, flat(INK));
  ell(cv, X, 12.0, 6.4, 6.4, (x, y) => { const c = tone(CYAN, (((X - x) * 0.45 + (12.0 - y)) / 6.4) * 0.95); return [c[0], c[1], c[2], 1]; });
  ell(cv, X - 2.4, 9.0, 2.3, 1.7, flat(WHITE, 0.85), { rot: -0.5 });
  ell(cv, X + 2.2, 15.4, 1.2, 0.9, flat(WHITE, 0.45));
  return done(cv, 63.6);
}

// Shepherd's crook: wooden curl that turns in at the tip, blue crystal charm, gold bands.
export function makeCrook() {
  setPixelMode(true);
  const cv = canvas(38, 92, 0.5), X = 19;
  cap(cv, X, 21.0, X, 85.0, 2.4, 2.0, cyl(WOOD, 0.64));
  cap(cv, X, 43.0, X, 45.6, 3.1, 3.1, cyl(GOLD, 0.6));
  cap(cv, X, 81.6, X, 84.4, 3.0, 3.1, cyl(GOLD, 0.6));
  ell(cv, X, 86.6, 2.7, 1.9, ball(GOLD, 0.6));
  const pts = [];
  const cy = 13.6, R0 = 8.4;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, th = 1.62 + t * 5.15;
    const curl = Math.max(0, (t - 0.72) / 0.28);
    const R = R0 * (1 - 0.52 * Math.pow(curl, 1.2));
    pts.push([X + Math.cos(th) * R, cy + Math.sin(th) * R]);
  }
  line(cv, pts, 2.6, 1.4, cyl(WOOD, 0.64));
  cap(cv, X, 21.4, X, 23.8, 3.2, 3.2, cyl(GOLD, 0.6));
  ell(cv, X + 5.5, 28.6, 2.0, 3.0, lgrad(CYAN.light, CYAN.base, X + 3.5, 25.6, X + 7.5, 31.6));
  rect(cv, X + 5, 26, 1, 2, flat(WHITE));
  return done(cv, 64.6);
}

// Short dagger: slim gem-free blade, small gold guard, wrapped grip.
export function makeDagger() {
  setPixelMode(true);
  const cv = canvas(26, 50, 0.5), X = 13;
  const pts = [[X, 2.4], [X + 1.6, 6.6], [X + 2.9, 11.0], [X + 3.3, 15.0], [X + 3.3, 32.0], [X - 3.3, 32.0], [X - 3.3, 15.0], [X - 2.9, 11.0], [X - 1.6, 6.6]];
  poly(cv, smooth(pts, true, 4), (x, y) => { const c = tone(STEEL, ((X - x) / 3.3) * 1.05); return [c[0], c[1], c[2], 1]; });
  cap(cv, X, 11, X, 29, 0.7, 0.6, flat(STEEL.dark, 0.5));
  cap(cv, X - 2.0, 14, X - 2.0, 29.5, 0.6, 0.5, flat(WHITE, 0.7));
  line(cv, curve([[X - 7.2, 32.4], [X, 34.0], [X + 7.2, 32.4]]), 1.7, 2.1, cyl(GOLD, 0.62));
  cap(cv, X, 35.4, X, 42.6, 2.1, 1.9, (x, y) => { const c = tone(WRAP, ((X - x) / 2.0) * 0.8 + Math.sin((y - 35) * 2.6) * 0.35); return [c[0], c[1], c[2], 1]; });
  ell(cv, X, 44.6, 2.4, 1.9, ball(GOLD, 0.62));
  return done(cv, 38.4);
}

export function buildWeapons() {
  return { sword: makeSword(), staff: makeStaff(), crook: makeCrook(), daggers: makeDagger() };
}
