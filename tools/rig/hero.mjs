// Painted hero rig. Every frame is rendered from soft shaded shapes (see paint.mjs):
// legs, arms, torso with the outfit, face and hair. Frame is 64x128 art px.
import {
  FW, FH, canvas, finish, ell, cap, capInk, poly, smooth, mulc, tone, flat, lgrad, ball, cyl, soft, newSheet,
} from './paint.mjs';
import {
  OUT, SKIN, SKIN_INK, EYE_COL, EYE_DARK, WHITE, MOUTH, BLUSH, HAIR, FRAMES, NFRAMES, OUTFITS, POSES, VIEW_NAMES,
  HIPF, HIPS, SHOULDER_F, SHOULDER_S, HEAD, HEAD_S,
} from './outfits.mjs';

const OH = 44.2; // shoulder line y in the front/back views (frame space)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Torso half-width tables by row (offset from the shoulder line).
const TORSO_F = [[-1.6, 5.0], [-0.4, 9.4], [2.0, 11.2], [6.0, 10.8], [12, 9.6], [18, 8.2], [24, 7.6], [30, 8.4], [35.5, 9.4], [39.5, 8.8], [41.8, 5.0]];
const TORSO_S = [[-1.6, 4.0], [-0.2, 6.6], [2.4, 7.6], [7, 7.6], [12, 7.2], [18, 6.8], [24, 6.2], [30, 6.4], [35.5, 6.6], [39.5, 6.0], [41.8, 3.4]];

function hwAt(tbl, y) {
  if (y <= tbl[0][0]) return tbl[0][1];
  for (let i = 1; i < tbl.length; i++) {
    if (y <= tbl[i][0]) { const a = tbl[i - 1], b = tbl[i]; return a[1] + (b[1] - a[1]) * ((y - a[0]) / (b[0] - a[0] || 1)); }
  }
  return tbl[tbl.length - 1][1];
}

// Soft body shading: lit on the top-left, shaded to the bottom-right.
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
function stroke(cv, pts, r0, r1, paint, ink, inkW = 0) {
  const sp = smooth(pts, false, 5);
  if (ink && inkW > 0) for (let i = 1; i < sp.length; i++) {
    const t0 = (i - 1) / (sp.length - 1), t1 = i / (sp.length - 1);
    cap(cv, sp[i - 1][0], sp[i - 1][1], sp[i][0], sp[i][1], r0 + (r1 - r0) * t0 + inkW, r0 + (r1 - r0) * t1 + inkW, flat(ink));
  }
  for (let i = 1; i < sp.length; i++) {
    const t0 = (i - 1) / (sp.length - 1), t1 = i / (sp.length - 1);
    cap(cv, sp[i - 1][0], sp[i - 1][1], sp[i][0], sp[i][1], r0 + (r1 - r0) * t0, r0 + (r1 - r0) * t1, paint);
  }
}

// ------------------------------------------------------------------ legs
function drawLeg(cv, hip, leg, o, mulK = 1, side = false) {
  const ink = mulc(o.ink, mulK);
  const pants = shadeTone(o.pants, mulK), boots = shadeTone(o.boots, mulK);
  const [kx, ky] = leg.knee, [ax, ay] = leg.ankle, [tx, ty] = leg.toe;
  // trousers: thigh and calf
  capInk(cv, hip[0], hip[1], kx, ky, 5.8, 4.6, ink, 0.8, cyl(pants, 0.64));
  capInk(cv, kx, ky, ax, ay, 4.6, 3.2, ink, 0.75, cyl(pants, 0.64));
  // boot shaft from mid-calf down, with a folded cuff at the top
  const bx = kx + (ax - kx) * 0.42, by = ky + (ay - ky) * 0.42;
  const ang = Math.atan2(ay - ky, ax - kx) - Math.PI / 2;
  capInk(cv, bx, by, ax, ay - 0.4, 4.1, 3.5, ink, 0.75, cyl(boots, 0.64));
  ell(cv, bx, by, 4.6, 2.3, flat(boots.light), { rot: ang });
  ell(cv, bx + Math.sin(ang) * 0.9, by + 1.2, 4.4, 1.0, flat(mulc(boots.dark, 0.85), 0.55), { rot: ang });
  // shine down the boot shaft
  cap(cv, bx - 1.6, by + 2.2, ax - 1.4, ay - 1.6, 0.75, 0.55, flat(boots.light, 0.55));
  // foot
  capInk(cv, ax, ay - 0.2, tx, ty, 3.3, 2.7, ink, 0.75, cyl(boots, 0.64));
  ell(cv, ax - (side ? 1.4 : 0.0), ay + 1.4, side ? 3.4 : 3.0, 2.8, flat(tone(boots, -0.25)));
}

// ------------------------------------------------------------------ arms
function drawArm(cv, sh, hand, o, mulK = 1, opts = {}) {
  const ink = mulc(o.ink, mulK);
  const sl = shadeTone(o.sleeves, mulK * 0.9);
  const dx = hand[0] - sh[0], dy = hand[1] - sh[1], len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const bend = opts.bend !== undefined ? opts.bend : (sh[0] < 32 ? -1.0 : 1.0);
  const el = [sh[0] + dx * 0.5 + uy * 0 + bend, sh[1] + dy * 0.5 + 0.5];
  const wide = o.kind === 'robe' ? 1.3 : 0;
  // upper arm
  capInk(cv, sh[0], sh[1], el[0], el[1], 3.9, 3.4 + wide * 0.3, ink, 0.75, cyl(sl, 0.64));
  // forearm to the wrist
  const wr = [hand[0] - ux * 2.4, hand[1] - uy * 2.4];
  capInk(cv, el[0], el[1], wr[0], wr[1], 3.4 + wide * 0.3, 2.8 + wide, ink, 0.75, cyl(sl, 0.64));
  // cuff or bracer
  if (o.cuffs && !o.plate) {
    const ck = shadeTone(o.cuffs, mulK);
    capInk(cv, wr[0] - ux * 2.2, wr[1] - uy * 2.2, wr[0], wr[1], 3.0 + wide * 0.7, 3.1 + wide * 0.7, ink, 0.6, cyl(ck, 0.6));
  } else if (o.plate) {
    capInk(cv, el[0] + ux * 1.0, el[1] + uy * 1.0, wr[0], wr[1], 3.7, 3.3, ink, 0.7, cyl(shadeTone(o.trim, mulK), 0.6));
  }
  // hand (gauntlet for plate)
  const hk = shadeTone(o.plate ? o.cloth : SKIN, mulK);
  const hi = mulc(o.plate ? ink : SKIN_INK, mulK);
  ell(cv, hand[0] + ux * 0.6, hand[1] + uy * 0.6, 3.1, 3.3, flat(hi));
  ell(cv, hand[0] + ux * 0.6, hand[1] + uy * 0.6, 2.6, 2.8, ball(hk, 0.6));
  // thumb
  const ts = opts.thumbSide ?? -1.6;
  cap(cv, hand[0] + ux * 0.2 - uy * ts * 0.9, hand[1] + uy * 0.2 + ux * ts * 0.9, hand[0] + ux * 1.1 - uy * ts, hand[1] + uy * 1.1 + ux * ts + 0.5, 1.25, 0.95, cyl(hk, 0.6));
  // plate: big shoulder guard over the joint
  if (o.plate) {
    const out = sh[0] < 32 ? -1 : 1;
    ell(cv, sh[0] + out * 0.6, sh[1] - 0.6, 5.6, 5.0, flat(ink));
    ell(cv, sh[0] + out * 0.6, sh[1] - 0.6, 5.0, 4.4, ball(shadeTone(o.cloth, mulK), 0.68));
    stroke(cv, [[sh[0] + out * 0.6 - 4.2, sh[1] + 2.6], [sh[0] + out * 0.6, sh[1] + 4.0], [sh[0] + out * 0.6 + 4.2, sh[1] + 2.6]], 0.85, 0.85, cyl(shadeTone(o.trim, mulK), 0.5));
  }
}

