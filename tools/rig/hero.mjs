// Pixel-art hero rig. Frames are 32x64 pixels on the same pixel grid as the world art
// (one art pixel = PX world units), so heroes sit in the world like Stardew characters.
// The painted shapes from the 64x128 design are sampled at half resolution with flat
// 3-step tones (light / base / dark), the face and hair styles are placed pixel by
// pixel, and every frame gets a 1px dark outline.
import {
  FW, FH, newSheet, canvas, finish, rect, ell, cap, poly, smooth, mulc, mixc, tone, flat, lgrad, ball, cyl, addOutline,
} from './paint.mjs';
import {
  SKIN, EYE_COL, EYE_DARK, WHITE, MOUTH, BLUSH, FRAMES, NFRAMES, OUTFITS, POSES, VIEW_NAMES,
  HIPF, HIPS, SHOULDER_F, SHOULDER_S, HEAD, HEAD_S,
} from './outfits.mjs';

export const PW = 32, PH = 64; // pixel frame size
const OH = 41.2; // shoulder line y in the front/back views (design space, 2 units per pixel)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Torso half-width tables by row (offset from the shoulder line).
const TORSO_F = [[-1.6, 5.4], [-0.4, 10.0], [2.0, 11.8], [5.4, 11.2], [10.8, 9.6], [16.2, 8.2], [21.6, 7.6], [27.0, 8.4], [32.0, 9.4], [35.5, 8.8], [37.6, 5.2]];
const TORSO_FG = [[-1.6, 4.8], [-0.4, 9.0], [2.0, 10.4], [5.4, 10.0], [10.8, 8.8], [16.2, 7.4], [21.6, 6.8], [27.0, 7.9], [32.0, 9.4], [35.5, 9.2], [37.6, 5.2]];
const TORSO_S = [[-1.6, 4.0], [-0.2, 6.6], [2.4, 7.6], [6.3, 7.6], [10.8, 7.2], [16.2, 6.8], [21.6, 6.2], [27.0, 6.4], [32.0, 6.6], [35.5, 6.0], [37.6, 3.6]];

function hwAt(tbl, y) {
  if (y <= tbl[0][0]) return tbl[0][1];
  for (let i = 1; i < tbl.length; i++) {
    if (y <= tbl[i][0]) { const a = tbl[i - 1], b = tbl[i]; return a[1] + (b[1] - a[1]) * ((y - a[0]) / (b[0] - a[0] || 1)); }
  }
  return tbl[tbl.length - 1][1];
}

// Soft body shading: lit on the top-left, shaded to the bottom-right (snapped to 3 tones in pixel mode).
const bodyPaint = (t, cx, half, yTop, h, k = 1) => (x, y) => {
  const s = ((cx - x) / half * 0.42 + (yTop + h * 0.45 - y) / h * 0.55) * k;
  const c = tone(t, s); return [c[0], c[1], c[2], 1];
};
const horizPaint = (t, cx, half, k = 0.55) => (x) => { const c = tone(t, ((cx - x) / half) * k); return [c[0], c[1], c[2], 1]; };
const shadeTone = (t, k) => ({ light: mulc(t.light, k), base: mulc(t.base, k), dark: mulc(t.dark, k) });

function tablePoly(cx, y0, tbl, yA, yB, step = 1.4, grow = 0) {
  const L = [], R = [];
  for (let y = yA; y <= yB + 1e-6; y += step) {
    const yy = Math.min(y, yB), hw = hwAt(tbl, yy) + grow;
    L.push([cx - hw, y0 + yy]); R.push([cx + hw, y0 + yy]);
  }
  return L.concat(R.reverse());
}

// Stroke along a smooth path with round caps.
function stroke(cv, pts, r0, r1, paint) {
  const sp = smooth(pts, false, 5);
  for (let i = 1; i < sp.length; i++) {
    const t0 = (i - 1) / (sp.length - 1), t1 = i / (sp.length - 1);
    cap(cv, sp[i - 1][0], sp[i - 1][1], sp[i][0], sp[i][1], r0 + (r1 - r0) * t0, r0 + (r1 - r0) * t1, paint);
  }
}

// ------------------------------------------------------------------ legs
function drawLeg(cv, hip, leg, o, mulK = 1, side = false) {
  const pants = shadeTone(o.pants, mulK), boots = shadeTone(o.boots, mulK);
  const [kx, ky] = leg.knee, [ax, ay] = leg.ankle, [tx, ty] = leg.toe;
  cap(cv, hip[0], hip[1], kx, ky, 5.6, 4.5, cyl(pants, 0.64));
  cap(cv, kx, ky, ax, ay, 4.5, 3.1, cyl(pants, 0.64));
  // light strip down the front of the thigh and a shadow strip on the inner side
  cap(cv, hip[0] - 2.4, hip[1] + 1.5, kx - 1.9, ky - 0.5, 1.0, 0.9, flat(pants.light));
  cap(cv, hip[0] + 2.7, hip[1] + 2.5, kx + 2.3, ky + 0.4, 0.95, 0.85, flat(mulc(pants.dark, 0.85)));
  // boot shaft from mid-calf down, with a folded cuff at the top
  const bx = kx + (ax - kx) * 0.42, by = ky + (ay - ky) * 0.42;
  cap(cv, bx, by, ax, ay - 0.4, 4.0, 3.4, cyl(boots, 0.64));
  const ll = Math.hypot(ax - kx, ay - ky) || 1, lx = (ax - kx) / ll, ly = (ay - ky) / ll, nx = -ly, ny = lx;
  // light strip on the front of the boot shaft, dark strip on the back
  cap(cv, bx - nx * 2.2 + lx * 3.0, by - ny * 2.2 + ly * 3.0, ax - nx * 1.8 - lx * 0.6, ay - ny * 1.8 - ly * 0.6, 0.9, 0.8, flat(tone(boots, 0.35)));
  cap(cv, bx + nx * 2.4 + lx * 3.0, by + ny * 2.4 + ly * 3.0, ax + nx * 1.9 - lx * 0.6, ay + ny * 1.9 - ly * 0.6, 0.9, 0.8, flat(mulc(boots.dark, 0.85)));
  // folded cuff: a short light band across the leg top with a dark seam under it
  cap(cv, bx - nx * 3.0, by - ny * 3.0, bx + nx * 3.0, by + ny * 3.0, 2.1, 2.1, cyl(shadeTone(boots, 1.06), 0.55));
  cap(cv, bx - nx * 2.8 + lx * 2.0, by - ny * 2.8 + ly * 2.0, bx + nx * 2.8 + lx * 2.0, by + ny * 2.8 + ly * 2.0, 0.8, 0.8, flat(mulc(boots.dark, 0.9)));
  // foot
  cap(cv, ax, ay - 0.2, tx, ty, 3.3, 2.7, cyl(boots, 0.64));
  ell(cv, ax - (side ? 1.4 : 0.0), ay + 1.4, side ? 3.4 : 3.0, 2.8, flat(tone(boots, -0.25)));
}