// ------------------------------------------------------------------ torso
function drawSkirt(cv, cx, y0, o, P, side) {
  const ink = o.ink, hemY = o.hem, topY = y0 + 22.5;
  const sway = P.hem || 0;
  const flare = side ? o.flare * 0.72 : o.flare;
  const edge = (t) => {
    const hw = (side ? 6.2 : 7.8) + (flare - (side ? 6.2 : 7.8)) * Math.pow(t, 0.85);
    const sw = sway * clamp((t - 0.7) / 0.3, 0, 1) * (side ? 1.25 : 1);
    const mid = cx + sw + (side ? 0.5 * t : 0);
    return [mid - hw + (side ? -0.8 * t : 0), mid + hw, topY + (hemY - topY) * t, sw];
  };
  const L = [], R = [];
  for (let i = 0; i <= 9; i++) { const [l, r, y] = edge(i / 9); L.push([l, y]); R.push([r, y]); }
  // bottom hem: gentle curve with the sway
  const pts = L.concat(R.reverse());
  poly(cv, smooth(pts, true, 4), (x, y) => { const c = tone(o.cloth, (cx - x) / (flare + 3) * 0.4 + (topY + (hemY - topY) * 0.4 - y) / (hemY - topY) * 0.5); return [c[0], c[1], c[2], 1]; }, { ink, inkW: 0.95 });
  // gold hem strip following the bottom edge
  if (o.trim) {
    const [al, ar, ay] = edge(0.95), [bl, br, by] = edge(1);
    const band = [[al + 0.35, ay], [ar - 0.35, ay], [br - 1.0, by - 1.0], [bl + 1.0, by - 1.0]];
    poly(cv, band, horizPaint(o.trim, cx, flare, 0.45), { ink, inkW: 0.45 });
  }
  // folds: darker lines from the waist down, lighter ridges beside them
  for (const f of side ? [-2.2, 2.6] : [-4.4, -1.2, 3.8]) {
    const p = [];
    for (let i = 0; i <= 5; i++) { const t = 0.12 + 0.72 * (i / 5); const [l, r, y] = edge(t); const hw = (r - l) / 2, mid = (l + r) / 2; p.push([mid + f * (0.35 + 0.75 * t), y]); }
    stroke(cv, p, 0.7, 0.35, flat(o.cloth.dark, 0.42));
  }
}

function drawTorso(cv, view, o, P, girl) {
  const side = view === 'side', up = view === 'up';
  const cx = (side ? 32.6 : 32) + P.lean, y0 = OH + P.bob;
  const tbl = side ? TORSO_S : TORSO_F, half = side ? 7.4 : 10.6;
  const ink = o.ink, cloth = o.cloth, c2 = o.cloth2;
  const off = (absY) => absY - OH; // frame y -> torso-local offset

  // 1. skirt or tunic hem under the torso silhouette
  if (o.kind === 'robe') drawSkirt(cv, cx, y0, o, P, side);
  else if (o.hem) {
    const hemY = o.hem + P.bob * 0.2, top = y0 + 34, sway = (P.hem || 0) * 0.8;
    const hwT = side ? 6.6 : 9.4, hwB = (side ? 7.6 : 11.0) + (girl ? -0.6 : 0);
    const L = [], R = [];
    for (let i = 0; i <= 4; i++) { const t = i / 4, hw = hwT + (hwB - hwT) * t, y = top + (hemY - top) * t, sw = sway * t; L.push([cx - hw + sw, y]); R.push([cx + hw + sw, y]); }
    poly(cv, smooth(L.concat(R.reverse()), true, 4), bodyPaint(cloth, cx, half, top, hemY - top, 0.95), { ink, inkW: 0.9 });
    // hem shadow line
    if (!side) stroke(cv, [[cx - hwB + sway + 0.8, hemY - 0.8], [cx + sway, hemY + 0.2], [cx + hwB + sway - 0.8, hemY - 0.8]], 0.7, 0.7, flat(cloth.dark, 0.45));
  }

  // 2. torso silhouette
  const tp = smooth(tablePoly(cx, y0, tbl, -1.6, 41.8, 1.4), true, 3);
  poly(cv, tp, bodyPaint(cloth, cx, half, y0, 43.4), { ink, inkW: 0.9 });

  // 3. vest: open front shows the shirt underneath (front view only; back is solid)
  if (o.kind === 'vest' && c2) {
    const vTo = off(o.vestTo);
    if (!up && !side) {
      const vp = [];
      for (let i = 0; i <= 4; i++) { const t = i / 4, hw = 2.9 + t * 1.3; vp.push([cx - hw, y0 - 0.8 + (vTo + 0.8) * t]); }
      for (let i = 4; i >= 0; i--) { const t = i / 4, hw = 2.9 + t * 1.3; vp.push([cx + hw, y0 - 0.8 + (vTo + 0.8) * t]); }
      poly(cv, smooth(vp, true, 3), bodyPaint(c2, cx, 3.6, y0, vTo, 0.85));
      stroke(cv, [[cx - 3.4, y0 + 0.5], [cx - 4.3, y0 + vTo * 0.55], [cx - 4.4, y0 + vTo]], 0.55, 0.55, flat(cloth.dark, 0.7));
      stroke(cv, [[cx + 3.4, y0 + 0.5], [cx + 4.3, y0 + vTo * 0.55], [cx + 4.4, y0 + vTo]], 0.55, 0.55, flat(cloth.dark, 0.7));
    } else if (side) {
      stroke(cv, [[cx + 3.4, y0 + 0.2], [cx + 4.2, y0 + vTo * 0.5], [cx + 3.6, y0 + vTo]], 2.0, 1.6, bodyPaint(c2, cx + 4, 3, y0, vTo, 0.8));
    }
    // shirt hem peeks out below the vest (front/back)
    if (!side) stroke(cv, [[cx - 6.4, y0 + vTo + 0.2], [cx, y0 + vTo + 1.0], [cx + 6.4, y0 + vTo + 0.2]], 1.6, 1.6, horizPaint(shadeTone(c2, 0.9), cx, half, 0.5));
  }

  // 4. collar / neck
  if (o.collar === 'v' && !up) {
    if (!side) {
      if (o.trim && (o.kind === 'tunic' || o.kind === 'robe')) stroke(cv, [[cx - 4.0, y0 - 1.2], [cx, y0 + 3.6], [cx + 4.0, y0 - 1.2]], 1.2, 1.2, horizPaint(o.trim, cx, 5, 0.45), ink, 0.5);
      poly(cv, [[cx - 2.5, y0 - 1.0], [cx + 2.5, y0 - 1.0], [cx + 0.3, y0 + 2.4], [cx - 0.3, y0 + 2.4]], lgrad(shadeTone(SKIN, 0.84).dark, shadeTone(SKIN, 0.9).base, 0, y0, 0, y0 + 3.0), { ink: SKIN_INK, inkW: 0.45 });
    }
  }
  if (o.collar === 'plate') {
    const cb = tablePoly(cx, y0, tbl, -1.6, 2.6, 1.2, 0.15);
    poly(cv, cb, horizPaint(o.trim, cx, half, 0.5), { ink, inkW: 0.6 });
    if (!side) poly(cv, [[cx - 2.6, y0 - 0.8], [cx + 2.6, y0 - 0.8], [cx + 0.35, y0 + 2.6], [cx - 0.35, y0 + 2.6]], flat(SKIN.dark), { ink: SKIN_INK, inkW: 0.4 });
  }
  if (o.collar === 'fur' && o.fur) {
    const f = o.fur;
    ell(cv, cx - 6.6, y0 + 2.0, 5.2, 3.8, flat(mulc(f.base, 0.6))); ell(cv, cx - 6.6, y0 + 1.6, 4.8, 3.4, ball(f, 0.6));
    ell(cv, cx + 6.6, y0 + 2.0, 5.2, 3.8, flat(mulc(f.base, 0.6))); ell(cv, cx + 6.6, y0 + 1.6, 4.8, 3.4, ball(f, 0.6));
    ell(cv, cx, y0 + 3.6, 4.6, 3.2, flat(mulc(f.base, 0.6))); ell(cv, cx, y0 + 3.2, 4.2, 2.8, ball(f, 0.6));
    for (const tx of [-8.4, -4.6, -1.2, 2.6, 6.0, 9.0]) cap(cv, cx + tx, y0 + 4.4, cx + tx * 1.05, y0 + 7.4 + (tx % 2 ? 0.8 : 0), 1.5, 0.3, flat(f.light));
  }

  // 5. plate details: ridge, seams, waist trim, tassets
  if (o.plate) {
    cap(cv, cx - 1.6, y0 + 4.2, cx - 1.6, y0 + 23.5, 1.0, 0.8, flat(cloth.light, 0.75));
    cap(cv, cx + 1.2, y0 + 4.2, cx + 1.2, y0 + 23.5, 0.9, 0.7, flat(cloth.dark, 0.5));
    if (!side) stroke(cv, [[cx - 8.2, y0 + 12.2], [cx, y0 + 14.0], [cx + 8.2, y0 + 12.2]], 0.6, 0.6, flat(cloth.dark, 0.45));
    poly(cv, tablePoly(cx, y0, tbl, 23.2, 26.4, 1.0, 0.2), horizPaint(o.trim, cx, half, 0.5), { ink, inkW: 0.55 });
  }

  // 6. sash / belt
  if (o.sash) {
    poly(cv, tablePoly(cx, y0, tbl, 23.0, 27.4, 1.0, 0.25), horizPaint(o.sash, cx, half, 0.55), { ink, inkW: 0.6 });
    const kx = cx + (side ? 3.4 : 5.6), ky = y0 + (side ? 26.4 : 26.6);
    ell(cv, kx, ky, 1.9, 1.7, flat(o.sash.dark)); ell(cv, kx - 0.2, ky - 0.3, 1.45, 1.25, ball(o.sash, 0.6));
    stroke(cv, [[kx, ky + 1.0], [kx + 1.3, y0 + 33.5], [kx + 0.6, y0 + 38.5]], 1.25, 0.65, horizPaint(o.sash, cx, half, 0.5), ink, 0.5);
  }
  if (o.belt) {
    poly(cv, tablePoly(cx, y0, tbl, 24.8, 28.2, 1.0, 0.3), horizPaint(shadeTone(o.belt, 0.92), cx, half, 0.55), { ink, inkW: 0.65 });
    if (!up && !side) {
      ell(cv, cx, y0 + 26.5, 2.3, 2.4, flat(mulc(o.trim ? o.trim.dark : o.belt.dark, 0.8)));
      ell(cv, cx, y0 + 26.5, 1.9, 2.0, ball(o.trim || o.belt, 0.6));
      ell(cv, cx, y0 + 26.6, 0.9, 1.0, flat(mulc(o.ink, 0.9)));
    } else if (up && !side) {
      ell(cv, cx - 5.4, y0 + 29.2, 2.5, 3.0, flat(shadeTone(o.belt, 0.9).dark)); ell(cv, cx - 5.4, y0 + 29.0, 2.1, 2.6, ball(shadeTone(o.belt, 0.95), 0.55));
    }
  }

  // 7. outfit extras
  if (o.quilt) {
    for (const qx of [-5.4, -1.8, 1.8, 5.4]) stroke(cv, [[cx + qx * 0.86, y0 + 4.0], [cx + qx, y0 + 23.2]], 0.5, 0.5, flat(cloth.dark, 0.45));
    for (const qy of [8.4, 14.2, 19.4]) stroke(cv, [[cx - hwAt(tbl, qy) + 2.0, y0 + qy], [cx, y0 + qy + 0.7], [cx + hwAt(tbl, qy) - 2.0, y0 + qy]], 0.45, 0.45, flat(cloth.light, 0.35));
  }
  if (o.laces) {
    stroke(cv, [[cx, y0 + 1.6], [cx, y0 + 23.0]], 0.55, 0.55, flat(cloth.dark, 0.65));
    for (let i = 0; i < 5; i++) {
      const ly = y0 + 5.0 + i * 3.8;
      stroke(cv, [[cx - 2.0, ly], [cx + 2.0, ly + 2.2]], 0.42, 0.42, flat(o.trim.light, 0.85));
      stroke(cv, [[cx + 2.0, ly], [cx - 2.0, ly + 2.2]], 0.42, 0.42, flat(o.trim.base, 0.8));
    }
  }
  if (o.buttons && !up) {
    for (const by of [6.2, 12.0, 17.8]) { ell(cv, cx, y0 + by, 1.15, 1.2, flat(o.trim.dark)); ell(cv, cx - 0.15, y0 + by - 0.15, 0.85, 0.9, ball(o.trim, 0.6)); }
  }
  if (o.scarf) {
    const sc = o.scarf;
    const sx = side ? 3.6 : 0;
    stroke(cv, [[cx - 6.4 + sx, y0 - 0.4], [cx - 1.0 + sx, y0 + 1.2], [cx + 6.0 + sx, y0 - 0.2]], 3.1, 3.1, cyl(sc, 0.62), ink, 0.75);
    stroke(cv, [[cx - 5.4 + sx, y0 + 2.4], [cx + 0.6 + sx, y0 + 3.4], [cx + 5.2 + sx, y0 + 2.2]], 2.3, 2.3, cyl(shadeTone(sc, 0.9), 0.6), ink, 0.6);
    if (!up) stroke(cv, [[cx + 5.4 + sx, y0 + 2.6], [cx + 7.2 + sx, y0 + 8.6], [cx + 6.6 + sx, y0 + 14.2]], 2.2, 1.1, horizPaint(sc, cx, half, 0.5), ink, 0.6);
  }
  if (o.plate && o.tassets) {
    for (const s of [-1, 1]) {
      const pts = [[cx + s * 9.6, y0 + 27.6], [cx + s * 2.2, y0 + 27.6], [cx + s * 2.6, y0 + 40.2], [cx + s * 8.0, y0 + 40.8], [cx + s * 9.9, y0 + 35.0]];
      poly(cv, smooth(pts, true, 3), bodyPaint(s > 0 ? shadeTone(cloth, 0.9) : cloth, cx, half, y0 + 27, 14), { ink, inkW: 0.8 });
      stroke(cv, [[cx + s * 3.0, y0 + 39.2], [cx + s * 8.0, y0 + 39.8]], 0.9, 0.9, cyl(o.trim, 0.5));
    }
  }
  if (o.tabard) {
    const to = y0 + 45.4, tp2 = [[cx - 3.4, y0 + 26.6], [cx + 3.4, y0 + 26.6], [cx + 3.8, to - 1.5], [cx, to + 1.0], [cx - 3.8, to - 1.5]];
    poly(cv, smooth(tp2, true, 3), bodyPaint(o.tabard, cx, 4, y0 + 26, 20, 0.9), { ink, inkW: 0.75 });
    stroke(cv, [[cx - 3.0, to - 2.4], [cx, to - 0.6], [cx + 3.0, to - 2.4]], 0.8, 0.8, cyl(o.trim, 0.5));
    if (!up && !side) { ell(cv, cx, y0 + 33.4, 1.3, 2.0, flat(o.trim.light, 0.9)); ell(cv, cx, y0 + 38.4, 1.3, 2.0, flat(o.trim.light, 0.9)); }
  }
  // soft folds on the torso cloth
  if (!o.plate) {
    const fd = flat(cloth.dark, 0.4), fl = flat(cloth.light, 0.35);
    if (!side) {
      stroke(cv, [[cx - 6.6, y0 + 10.5], [cx - 7.0, y0 + 16.5], [cx - 6.2, y0 + 21.0]], 0.55, 0.4, fd);
      stroke(cv, [[cx + 6.6, y0 + 9.5], [cx + 6.9, y0 + 15.5]], 0.55, 0.4, fd);
      stroke(cv, [[cx - 4.8, y0 + 6.0], [cx - 2.8, y0 + 12.0]], 0.5, 0.35, fl);
    } else {
      stroke(cv, [[cx - 3.6, y0 + 9.0], [cx - 4.2, y0 + 16.0], [cx - 3.2, y0 + 22.0]], 0.55, 0.4, fd);
      stroke(cv, [[cx + 3.6, y0 + 12.0], [cx + 3.0, y0 + 19.0]], 0.5, 0.4, fd);
    }
  }

  // 8. stole (priest): two hanging strips over the robe
  if (o.stole && c2) {
    const hemY = o.hem - 9.0 - P.bob * 0.2;
    const xs = side ? [cx + 4.0] : up ? [cx - 5.6, cx + 5.6] : [cx - 6.0, cx + 6.0];
    for (const sx of xs) {
      const pts = [[sx - 1.5, y0 + 0.4], [sx + 1.5, y0 + 0.4], [sx + 1.55, hemY - 2.6], [sx, hemY + 1.2], [sx - 1.55, hemY - 2.6]];
      poly(cv, smooth(pts, true, 3), horizPaint(c2, sx, 3, 0.5), { ink, inkW: 0.55 });
      stroke(cv, [[sx - 1.4, hemY - 3.0], [sx, hemY - 0.8], [sx + 1.4, hemY - 3.0]], 0.8, 0.8, cyl(o.trim, 0.5));
    }
  }
}