// ------------------------------------------------------------------ arms
function drawArm(cv, sh, hand, o, mulK = 1, opts = {}) {
  const sr = opts.slim ? 0.9 : 1;
  const sl = shadeTone(o.sleeves, mulK * 0.9);
  const dx = hand[0] - sh[0], dy = hand[1] - sh[1], len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const bend = opts.bend !== undefined ? opts.bend : (sh[0] < 32 ? -1.0 : 1.0);
  const el = [sh[0] + dx * 0.5 + bend, sh[1] + dy * 0.5 + 0.5];
  const wide = o.kind === 'robe' ? 1.3 : 0;
  cap(cv, sh[0], sh[1], el[0], el[1], 3.9 * sr, (3.4 + wide * 0.3) * sr, cyl(sl, 0.64));
  const wr = [hand[0] - ux * 2.4, hand[1] - uy * 2.4];
  cap(cv, el[0], el[1], wr[0], wr[1], (3.4 + wide * 0.3) * sr, (2.8 + wide) * sr, cyl(sl, 0.64));
  if (o.cuffs && !o.plate) {
    const ck = shadeTone(o.cuffs, mulK);
    cap(cv, wr[0] - ux * 2.2, wr[1] - uy * 2.2, wr[0], wr[1], (3.0 + wide * 0.7) * sr, (3.1 + wide * 0.7) * sr, cyl(ck, 0.6));
  } else if (o.plate) {
    cap(cv, el[0] + ux * 1.0, el[1] + uy * 1.0, wr[0], wr[1], 3.7, 3.3, cyl(shadeTone(o.trim, mulK), 0.6));
  }
  const hk = shadeTone(o.plate ? o.cloth : SKIN, mulK);
  ell(cv, hand[0] + ux * 0.6, hand[1] + uy * 0.6, 2.9, 3.1, ball(hk, 0.6));
  if (o.plate) {
    const out = sh[0] < 32 ? -1 : 1;
    ell(cv, sh[0] + out * 0.6, sh[1] - 0.6, 5.3, 4.7, ball(shadeTone(o.cloth, mulK), 0.68));
    stroke(cv, [[sh[0] + out * 0.6 - 4.2, sh[1] + 2.6], [sh[0] + out * 0.6, sh[1] + 4.0], [sh[0] + out * 0.6 + 4.2, sh[1] + 2.6]], 0.85, 0.85, cyl(shadeTone(o.trim, mulK), 0.5));
  }
}

// ------------------------------------------------------------------ torso
function drawSkirt(cv, cx, y0, o, P, side) {
  const hemY = o.hem, topY = y0 + 20.2;
  const sway = P.hem || 0;
  const flare = side ? o.flare * 0.72 : o.flare;
  const edge = (t) => {
    const hw = (side ? 6.2 : 7.8) + (flare - (side ? 6.2 : 7.8)) * Math.pow(t, 0.85);
    const sw = sway * clamp((t - 0.7) / 0.3, 0, 1) * (side ? 1.25 : 1);
    const mid = cx + sw + (side ? 0.5 * t : 0);
    return [mid - hw + (side ? -0.8 * t : 0), mid + hw, topY + (hemY - topY) * t];
  };
  const L = [], R = [];
  for (let i = 0; i <= 9; i++) { const [l, r, y] = edge(i / 9); L.push([l, y]); R.push([r, y]); }
  poly(cv, smooth(L.concat(R.reverse()), true, 4), (x, y) => {
    const c = tone(o.cloth, (cx - x) / (flare + 3) * 0.4 + (topY + (hemY - topY) * 0.4 - y) / (hemY - topY) * 0.5);
    return [c[0], c[1], c[2], 1];
  });
  if (o.trim) {
    const [al, ar, ay] = edge(0.95), [bl, br, by] = edge(1);
    const band = [[al + 0.35, ay], [ar - 0.35, ay], [br - 1.0, by - 1.0], [bl + 1.0, by - 1.0]];
    poly(cv, band, horizPaint(o.trim, cx, flare, 0.45));
  }
  for (const f of side ? [-2.2, 2.6] : [-4.4, -1.2, 3.8]) {
    const p = [];
    for (let i = 0; i <= 5; i++) {
      const t = 0.12 + 0.72 * (i / 5), [l, r, y] = edge(t), mid = (l + r) / 2;
      p.push([mid + f * (0.35 + 0.75 * t), y]);
    }
    stroke(cv, p, 1.0, 0.7, flat(o.cloth.dark));
  }
}

function drawTorso(cv, view, o, P, girl) {
  const side = view === 'side', up = view === 'up';
  const cx = (side ? 32.6 : 32) + P.lean, y0 = OH + P.bob;
  const tbl = side ? TORSO_S : (girl ? TORSO_FG : TORSO_F), half = side ? 7.4 : (girl ? 9.8 : 10.6);
  const cloth = o.cloth, c2 = o.cloth2;
  const off = (absY) => absY - OH;

  // 1. skirt or tunic hem under the torso silhouette
  if (o.kind === 'robe') drawSkirt(cv, cx, y0, o, P, side);
  else if (o.hem) {
    const hemY = o.hem + P.bob * 0.2, top = y0 + 31.0, sway = (P.hem || 0) * 0.8;
    const hwT = side ? 6.6 : 9.6, hwB = (side ? 7.6 : 11.2) + (girl ? -0.4 : 0);
    const L = [], R = [];
    for (let i = 0; i <= 4; i++) { const t = i / 4, hw = hwT + (hwB - hwT) * t, y = top + (hemY - top) * t, sw = sway * t; L.push([cx - hw + sw, y]); R.push([cx + hw + sw, y]); }
    poly(cv, smooth(L.concat(R.reverse()), true, 4), bodyPaint(cloth, cx, half, top, hemY - top, 0.95));
  }

  // 2. torso silhouette, with a light strip on the lit side and a shadow strip on the shaded side
  poly(cv, smooth(tablePoly(cx, y0, tbl, -1.6, 37.6, 1.3), true, 3), bodyPaint(cloth, cx, half, y0, 39.2));
  if (!up) {
    stroke(cv, [[cx - half * 0.6, y0 + 4.2], [cx - half * 0.68, y0 + 12.0], [cx - half * 0.58, y0 + 19.8]], 1.5, 1.2, flat(cloth.light));
    stroke(cv, [[cx + half * 0.64, y0 + 4.4], [cx + half * 0.72, y0 + 12.2], [cx + half * 0.62, y0 + 20.2]], 1.5, 1.2, flat(cloth.dark));
  }

  // 3. vest: open front shows the shirt underneath (front view only; back is solid)
  if (o.kind === 'vest' && c2) {
    const vTo = off(o.vestTo);
    if (!up && !side) {
      const vp = [];
      for (let i = 0; i <= 4; i++) { const t = i / 4, hw = 2.9 + t * 1.3; vp.push([cx - hw, y0 - 0.8 + (vTo + 0.8) * t]); }
      for (let i = 4; i >= 0; i--) { const t = i / 4, hw = 2.9 + t * 1.3; vp.push([cx + hw, y0 - 0.8 + (vTo + 0.8) * t]); }
      poly(cv, smooth(vp, true, 3), bodyPaint(c2, cx, 3.6, y0, vTo, 0.85));
    } else if (side) {
      stroke(cv, [[cx + 3.4, y0 + 0.2], [cx + 4.2, y0 + vTo * 0.5], [cx + 3.6, y0 + vTo]], 2.0, 1.6, bodyPaint(c2, cx + 4, 3, y0, vTo, 0.8));
    }
    if (!side) stroke(cv, [[cx - 6.4, y0 + vTo + 0.2], [cx, y0 + vTo + 1.0], [cx + 6.4, y0 + vTo + 0.2]], 1.6, 1.6, horizPaint(shadeTone(c2, 0.9), cx, half, 0.5));
  }

  // 4. collar / neck
  if (o.collar === 'v' && !up && !side) {
    if (o.trim && (o.kind === 'tunic' || o.kind === 'robe')) stroke(cv, [[cx - 4.0, y0 - 1.2], [cx, y0 + 3.6], [cx + 4.0, y0 - 1.2]], 1.2, 1.2, horizPaint(o.trim, cx, 5, 0.45));
    poly(cv, [[cx - 2.5, y0 - 1.0], [cx + 2.5, y0 - 1.0], [cx + 0.3, y0 + 2.4], [cx - 0.3, y0 + 2.4]], lgrad(shadeTone(SKIN, 0.84).dark, shadeTone(SKIN, 0.9).base, 0, y0, 0, y0 + 3.0));
  }
  if (o.collar === 'plate') {
    poly(cv, tablePoly(cx, y0, tbl, -1.6, 2.4, 1.2, 0.15), horizPaint(o.trim, cx, half, 0.5));
    if (!side) poly(cv, [[cx - 2.6, y0 - 0.8], [cx + 2.6, y0 - 0.8], [cx + 0.35, y0 + 2.6], [cx - 0.35, y0 + 2.6]], flat(SKIN.dark));
  }
  if (o.collar === 'fur' && o.fur) {
    const f = o.fur;
    ell(cv, cx - 6.6, y0 + 1.6, 4.8, 3.4, ball(f, 0.6));
    ell(cv, cx + 6.6, y0 + 1.6, 4.8, 3.4, ball(f, 0.6));
    ell(cv, cx, y0 + 3.2, 4.2, 2.8, ball(f, 0.6));
  }

  // 5. plate details: ridge, seams, waist trim
  if (o.plate) {
    cap(cv, cx - 1.6, y0 + 3.8, cx - 1.6, y0 + 21.2, 1.0, 0.8, flat(cloth.light, 0.8));
    if (!side) stroke(cv, [[cx - 8.2, y0 + 11.0], [cx, y0 + 12.6], [cx + 8.2, y0 + 11.0]], 0.9, 0.9, flat(cloth.dark));
    poly(cv, tablePoly(cx, y0, tbl, 20.9, 23.8, 1.0, 0.2), horizPaint(o.trim, cx, half, 0.5));
  }

  // 6. sash / belt
  if (o.sash) {
    poly(cv, tablePoly(cx, y0, tbl, 20.7, 24.6, 1.0, 0.25), horizPaint(o.sash, cx, half, 0.55));
    const kx = cx + (side ? 3.4 : 5.6), ky = y0 + (side ? 23.6 : 23.8);
    ell(cv, kx, ky, 1.7, 1.5, flat(o.sash.dark));
    stroke(cv, [[kx, ky + 1.0], [kx + 1.3, y0 + 30.2], [kx + 0.6, y0 + 34.6]], 1.25, 0.9, horizPaint(o.sash, cx, half, 0.5));
  }
  if (o.belt) {
    poly(cv, tablePoly(cx, y0, tbl, 22.3, 25.4, 1.0, 0.3), horizPaint(shadeTone(o.belt, 0.92), cx, half, 0.55));
    if (!up && !side) {
      ell(cv, cx, y0 + 23.9, 2.0, 2.1, ball(o.trim || o.belt, 0.6));
    } else if (up && !side) {
      ell(cv, cx - 5.4, y0 + 26.1, 2.1, 2.6, ball(shadeTone(o.belt, 0.95), 0.55));
    }
  }

  // 7. outfit extras
  if (o.quilt) {
    for (const qx of [-5.4, -1.8, 1.8, 5.4]) stroke(cv, [[cx + qx * 0.86, y0 + 3.6], [cx + qx, y0 + 20.9]], 0.9, 0.9, flat(cloth.dark));
  }
  if (o.laces) {
    stroke(cv, [[cx, y0 + 1.4], [cx, y0 + 20.7]], 0.9, 0.9, flat(cloth.dark));
    for (let i = 0; i < 4; i++) {
      const ly = y0 + 4.5 + i * 4.2;
      stroke(cv, [[cx - 2.2, ly], [cx + 2.2, ly + 2.4]], 0.85, 0.85, flat(o.trim.light, 0.9));
      stroke(cv, [[cx + 2.2, ly], [cx - 2.2, ly + 2.4]], 0.85, 0.85, flat(o.trim.base, 0.9));
    }
  }
  if (o.buttons && !up) {
    for (const by of [5.6, 10.8, 16.0]) ell(cv, cx, y0 + by, 1.3, 1.3, ball(o.trim, 0.6));
  }
  if (o.scarf) {
    const sc = o.scarf, sx = side ? 3.6 : 0;
    stroke(cv, [[cx - 6.4 + sx, y0 - 0.4], [cx - 1.0 + sx, y0 + 1.2], [cx + 6.0 + sx, y0 - 0.2]], 3.1, 3.1, cyl(sc, 0.62));
    stroke(cv, [[cx - 5.4 + sx, y0 + 2.2], [cx + 0.6 + sx, y0 + 3.0], [cx + 5.2 + sx, y0 + 2.0]], 2.3, 2.3, cyl(shadeTone(sc, 0.9), 0.6));
    if (!up) stroke(cv, [[cx + 5.4 + sx, y0 + 2.4], [cx + 7.2 + sx, y0 + 7.7], [cx + 6.6 + sx, y0 + 12.8]], 2.2, 1.4, horizPaint(sc, cx, half, 0.5));
  }
  if (o.plate && o.tassets) {
    for (const s of [-1, 1]) {
      const pts = [[cx + s * 9.6, y0 + 24.8], [cx + s * 2.2, y0 + 24.8], [cx + s * 2.6, y0 + 36.2], [cx + s * 8.0, y0 + 36.6], [cx + s * 9.9, y0 + 31.5]];
      poly(cv, smooth(pts, true, 3), bodyPaint(s > 0 ? shadeTone(cloth, 0.9) : cloth, cx, half, y0 + 24, 12.6));
      stroke(cv, [[cx + s * 3.0, y0 + 35.2], [cx + s * 8.0, y0 + 35.8]], 1.0, 1.0, cyl(o.trim, 0.5));
    }
  }
  if (o.tabard) {
    const to = y0 + 40.8, tp2 = [[cx - 3.4, y0 + 24.0], [cx + 3.4, y0 + 24.0], [cx + 3.8, to - 1.5], [cx, to + 1.0], [cx - 3.8, to - 1.5]];
    poly(cv, smooth(tp2, true, 3), bodyPaint(o.tabard, cx, 4, y0 + 23.5, 18));
    stroke(cv, [[cx - 3.0, to - 2.4], [cx, to - 0.6], [cx + 3.0, to - 2.4]], 0.9, 0.9, cyl(o.trim, 0.5));
    if (!up && !side) ell(cv, cx, y0 + 32.2, 1.4, 2.2, flat(o.trim.light, 0.9));
  }

  // 8. stole (priest): two hanging strips over the robe
  if (o.stole && c2) {
    const hemY = o.hem - 9.0 - P.bob * 0.2;
    const xs = side ? [cx + 4.0] : up ? [cx - 5.6, cx + 5.6] : [cx - 6.0, cx + 6.0];
    for (const sx of xs) {
      const pts = [[sx - 1.5, y0 + 0.4], [sx + 1.5, y0 + 0.4], [sx + 1.55, hemY - 2.6], [sx, hemY + 1.2], [sx - 1.55, hemY - 2.6]];
      poly(cv, smooth(pts, true, 3), horizPaint(c2, sx, 3, 0.5));
      stroke(cv, [[sx - 1.4, hemY - 3.0], [sx, hemY - 0.8], [sx + 1.4, hemY - 3.0]], 1.0, 1.0, cyl(o.trim, 0.5));
    }
  }
}