// ------------------------------------------------------------------ head
function drawHead(cv, view, girl, hx, hy, cls) {
  const eyeC = EYE_COL[cls] || EYE_COL.warrior;
  // neck (in shadow under the chin)
  const neckTone = shadeTone(SKIN, 0.86);
  capInk(cv, hx - (view === 'side' ? 1.6 : 0), hy + 8.0, hx - (view === 'side' ? 2.2 : 0), hy + 18.5, 3.3, 3.7, SKIN_INK, 0.65, cyl(neckTone, 0.6));
  if (view === 'side') {
    // profile silhouette
    const p = smooth([
      [hx + 1.6, hy - 11.0], [hx + 6.4, hy - 8.6], [hx + 8.6, hy - 4.6], [hx + 8.8, hy - 1.0], [hx + 9.0, hy + 1.4],
      [hx + 10.6, hy + 3.8], [hx + 9.2, hy + 5.2], [hx + 9.4, hy + 6.6], [hx + 8.4, hy + 7.8], [hx + 8.2, hy + 9.8],
      [hx + 5.4, hy + 11.4], [hx + 0.6, hy + 11.2], [hx - 4.6, hy + 9.6], [hx - 8.2, hy + 5.4], [hx - 9.2, hy - 0.8], [hx - 7.0, hy - 7.6], [hx - 2.4, hy - 11.0],
    ], true, 5);
    poly(cv, p, (x, y) => { const c = tone(SKIN, ((hx - 3 - x) / 9.5) * 0.36 + ((hy - 3) - y) / 11.5 * 0.42); return [c[0], c[1], c[2], 1]; }, { ink: SKIN_INK, inkW: 0.75 });
    // ear
    ell(cv, hx - 2.4, hy + 1.8, 2.2, 3.2, flat(SKIN_INK)); ell(cv, hx - 2.4, hy + 1.8, 1.7, 2.7, ball(shadeTone(SKIN, 0.95), 0.6));
    ell(cv, hx - 2.2, hy + 1.9, 0.8, 1.3, flat(SKIN.dark, 0.7));
    // eye
    const ex = hx + 5.0, ey = hy + 1.5;
    ell(cv, ex, ey, 2.0, 2.25, lgrad([255, 255, 255], [212, 210, 222], 0, ey - 2.25, 0, ey + 2.25));
    ell(cv, ex + 0.45, ey + 0.1, 1.65, 1.9, flat(EYE_DARK));
    ell(cv, ex + 0.5, ey + 0.2, 1.35, 1.6, lgrad(mulc(eyeC, 1.35), mulc(eyeC, 0.6), 0, ey - 1.6, 0, ey + 1.8));
    ell(cv, ex + 0.55, ey + 0.25, 0.6, 0.8, flat(mulc(eyeC, 0.32)));
    ell(cv, ex - 0.1, ey - 0.65, 0.5, 0.5, flat(WHITE));
    stroke(cv, [[hx + 2.9, hy - 0.4], [hx + 5.0, hy - 1.7], [hx + 7.4, hy - 1.0], [hx + 8.3, hy - 0.1]], 0.75, 0.4, flat(EYE_DARK));
    stroke(cv, [[hx + 3.2, hy - 3.0], [hx + 5.4, hy - 3.8], [hx + 7.6, hy - 3.2]], 0.55, 0.45, flat([90, 54, 44], 0.85));
    stroke(cv, [[hx + 8.5, hy + 7.4], [hx + 7.0, hy + 7.6]], 0.5, 0.45, flat(MOUTH));
    ell(cv, hx + 4.6, hy + 6.4, 2.0, 1.2, soft(BLUSH, 0.24));
    ell(cv, hx + 10.0, hy + 3.0, 0.6, 0.45, flat(WHITE, 0.5));
  } else {
    // front / back head shape
    ell(cv, hx, hy, 9.5, 11.0, flat(SKIN_INK));
    ell(cv, hx, hy, 8.8, 10.3, ball(SKIN, 0.5));
    if (view === 'down') {
      // ears
      for (const s of [-1, 1]) { ell(cv, hx + s * 9.0, hy + 1.6, 1.9, 2.9, flat(SKIN_INK)); ell(cv, hx + s * 8.8, hy + 1.6, 1.4, 2.4, ball(shadeTone(SKIN, 0.94), 0.6)); }
      // eyes
      for (const s of [-1, 1]) {
        const ex = hx + s * 4.5, ey = hy + 1.6;
        ell(cv, ex, ey, 2.45, 2.15, lgrad([255, 255, 255], [206, 204, 220], 0, ey - 2.15, 0, ey + 2.15));
        ell(cv, ex, ey + 0.12, 1.95, 2.05, flat(EYE_DARK));
        ell(cv, ex, ey + 0.18, 1.6, 1.75, lgrad(mulc(eyeC, 1.35), mulc(eyeC, 0.55), 0, ey - 1.6, 0, ey + 2.0));
        ell(cv, ex, ey + 0.22, 0.72, 0.95, flat(mulc(eyeC, 0.3)));
        ell(cv, ex - 0.62, ey - 0.68, 0.58, 0.58, flat(WHITE));
        ell(cv, ex + 0.6, ey + 0.76, 0.34, 0.34, flat(WHITE, 0.7));
        // upper lash line with an outer flick
        stroke(cv, [[ex - s * 2.6, ey - 0.5], [ex - s * 1.1, ey - 1.9], [ex + s * 1.1, ey - 2.0], [ex + s * 2.75, ey - 0.85]], 0.72, 0.68, flat(EYE_DARK));
        stroke(cv, [[ex + s * 2.6, ey - 1.05], [ex + s * 3.5, ey - 1.55 - (girl ? 0.35 : 0)]], 0.55, 0.25, flat(EYE_DARK));
        // brow
        stroke(cv, [[hx + s * 2.6, hy - 2.7], [hx + s * 4.9, hy - 3.5], [hx + s * 7.2, hy - 3.0]], 0.58, 0.45, flat([92, 54, 44], 0.85));
      }
      // nose and mouth
      ell(cv, hx + 0.3, hy + 5.2, 0.8, 0.5, flat(SKIN.dark, 0.6));
      ell(cv, hx + 0.1, hy + 4.3, 0.55, 0.4, flat(WHITE, 0.28));
      stroke(cv, [[hx - 1.8, hy + 8.3], [hx, hy + 8.75], [hx + 1.8, hy + 8.3]], girl ? 0.68 : 0.55, 0.55, flat(MOUTH));
      ell(cv, hx - 6.0, hy + 6.2, 2.0, 1.2, soft(BLUSH, 0.26));
      ell(cv, hx + 6.0, hy + 6.2, 2.0, 1.2, soft(BLUSH, 0.26));
    } else {
      for (const s of [-1, 1]) { ell(cv, hx + s * 9.0, hy + 1.6, 1.9, 2.9, flat(SKIN_INK)); ell(cv, hx + s * 8.8, hy + 1.6, 1.4, 2.4, ball(shadeTone(SKIN, 0.92), 0.6)); }
    }
  }
  // soft chin shadow on the neck (front)
  if (view === 'down') ell(cv, hx, hy + 12.9, 4.8, 1.9, flat(SKIN.deep, 0.32));
}

// ------------------------------------------------------------------ hair
// Hair sheets are painted in grey values (see HAIR) and tinted by the hair colour in game.
const HT = { light: HAIR.light, base: HAIR.base, dark: HAIR.dark };
const HAIR_STYLES = ['short', 'bob', 'long', 'pony', 'twin', 'spiky'];

// Hair lock: ink rim, shaded fill, light streak.
function hl(cv, pts, r0, r1, k = 0.62) {
  stroke(cv, pts, r0, r1, ball(HT, k), HAIR.ink, 0.75);
  const sp = smooth(pts, false, 4);
  stroke(cv, sp.map(([x, y]) => [x - 0.55, y - 0.45]), r0 * 0.3, r1 * 0.25, flat(HAIR.hi, 0.45));
}
// Hair mass (ellipse) with an ink rim.
function hm(cv, x, y, rx, ry, k = 0.6) {
  ell(cv, x, y, rx + 0.75, ry + 0.75, flat(HAIR.ink));
  ell(cv, x, y, rx, ry, ball(HT, k));
}
function hairHi(cv, x, y, rx, ry, rot = 0) {
  ell(cv, x, y, rx, ry, lgrad(HAIR.hi, HAIR.light, 0, y - ry, 0, y + ry), { rot });
}

// Fringe for the front view; kind short | bob | long | spiky.
function bangs(cv, hx, hy, kind) {
  if (kind === 'bob') {
    hl(cv, [[hx - 1.0, hy - 8.4], [hx + 1.4, hy - 6.0], [hx + 3.4, hy - 3.8]], 2.6, 0.8);
    hl(cv, [[hx - 4.6, hy - 7.8], [hx - 3.6, hy - 5.6], [hx - 2.4, hy - 3.6]], 2.4, 0.8);
    hl(cv, [[hx + 4.2, hy - 7.8], [hx + 6.4, hy - 5.6], [hx + 7.8, hy - 3.6]], 2.3, 0.8);
    hl(cv, [[hx - 7.4, hy - 7.0], [hx - 8.8, hy - 4.2], [hx - 9.2, hy - 1.4]], 2.1, 0.8);
    hl(cv, [[hx + 7.6, hy - 7.0], [hx + 9.0, hy - 4.0], [hx + 9.4, hy - 1.2]], 2.1, 0.8);
    return;
  }
  if (kind === 'spiky') {
    hl(cv, [[hx - 0.8, hy - 8.6], [hx + 2.0, hy - 5.4], [hx + 3.8, hy - 1.8], [hx + 4.6, hy + 0.4]], 2.7, 0.4);
    hl(cv, [[hx - 4.8, hy - 8.0], [hx - 3.8, hy - 4.8], [hx - 2.6, hy - 1.6], [hx - 1.8, hy + 0.6]], 2.5, 0.4);
    hl(cv, [[hx + 4.4, hy - 8.2], [hx + 6.8, hy - 5.0], [hx + 8.0, hy - 1.6], [hx + 8.6, hy + 0.8]], 2.4, 0.4);
    hl(cv, [[hx - 7.4, hy - 7.2], [hx - 8.8, hy - 4.2], [hx - 9.3, hy - 0.4], [hx - 8.8, hy + 4.0]], 2.1, 0.5);
    hl(cv, [[hx + 7.6, hy - 7.2], [hx + 9.0, hy - 4.0], [hx + 9.5, hy - 0.2], [hx + 9.0, hy + 4.2]], 2.1, 0.5);
    return;
  }
  // short / long / pony / twin: soft swept fringe with side locks in front of the ears
  hl(cv, [[hx - 0.8, hy - 8.4], [hx + 1.4, hy - 5.6], [hx + 3.6, hy - 2.6]], 2.7, 0.55);
  hl(cv, [[hx - 4.6, hy - 7.8], [hx - 3.6, hy - 5.2], [hx - 2.2, hy - 2.2]], 2.5, 0.55);
  hl(cv, [[hx + 4.2, hy - 8.0], [hx + 6.4, hy - 5.4], [hx + 7.8, hy - 2.6]], 2.4, 0.55);
  const sb = kind === 'long' ? 14.0 : 9.4;
  hl(cv, [[hx - 7.4, hy - 7.0], [hx - 8.8, hy - 4.2], [hx - 9.2, hy - 0.8], [hx - 8.8, hy + 4.6], [hx - 8.5, hy + sb]], 2.1, 0.55);
  hl(cv, [[hx + 7.6, hy - 7.0], [hx + 9.0, hy - 4.0], [hx + 9.4, hy - 0.4], [hx + 9.0, hy + 4.4], [hx + 8.7, hy + sb - 0.4]], 2.1, 0.55);
}