// ------------------------------------------------------------------ pixel helpers
// Paint one pixel of the 32x64 frame; x and y are pixel coordinates (0..31, 0..63).
const PX1 = (cv, x, y, c) => rect(cv, x * 2 + 1, y * 2 + 1, 1, 1, flat(c));
const pxOf = (hx, hy) => [Math.round((hx - 1) / 2), Math.round((hy - 1) / 2)];

// ------------------------------------------------------------------ pixel face
function drawHead(cv, view, girl, hx, hy, cls) {
  const [px, py] = pxOf(hx, hy);
  const eyeC = EYE_COL[cls] || EYE_COL.warrior, ECL = mixc(eyeC, WHITE, 0.36), ED = EYE_DARK;
  const L = SKIN.light, B = SKIN.base, D = SKIN.dark, BR = [132, 92, 76];
  const put = (x, y, c) => PX1(cv, x, y, c);
  const row = (y, x0, x1, c) => { for (let x = x0; x <= x1; x++) put(x, y, c); };
  if (view === 'side') {
    // neck
    row(py + 5, px - 2, px + 1, D);
    for (let y = py + 6; y <= py + 9; y++) { row(y, px - 2, px + 1, B); put(px - 2, y, L); put(px + 1, y, D); }
    // profile: forehead, nose, lips, chin
    row(py - 4, px - 4, px + 1, B); put(px - 4, py - 4, L); put(px - 3, py - 4, L);
    row(py - 3, px - 3, px + 3, B); put(px - 3, py - 3, L);
    for (let y = py - 2; y <= py + 1; y++) {
      row(y, px - 3, y >= py ? px + 4 : px + 3, B);
      put(px + 3, y, D);
      if (y >= py) put(px + 4, y, y === py ? B : D);
    }
    row(py + 2, px - 3, px + 3, B); put(px - 3, py + 2, D); put(px + 3, py + 2, D);
    row(py + 3, px - 2, px + 2, B); put(px - 2, py + 3, D); put(px + 2, py + 3, D);
    row(py + 4, px - 1, px + 1, B); put(px + 1, py + 4, D);
    // ear, brow (one skin row above the eye), eye, mouth
    put(px - 1, py, D); put(px - 1, py + 1, D);
    put(px + 1, py - 3, BR); put(px + 2, py - 3, BR);
    put(px + 2, py - 1, WHITE); put(px + 3, py - 1, ED);
    put(px + 2, py, ECL); put(px + 3, py, ED);
    put(px + 3, py + 3, MOUTH);
    put(px + 1, py + 1, mixc(B, BLUSH, 0.35));
    return;
  }
  // neck
  row(py + 5, px - 2, px + 2, D);
  for (let y = py + 6; y <= py + 9; y++) { row(y, px - 2, px + 2, B); put(px - 2, y, L); put(px + 2, y, D); }
  // ears
  for (const y of [py - 1, py]) { put(px - 5, y, y === py - 1 ? B : D); put(px + 5, y, D); }
  // head shape
  row(py - 4, px - 3, px + 3, B); put(px - 3, py - 4, L); put(px - 2, py - 4, L);
  row(py - 3, px - 4, px + 4, B); put(px - 4, py - 3, L); put(px - 3, py - 3, L);
  for (let y = py - 2; y <= py + 1; y++) {
    row(y, px - 4, px + 4, B);
    put(px - 4, y, L); put(px + 4, y, D);
    if (y <= py - 1) put(px + 3, y, D);
  }
  row(py + 2, px - 3, px + 3, B); put(px + 2, py + 2, D); put(px + 3, py + 2, D);
  row(py + 3, px - 2, px + 2, B); put(px - 2, py + 3, L); put(px + 1, py + 3, D); put(px + 2, py + 3, D);
  row(py + 4, px - 1, px + 1, B); put(px + 1, py + 4, D);
  if (view === 'up') return; // the back of the head is covered by the hair sheet
  // cheeks, brows, nose, mouth
  put(px - 4, py + 1, mixc(L, BLUSH, 0.5)); put(px + 4, py + 1, mixc(D, BLUSH, 0.35));
  for (const x of [px - 3, px - 2, px + 1, px + 2]) put(x, py - 2, BR);
  put(px, py + 1, D);
  put(px - 1, py + 3, MOUTH); put(px, py + 3, MOUTH);
  // eyes: 2x3 blocks with a glint at the top-left
  for (const ex of [px - 3, px + 1]) {
    put(ex, py - 1, WHITE); put(ex + 1, py - 1, ECL);
    put(ex, py, ECL); put(ex + 1, py, ED);
    put(ex, py + 1, ED); put(ex + 1, py + 1, ED);
  }
}