// Fringe for the side view (facing right); kind short | bob | long | spiky.
function bangsSide(cv, hx, hy, kind) {
  if (kind === 'spiky') {
    hl(cv, [[hx + 1.4, hy - 9.8], [hx + 6.0, hy - 5.8], [hx + 8.6, hy - 1.0], [hx + 9.2, hy + 1.6]], 2.5, 0.4);
    hl(cv, [[hx - 3.6, hy - 8.6], [hx + 1.6, hy - 4.8], [hx + 4.2, hy - 0.8], [hx + 5.0, hy + 1.6]], 2.3, 0.4);
    hl(cv, [[hx - 1.0, hy - 3.8], [hx + 0.8, hy + 1.6], [hx + 0.4, hy + 6.0]], 1.7, 0.45);
    return;
  }
  const r1 = kind === 'bob' ? 0.75 : 0.55;
  hl(cv, [[hx + 1.0, hy - 10.8], [hx + 6.0, hy - 7.6], [hx + 8.8, hy - 3.6]], 2.5, r1);
  hl(cv, [[hx - 2.4, hy - 9.0], [hx + 2.6, hy - 5.6], [hx + 5.2, hy - 2.2]], 2.3, r1);
  const sb = kind === 'long' ? 14.0 : 8.0;
  hl(cv, [[hx - 1.0, hy - 4.0], [hx + 0.4, hy + 2.0], [hx + 0.2, hy + sb]], 1.8, 0.55);
}

function spikesUp(cv, hx, hy, side) {
  const sp = side
    ? [[[hx - 6.0, hy - 11.0], [hx - 10.4, hy - 15.4]], [[hx - 0.6, hy - 13.2], [hx - 1.0, hy - 19.4]], [[hx + 4.6, hy - 12.4], [hx + 6.6, hy - 16.6]], [[hx - 8.8, hy - 6.0], [hx - 13.6, hy - 7.2]], [[hx - 8.2, hy + 1.4], [hx - 13.4, hy + 2.6]]]
    : [[[hx - 8.0, hy - 11.2], [hx - 10.8, hy - 16.2]], [[hx - 3.6, hy - 13.8], [hx - 3.4, hy - 19.6]], [[hx + 0.8, hy - 14.4], [hx + 2.8, hy - 20.2]], [[hx + 5.2, hy - 13.4], [hx + 8.8, hy - 17.8]], [[hx + 8.8, hy - 10.4], [hx + 13.2, hy - 12.8]], [[hx - 10.4, hy - 6.4], [hx - 13.4, hy - 7.6]], [[hx + 10.4, hy - 6.0], [hx + 13.4, hy - 6.6]]];
  for (const [a, b] of sp) hl(cv, [a, b], 2.7, 0.35, 0.6);
}

const hairPaint = (cx, cy, rx, ry) => (x, y) => { const c = tone(HT, ((cx - x) / rx) * 0.34 + ((cy - y) / ry) * 0.5); return [c[0], c[1], c[2], 1]; };

// Hair cap around the skull: top and sides only, so the face stays clear.
function hairCap(cv, hx, hy, side) {
  if (side) {
    const p = smooth([
      [hx + 6.8, hy - 11.6], [hx + 2.4, hy - 15.0], [hx - 3.2, hy - 14.4], [hx - 8.2, hy - 10.6], [hx - 11.0, hy - 4.6],
      [hx - 11.2, hy + 2.2], [hx - 9.0, hy + 8.4], [hx - 5.6, hy + 8.6], [hx - 2.8, hy + 4.2], [hx - 2.0, hy - 1.0],
      [hx + 1.6, hy - 4.4], [hx + 5.2, hy - 6.6],
    ], true, 5);
    poly(cv, p, hairPaint(hx - 1.0, hy - 5.0, 11.0, 10.0), { ink: HAIR.ink, inkW: 0.8 });
  } else {
    const pts = [];
    for (let i = 0; i <= 14; i++) { const th = (160 + 220 * (i / 14)) * Math.PI / 180; pts.push([hx + Math.cos(th) * 11.4, hy - 4.4 + Math.sin(th) * 10.8]); }
    pts.push([hx + 10.6, hy + 1.6], [hx + 8.8, hy - 2.6], [hx + 5.2, hy - 5.4], [hx + 0.8, hy - 6.4], [hx - 3.6, hy - 6.0], [hx - 7.8, hy - 3.8], [hx - 10.2, hy - 0.2]);
    poly(cv, smooth(pts, true, 3), hairPaint(hx - 2.0, hy - 5.0, 11.4, 10.8), { ink: HAIR.ink, inkW: 0.8 });
  }
}