// ------------------------------------------------------------------ pixel hair
// Hair is drawn in grey values and tinted with the hair colour in game.
const HAIR_STYLES = ['short', 'bob', 'long', 'pony', 'twin', 'spiky'];
const HHI = [255, 255, 255], HLT = [232, 232, 232], HBS = [200, 200, 200], HDK = [142, 142, 142], HDP = [104, 104, 104];

function drawHair(cv, style, view, hx, hy) {
  const [px, py] = pxOf(hx, hy);
  const put = (x, y, c) => PX1(cv, x, y, c);
  const row = (y, x0, x1, c) => { for (let x = x0; x <= x1; x++) put(x, y, c); };
  const col = (x, y0, y1, c) => { for (let y = y0; y <= y1; y++) put(x, y, c); };
  const dome = (top = py - 7) => {
    row(top, px - 2, px + 2, HLT); put(px - 2, top, HHI); put(px - 1, top, HHI); put(px + 2, top, HBS);
    row(top + 1, px - 4, px + 3, HBS); row(top + 1, px - 4, px - 2, HLT); put(px - 4, top + 1, HHI); row(top + 1, px + 2, px + 3, HDK);
    row(top + 2, px - 5, px + 4, HBS); row(top + 2, px - 5, px - 3, HLT); row(top + 2, px + 2, px + 4, HDK);
  };
  const spikes = () => {
    put(px + 1, py - 8, HLT); row(py - 7, px, px + 2, HLT); put(px + 2, py - 7, HBS);
    put(px - 4, py - 7, HLT); put(px - 3, py - 6, HBS); row(py - 6, px - 2, px, HBS); put(px + 1, py - 6, HBS); put(px + 2, py - 6, HDK);
    row(py - 5, px - 5, px + 5, HBS); row(py - 5, px - 5, px - 3, HLT); put(px - 6, py - 5, HLT); row(py - 5, px + 4, px + 5, HDK);
  };
  const fringe = (tips) => {
    row(py - 4, px - 5, px + 4, HBS); row(py - 4, px - 5, px - 4, HLT); row(py - 4, px + 2, px + 4, HDK);
    row(py - 3, px - 5, px + 5, HBS); row(py - 3, px - 5, px - 4, HLT); row(py - 3, px + 2, px + 5, HDK);
    for (const tx of tips) put(px + tx, py - 2, tx > 0 ? HDK : HBS);
  };
  const lockL = (yEnd) => { col(px - 5, py - 2, yEnd, HBS); col(px - 5, py - 2, py, HLT); put(px - 5, yEnd, HDK); };
  const lockR = (yEnd) => { col(px + 5, py - 2, yEnd, HDK); put(px + 5, yEnd, HDP); };

  if (view === 'down') {
    if (style === 'long') {
      dome(); fringe([0]);
      col(px - 6, py - 2, py + 12, HLT); col(px - 5, py - 2, py + 13, HBS); put(px - 5, py + 14, HDK); put(px - 6, py + 12, HBS); put(px - 6, py + 13, HDK);
      col(px + 5, py - 2, py + 13, HDK); col(px + 6, py - 2, py + 12, HDK); put(px + 6, py + 12, HDP); put(px + 5, py + 14, HDP); put(px + 6, py + 13, HDP);
      return;
    }
    if (style === 'bob') {
      dome(); fringe([-1, 1]);
      col(px - 6, py - 3, py + 4, HLT); col(px - 5, py - 2, py + 5, HBS); row(py + 6, px - 5, px - 4, HBS); put(px - 4, py + 6, HDK);
      col(px + 6, py - 3, py + 4, HDK); col(px + 5, py - 2, py + 5, HDK); row(py + 6, px + 4, px + 5, HDK); put(px + 4, py + 6, HDP);
      return;
    }
    if (style === 'spiky') {
      spikes(); fringe([-3, -1, 2, 3]); lockL(py + 2); lockR(py + 2);
      return;
    }
    dome(); fringe([0]); lockL(py + 3); lockR(py + 3);
    if (style === 'pony') {
      col(px + 7, py - 2, py + 4, HDK); col(px + 6, py - 1, py + 4, HBS); put(px + 6, py - 1, HLT); put(px + 6, py + 4, HDK); put(px + 7, py + 5, HDP);
      put(px + 5, py - 2, HDP); put(px + 5, py - 1, HDP);
    } else if (style === 'twin') {
      for (const s of [-1, 1]) {
        const x0 = s < 0 ? px - 7 : px + 6, x1 = s < 0 ? px - 6 : px + 7;
        col(x0, py - 1, py + 8, s < 0 ? HLT : HDK); col(x1, py - 1, py + 8, s < 0 ? HBS : HDK);
        put(x0, py - 1, s < 0 ? HHI : HDK); put(x0, py + 9, HDK); put(x1, py + 9, HDP); put(x1, py + 8, HDP);
        put(px + s * 5, py - 1, HDP); put(px + s * 5, py, HDP);
      }
    }
    return;
  }

  if (view === 'up') {
    // dome + back of the head
    dome();
    for (let y = py - 3; y <= py + 3; y++) {
      row(y, px - 5, px + 5, HBS);
      col(px - 5, y, y, HLT); col(px - 4, y, y, y <= py ? HLT : HBS);
      put(px + 4, y, HDK); put(px + 5, y, HDK);
    }
    row(py - 4, px - 3, px - 1, HHI); put(px - 3, py - 3, HHI); put(px - 2, py - 3, HLT); put(px - 1, py - 3, HLT);
    col(px + 1, py - 3, py + 3, HDK); col(px + 2, py - 3, py + 2, HDK);
    row(py + 4, px - 5, px + 5, HBS); row(py + 4, px - 5, px - 4, HLT); row(py + 4, px + 3, px + 5, HDK);
    row(py + 5, px - 4, px + 4, HBS); put(px + 3, py + 5, HDK); put(px + 4, py + 5, HDK);
    row(py + 6, px - 3, px + 3, HDK); row(py + 7, px - 1, px + 1, HDK);
    if (style === 'bob') {
      row(py + 5, px - 6, px + 6, HBS); row(py + 5, px - 6, px - 4, HLT); row(py + 5, px + 4, px + 6, HDK);
      row(py + 6, px - 6, px + 6, HBS); row(py + 6, px - 6, px - 5, HLT); row(py + 6, px + 4, px + 6, HDK);
      row(py + 7, px - 5, px + 5, HBS); row(py + 7, px + 4, px + 5, HDK); row(py + 8, px - 4, px + 4, HDK); row(py + 9, px - 2, px + 2, HDP);
    } else if (style === 'long') {
      for (let y = py + 5; y <= py + 12; y++) { row(y, px - 5, px + 5, HBS); col(px - 5, y, y, HLT); col(px + 4, y, y, HDK); col(px + 5, y, y, HDK); }
      col(px - 1, py + 5, py + 12, HDK); col(px + 2, py + 5, py + 12, HDK);
      row(py + 13, px - 5, px + 5, HBS); row(py + 13, px + 3, px + 5, HDK);
      row(py + 14, px - 4, px + 4, HDK); row(py + 15, px - 4, px - 2, HDK); put(px - 1, py + 15, HBS); put(px, py + 15, HBS); put(px + 1, py + 15, HDK); row(py + 15, px + 3, px + 4, HDP);
    } else if (style === 'pony') {
      row(py - 3, px - 1, px + 1, HDP);
      for (let y = py - 2; y <= py + 9; y++) { col(px - 1, y, y, y <= py + 3 ? HLT : HBS); col(px, y, y, HBS); col(px + 1, y, y, HDK); }
      put(px, py + 10, HDK); put(px + 1, py + 10, HDP);
    } else if (style === 'twin') {
      for (const s of [-1, 1]) {
        const x0 = s < 0 ? px - 7 : px + 6, x1 = s < 0 ? px - 6 : px + 7;
        col(x0, py - 1, py + 8, s < 0 ? HLT : HDK); col(x1, py - 1, py + 8, s < 0 ? HBS : HDK);
        put(x0, py - 1, s < 0 ? HHI : HDK); put(x0, py + 9, HDK); put(x1, py + 9, HDP); put(x1, py + 8, HDP);
      }
    } else if (style === 'spiky') {
      spikes();
    }
    return;
  }

  // side view (facing right)
  if (style === 'spiky') {
    put(px, py - 8, HLT); row(py - 7, px - 1, px + 1, HLT); put(px + 2, py - 7, HBS);
    row(py - 6, px - 4, px + 2, HBS); row(py - 6, px - 4, px - 2, HLT); put(px - 6, py - 6, HLT); put(px - 5, py - 6, HBS); put(px - 7, py - 5, HBS);
    row(py - 5, px - 6, px + 3, HBS); row(py - 5, px - 6, px - 4, HLT); row(py - 5, px + 2, px + 3, HDK); put(px - 8, py - 4, HBS);
  } else {
    row(py - 7, px - 3, px + 1, HLT); put(px - 3, py - 7, HHI); put(px - 2, py - 7, HHI); put(px + 1, py - 7, HBS);
    row(py - 6, px - 5, px + 3, HBS); row(py - 6, px - 5, px - 3, HLT); put(px - 5, py - 6, HHI); put(px + 2, py - 6, HDK); put(px + 3, py - 6, HDK);
    row(py - 5, px - 6, px + 3, HBS); row(py - 5, px - 6, px - 4, HLT); row(py - 5, px + 2, px + 3, HDK);
  }
  row(py - 4, px - 6, px + 2, HBS); row(py - 4, px - 6, px - 5, HLT); row(py - 4, px + 1, px + 2, HDK);
  row(py - 3, px - 6, px - 4, HBS); put(px - 6, py - 3, HLT); put(px - 4, py - 3, HDK);
  const yEnd = style === 'long' ? py + 14 : style === 'bob' ? py + 6 : py + 2;
  for (let y = py - 2; y <= py + 2; y++) { row(y, px - 6, px - 4, HBS); put(px - 6, y, y <= py - 1 ? HLT : HBS); put(px - 4, y, HDK); }
  if (style === 'long') {
    for (let y = py + 3; y <= py + 12; y++) { row(y, px - 7, px - 3, HBS); col(px - 7, y, y, HLT); put(px - 3, y, HDK); }
    col(px - 5, py + 3, py + 12, HDK);
    row(py + 13, px - 7, px - 3, HBS); row(py + 13, px - 5, px - 3, HDK);
    row(py + 14, px - 6, px - 4, HDK); put(px - 5, py + 15, HDP);
  } else if (style === 'bob') {
    for (let y = py + 3; y <= py + 6; y++) { row(y, px - 6, px - 3, HBS); put(px - 3, y, HDK); }
    row(py + 7, px - 6, px - 4, HDK); put(px - 4, py + 8, HDP);
  } else {
    row(py + 3, px - 5, px - 4, HDK); put(px - 5, py + 3, HDP);
    if (style === 'pony') {
      put(px - 6, py - 3, HDP); put(px - 6, py - 2, HDP);
      for (let y = py - 2; y <= py + 7; y++) { col(px - 8, y, y, y <= py + 2 ? HLT : HBS); col(px - 7, y, y, HBS); col(px - 6, y, y, HDK); }
      put(px - 8, py - 2, HHI); row(py + 8, px - 8, px - 6, HDK); put(px - 7, py + 9, HDP);
    } else if (style === 'twin') {
      put(px - 5, py - 2, HDP); put(px - 5, py - 1, HDP);
      for (let y = py - 1; y <= py + 8; y++) { col(px - 7, y, y, y <= py + 3 ? HLT : HBS); col(px - 6, y, y, HBS); col(px - 5, y, y, HDK); }
      row(py + 9, px - 7, px - 5, HDK); put(px - 6, py + 10, HDP);
    }
  }
}

// ------------------------------------------------------------------ frames
const BODY_SHEETS = [
  { name: 'body_warrior_m', outfit: 'warrior', girl: false },
  { name: 'body_warrior_f', outfit: 'warrior', girl: true },
  { name: 'body_mage_m', outfit: 'mage', girl: false },
  { name: 'body_mage_f', outfit: 'mage', girl: true },
  { name: 'body_thief_m', outfit: 'thief', girl: false },
  { name: 'body_thief_f', outfit: 'thief', girl: true },
  { name: 'body_priest_m', outfit: 'priest', girl: false },
  { name: 'body_priest_f', outfit: 'priest', girl: true },
  { name: 'armor_leather', outfit: 'armor_leather', girl: false },
  { name: 'armor_fur', outfit: 'armor_fur', girl: false },
  { name: 'armor_padded', outfit: 'armor_padded', girl: false },
  { name: 'armor_plate', outfit: 'armor_plate', girl: false },
  { name: 'armor_jerkin', outfit: 'armor_jerkin', girl: false },
  { name: 'armor_robe', outfit: 'armor_robe', girl: false },
];

function renderBodyFrame(outfitKey, view, fname, opts) {
  const o = OUTFITS[outfitKey], P = POSES[view][fname], girl = !!opts.girl, cls = opts.cls || outfitKey;
  const cv = canvas(FW, FH, 0.5);
  const bob = P.bob, lean = P.lean;
  const hx = (view === 'side' ? HEAD_S.x : HEAD.x) + lean, hy = (view === 'side' ? HEAD_S.y : HEAD.y) + bob;
  if (view === 'side') {
    drawArm(cv, [SHOULDER_S.far[0] + lean, SHOULDER_S.far[1] + bob], P.f, o, 0.72, { bend: -0.6, slim: girl });
    drawLeg(cv, HIPS.far, P.far, o, 0.72, true);
    drawLeg(cv, HIPS.near, P.near, o, 1, true);
    drawTorso(cv, view, o, P, girl);
    drawHead(cv, view, girl, hx, hy, cls);
    drawArm(cv, [SHOULDER_S.near[0] + lean, SHOULDER_S.near[1] + bob], P.m, o, 1, { bend: -1.0, slim: girl });
  } else {
    const sx = girl ? 1.2 : 0;
    drawLeg(cv, HIPF.L, P.L, o, 1, false);
    drawLeg(cv, HIPF.R, P.R, o, 1, false);
    drawTorso(cv, view, o, P, girl);
    drawHead(cv, view, girl, hx, hy, cls);
    const armL = [SHOULDER_F.L[0] + sx + lean, SHOULDER_F.L[1] + bob], armR = [SHOULDER_F.R[0] - sx + lean, SHOULDER_F.R[1] + bob];
    if (view === 'down') {
      drawArm(cv, armR, P.o, o, 1, { bend: 1.1, slim: girl });
      drawArm(cv, armL, P.m, o, 1, { bend: -1.1, slim: girl });
    } else {
      drawArm(cv, armL, P.o, o, 1, { bend: -1.1, slim: girl });
      drawArm(cv, armR, P.m, o, 1, { bend: 1.1, slim: girl });
    }
  }
  const fr = finish(cv);
  addOutline(fr, mulc(o.ink, 0.62));
  return fr;
}