function drawHair(cv, style, view, hx, hy) {
  const side = view === 'side', up = view === 'up', down = view === 'down';
  // base cap over the skull (the back view uses a full cap: no face to keep clear)
  if (up) hm(cv, hx, hy - 5.0, 11.2, 10.2);
  else hairCap(cv, hx, hy, side);
  hairHi(cv, hx - 3.0, hy - 10.4, 5.4, 1.6, -0.32);
  hairHi(cv, hx + 4.2, hy - 11.6, 2.4, 0.9, 0.25);

  if (style === 'long') {
    if (up) {
      hm(cv, hx, hy + 14.0, 11.8, 16.0);
      for (const [tx, ty] of [[-8.4, 28.6], [-3.0, 30.4], [2.8, 30.6], [8.4, 28.8]]) hl(cv, [[hx + tx * 0.86, hy + ty - 6.0], [hx + tx, hy + ty]], 3.0, 0.5, 0.56);
      for (const tx of [-6.0, -2.0, 2.0, 6.0]) stroke(cv, [[hx + tx * 0.5, hy - 9.0], [hx + tx * 0.9, hy + 6.0], [hx + tx, hy + 22.0]], 0.6, 0.4, flat(HAIR.dark, 0.5));
      hairHi(cv, hx - 2.6, hy + 3.6, 4.4, 1.3, 0.18);
    } else if (side) {
      hm(cv, hx - 6.6, hy + 13.5, 5.8, 15.2);
      hl(cv, [[hx - 8.0, hy + 21.0], [hx - 9.0, hy + 28.4]], 3.2, 0.6, 0.55);
      hl(cv, [[hx - 0.2, hy - 4.0], [hx + 1.0, hy + 5.0], [hx + 0.6, hy + 14.0], [hx - 0.8, hy + 21.0]], 2.4, 0.7);
      bangsSide(cv, hx, hy, 'long');
    } else if (down) {
      // long fall framing the face; the chin and chest stay clear
      hm(cv, hx - 8.6, hy + 16.0, 3.5, 12.5);
      hm(cv, hx + 8.6, hy + 16.0, 3.5, 12.5);
      hl(cv, [[hx - 8.4, hy + 12.0], [hx - 9.4, hy + 19.0], [hx - 8.6, hy + 26.4]], 2.6, 0.6, 0.56);
      hl(cv, [[hx + 8.4, hy + 12.0], [hx + 9.4, hy + 19.0], [hx + 8.6, hy + 26.2]], 2.6, 0.6, 0.56);
      bangs(cv, hx, hy, 'long');
    } else {
      hl(cv, [[hx - 9.4, hy + 22.0], [hx - 10.2, hy + 28.6]], 2.8, 0.5, 0.55);
      hl(cv, [[hx + 9.4, hy + 22.0], [hx + 10.4, hy + 28.2]], 2.8, 0.5, 0.55);
    }
  } else if (style === 'bob') {
    if (up) {
      hm(cv, hx, hy + 3.6, 11.2, 11.4); hm(cv, hx, hy + 9.8, 9.6, 5.2);
      for (const tx of [-6.4, 0.6, 6.8]) stroke(cv, [[hx + tx * 0.5, hy - 8.0], [hx + tx, hy + 10.0]], 0.6, 0.4, flat(HAIR.dark, 0.5));
    } else if (side) {
      hm(cv, hx - 3.2, hy + 2.0, 8.6, 10.2); hm(cv, hx - 7.6, hy + 5.0, 3.4, 7.4);
      bangsSide(cv, hx, hy, 'bob');
    } else {
      hm(cv, hx - 10.0, hy + 4.8, 3.3, 7.0); hm(cv, hx + 10.0, hy + 4.8, 3.3, 7.0);
      bangs(cv, hx, hy, 'bob');
    }
  } else if (style === 'pony') {
    if (up) {
      hm(cv, hx, hy - 0.4, 10.6, 10.2);
      ell(cv, hx, hy - 3.4, 2.6, 1.9, flat(HAIR.ink)); ell(cv, hx, hy - 3.6, 2.0, 1.2, flat(HAIR.deep));
      hl(cv, [[hx, hy - 2.4], [hx + 0.8, hy + 5.0], [hx - 0.4, hy + 13.0], [hx + 0.6, hy + 19.6]], 3.4, 0.7);
    } else if (side) {
      hm(cv, hx - 2.6, hy - 1.6, 8.8, 10.2);
      ell(cv, hx - 10.2, hy - 0.6, 2.2, 2.6, flat(HAIR.ink)); ell(cv, hx - 10.0, hy - 0.6, 1.6, 2.0, flat(HAIR.deep));
      hl(cv, [[hx - 10.8, hy + 0.4], [hx - 12.2, hy + 7.0], [hx - 11.2, hy + 13.6], [hx - 12.4, hy + 19.0]], 3.2, 0.7);
      bangsSide(cv, hx, hy, 'short');
    } else {
      hm(cv, hx + 11.4, hy + 2.6, 2.3, 5.6);
      ell(cv, hx + 10.4, hy - 2.6, 1.8, 1.9, flat(HAIR.ink)); ell(cv, hx + 10.4, hy - 2.6, 1.3, 1.3, flat(HAIR.deep));
      bangs(cv, hx, hy, 'short');
    }
  } else if (style === 'twin') {
    const ty = hy + 8.8;
    if (side) {
      hm(cv, hx - 3.0, hy - 1.6, 8.6, 10.2);
      ell(cv, hx - 9.6, hy + 0.8, 2.0, 2.0, flat(HAIR.ink)); ell(cv, hx - 9.6, hy + 0.8, 1.4, 1.4, flat(HAIR.deep));
      hm(cv, hx - 11.4, ty, 3.2, 8.4);
      hl(cv, [[hx - 9.0, hy + 2.0], [hx - 11.0, hy + 8.0], [hx - 11.6, hy + 15.6]], 2.5, 0.6, 0.55);
      bangsSide(cv, hx, hy, 'short');
    } else {
      if (up) hm(cv, hx, hy - 0.4, 10.6, 10.2);
      for (const s of [-1, 1]) {
        ell(cv, hx + s * 10.6, hy + 1.0, 2.2, 2.2, flat(HAIR.ink)); ell(cv, hx + s * 10.6, hy + 1.0, 1.5, 1.5, flat(HAIR.deep));
        hm(cv, hx + s * 12.2, ty, 3.0, 8.4);
        hl(cv, [[hx + s * 10.6, hy + 2.4], [hx + s * 12.2, hy + 8.4], [hx + s * 12.6, hy + 15.4]], 2.4, 0.6, 0.55);
      }
      if (down) bangs(cv, hx, hy, 'short');
      else for (const tx of [-5.4, 0.4, 6.0]) stroke(cv, [[hx + tx * 0.5, hy - 8.0], [hx + tx, hy + 7.0]], 0.6, 0.4, flat(HAIR.dark, 0.5));
    }
  } else if (style === 'spiky') {
    if (up) {
      hm(cv, hx, hy + 0.2, 10.6, 10.4);
      spikesUp(cv, hx, hy + 3.4, false);
    } else if (side) {
      hm(cv, hx - 2.8, hy - 1.8, 8.8, 10.2);
      spikesUp(cv, hx, hy, true);
      bangsSide(cv, hx, hy, 'spiky');
    } else {
      spikesUp(cv, hx, hy, false);
      bangs(cv, hx, hy, 'spiky');
    }
  } else { // short
    if (up) {
      hm(cv, hx, hy + 0.4, 10.6, 10.4);
      for (const tx of [-5.4, 0.4, 6.0]) stroke(cv, [[hx + tx * 0.5, hy - 8.6], [hx + tx, hy + 9.6]], 0.6, 0.4, flat(HAIR.dark, 0.5));
      hairHi(cv, hx - 2.4, hy - 4.6, 3.8, 1.2, -0.2);
    } else if (side) {
      hm(cv, hx - 2.8, hy - 1.8, 8.8, 10.4);
      hl(cv, [[hx - 6.4, hy - 7.6], [hx - 9.0, hy + 0.6], [hx - 7.8, hy + 8.2]], 2.3, 0.6);
      bangsSide(cv, hx, hy, 'short');
    } else {
      bangs(cv, hx, hy, 'short');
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
  const cv = canvas();
  const bob = P.bob, lean = P.lean;
  const hx = (view === 'side' ? HEAD_S.x : HEAD.x) + lean, hy = (view === 'side' ? HEAD_S.y : HEAD.y) + bob;
  if (view === 'side') {
    // far arm and leg first (darker), then the near leg, body, head and near arm
    drawArm(cv, [SHOULDER_S.far[0] + lean, SHOULDER_S.far[1] + bob], P.f, o, 0.72, { side: true, bend: -0.6, thumbSide: 1.6 });
    drawLeg(cv, HIPS.far, P.far, o, 0.72, true);
    drawLeg(cv, HIPS.near, P.near, o, 1, true);
    drawTorso(cv, view, o, P, girl);
    drawHead(cv, view, girl, hx, hy, cls);
    drawArm(cv, [SHOULDER_S.near[0] + lean, SHOULDER_S.near[1] + bob], P.m, o, 1, { side: true, bend: -1.0, thumbSide: -1.6 });
  } else {
    drawLeg(cv, HIPF.L, P.L, o, 1, false);
    drawLeg(cv, HIPF.R, P.R, o, 1, false);
    drawTorso(cv, view, o, P, girl);
    drawHead(cv, view, girl, hx, hy, cls);
    if (view === 'down') {
      // facing the camera: weapon hand is on screen left
      drawArm(cv, [SHOULDER_F.R[0] + lean, SHOULDER_F.R[1] + bob], P.o, o, 1, { bend: 1.1, thumbSide: -1.6 });
      drawArm(cv, [SHOULDER_F.L[0] + lean, SHOULDER_F.L[1] + bob], P.m, o, 1, { bend: -1.1, thumbSide: 1.6 });
    } else {
      // facing away: weapon hand is on screen right
      drawArm(cv, [SHOULDER_F.L[0] + lean, SHOULDER_F.L[1] + bob], P.o, o, 1, { bend: -1.1, thumbSide: -1.6 });
      drawArm(cv, [SHOULDER_F.R[0] + lean, SHOULDER_F.R[1] + bob], P.m, o, 1, { bend: 1.1, thumbSide: 1.6 });
    }
  }
  return finish(cv);
}

function renderHairFrame(style, view, fname) {
  const P = POSES[view][fname];
  const cv = canvas();
  const hx = (view === 'side' ? HEAD_S.x : HEAD.x) + P.lean, hy = (view === 'side' ? HEAD_S.y : HEAD.y) + P.bob;
  drawHair(cv, style, view, hx, hy);
  return finish(cv);
}

function sheetFrom(renderFrame) {
  const out = newSheet(FW * NFRAMES, FH * 3);
  const frames = [];
  for (let v = 0; v < 3; v++) {
    frames[v] = [];
    for (let f = 0; f < NFRAMES; f++) {
      const fr = renderFrame(VIEW_NAMES[v], FRAMES[f]);
      frames[v][f] = fr;
      for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
        const s = ((y * FW + x)) * 4, d = ((v * FH + y) * out.w + f * FW + x) * 4;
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

// Hand anchors and weapon angles for every frame, so the game can draw the weapon
// in the hand that moves with the pose.
export function buildManifest() {
  const hand = {}, off = {}, angle = {};
  for (const v of VIEW_NAMES) {
    hand[v] = []; angle[v] = [];
    if (v !== 'side') off[v] = [];
    for (const f of FRAMES) {
      const P = POSES[v][f];
      hand[v].push(P.m);
      angle[v].push(P.a);
      if (v !== 'side') off[v].push(P.o);
    }
  }
  // attack_steps are the attack-progress values where the next attack frame starts.
  return { frames: { idle: 0, walk: 1, attack: 5, cast: 9, attack_steps: [0.16, 0.40, 0.62] }, hand, off, angle };
}