function renderHairFrame(style, view, fname) {
  const P = POSES[view][fname];
  const cv = canvas(FW, FH, 0.5);
  const hx = (view === 'side' ? HEAD_S.x : HEAD.x) + P.lean, hy = (view === 'side' ? HEAD_S.y : HEAD.y) + P.bob;
  drawHair(cv, style, view, hx, hy);
  const OUT = [44, 42, 52];
  const fr = addOutline(finish(cv), OUT);
  if (view !== 'up') {
    // no dark outline where the hair meets the face (it would draw a line across the forehead)
    const [px, py] = pxOf(hx, hy), x0 = view === 'side' ? px - 3 : px - 4, x1 = px + 4;
    for (let y = py - 3; y <= py + 1; y++) for (let x = x0; x <= x1; x++) {
      if (x < 0 || y < 0 || x >= PW || y >= PH) continue;
      const o = (y * PW + x) * 4;
      if (fr.data[o] === OUT[0] && fr.data[o + 1] === OUT[1] && fr.data[o + 2] === OUT[2]) fr.data[o + 3] = 0;
    }
  }
  return fr;
}

function sheetFrom(renderFrame) {
  const out = newSheet(PW * NFRAMES, PH * 3);
  const frames = [];
  for (let v = 0; v < 3; v++) {
    frames[v] = [];
    for (let f = 0; f < NFRAMES; f++) {
      const fr = renderFrame(VIEW_NAMES[v], FRAMES[f]);
      frames[v][f] = fr;
      for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
        const s = (y * PW + x) * 4, d = ((v * PH + y) * out.w + f * PW + x) * 4;
        out.data[d] = fr.data[s]; out.data[d + 1] = fr.data[s + 1]; out.data[d + 2] = fr.data[s + 2]; out.data[d + 3] = fr.data[s + 3];
      }
    }
  }
  return { img: out, frames };
}

export function buildBodySheets() {
  return BODY_SHEETS.map((b) => ({ name: b.name, ...sheetFrom((v, f) => renderBodyFrame(b.outfit, v, f, { girl: b.girl, cls: b.outfit.replace('armor_', 'armor') })) }));
}
export function buildHairSheets() {
  return HAIR_STYLES.map((s) => ({ name: 'hair_' + s, ...sheetFrom((v, f) => renderHairFrame(s, v, f)) }));
}

// Hand anchors and weapon angles for every frame, in pixel-frame units, plus the
// frame size and the foot anchor the game draws around.
export function buildManifest() {
  const hand = {}, off = {}, angle = {};
  const half = (p) => [Math.round(p[0] * 5) / 10, Math.round(p[1] * 5) / 10];
  for (const v of VIEW_NAMES) {
    hand[v] = []; angle[v] = [];
    if (v !== 'side') off[v] = [];
    for (const f of FRAMES) {
      const P = POSES[v][f];
      hand[v].push(half(P.m));
      angle[v].push(P.a);
      if (v !== 'side') off[v].push(half(P.o));
    }
  }
  return { size: [PW, PH], foot: [PW * 0.5, PH - 1], frames: { idle: 0, walk: 1, attack: 5, cast: 9, attack_steps: [0.16, 0.40, 0.62] }, hand, off, angle };
}
