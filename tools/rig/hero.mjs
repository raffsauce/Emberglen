// Hero pixel rig. Parts are drawn on small layers, shaded from the top left,
// outlined, then stacked into frames.
import { newImg, layer, put, rect, ellipse, seg, autoShade, addOutline, composite, isOp, FW, FH } from './pixels.mjs';
import { OUT, SKIN, SKIN_SH, EYE, WHITE, MOUTH, BLUSH, HAIR, FRAMES, NFRAMES, OUTFITS, POSES, VIEW_NAMES, HIPF, HIPS, SHOULDER_F, SHOULDER_S } from './outfits.mjs';

const OH = 46; // last torso row
const dim = (c, m) => [Math.round(c[0] * m), Math.round(c[1] * m), Math.round(c[2] * m)];

// ------------------------------------------------------------------ legs
function legPart(hip, knee, foot, o, side) {
  const L = layer();
  const [kx, ky] = knee, [fx, fy] = foot;
  seg(L, hip[0], hip[1], kx, ky, 6.0, o.pants);
  ellipse(L, kx, ky, 3.0, 3.0, o.pants);
  seg(L, kx, ky, fx, fy, 5.4, o.pants);
  // boot: lower shin and the foot
  const bx = kx + (fx - kx) * 0.36, by = ky + (fy - ky) * 0.36;
  seg(L, bx, by, fx, fy, 5.8, o.boots);
  ellipse(L, bx, by, 3.1, 2.5, o.boots);
  if (side) ellipse(L, fx + 1.7, fy - 0.5, 4.0, 2.5, o.boots);
  else ellipse(L, fx, fy - 0.5, 3.3, 2.5, o.boots);
  autoShade(L);
  addOutline(L, OUT);
  return L;
}

// ------------------------------------------------------------------ arms
function armPart(sh, hand, o) {
  const L = layer();
  const dx = hand[0] - sh[0], dy = hand[1] - sh[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const sleeve = o.sleeves || o.cloth;
  const wx = hand[0] - ux * 2.2, wy = hand[1] - uy * 2.2;
  seg(L, sh[0], sh[1], wx, wy, 5.2, sleeve);
  if (o.cuffs) seg(L, wx - ux * 1.9, wy - uy * 1.9, wx, wy, 5.5, o.cuffs);
  ellipse(L, hand[0], hand[1], 2.8, 2.8, o.plate ? [152, 166, 188] : SKIN);
  autoShade(L);
  addOutline(L, OUT);
  return L;
}

// ------------------------------------------------------------------ torso
function torsoPart(view, o, hem, girl) {
  const L = layer();
  const side = view === 'side';
  const cx = side ? 15.3 : 15.5;
  const rows = (y) => {
    let hw = side ? 5.0 : 7.2;
    if (y === 27) hw -= 0.9;
    if (y >= 33 && y <= 39) hw -= side ? 0.5 : 0.8;
    if (y >= 41) hw += 0.4;
    if (girl && y >= 34 && y <= 40) hw -= 0.4;
    return hw;
  };
  const band = (y0, y1, col, inset = 0) => {
    for (let y = y0; y <= y1; y++) {
      const hw = rows(y) - inset;
      for (let x = Math.round(cx - hw); x <= Math.round(cx + hw); x++) put(L, x, y, col);
    }
  };

  // 1. skirt under the torso (robes and tunic hems)
  if (o.skirt) {
    const s = o.skirt;
    const sway = (y) => (y >= s.to - 3 ? hem * ((y - (s.to - 4)) / 4) : 0);
    for (let y = 39; y <= s.to; y++) {
      const t = Math.max(0, (y - 39) / (s.to - 39));
      let hw = (side ? 4.7 : 6.5) + t * (side ? s.flare * 0.72 : s.flare);
      if (y === s.to) hw -= 0.7;
      const cxs = cx + sway(y) + (side ? 0.2 : 0);
      const col = s.hemTrim && y >= s.to - 2 ? o.trim : o.cloth;
      for (let x = Math.round(cxs - hw); x <= Math.round(cxs + hw); x++) put(L, x, y, col);
    }
    if (s.hemTrim && !side) {
      for (let y = 43; y <= s.to - 3; y++) {
        const x = Math.round(cx + sway(y));
        put(L, x - 1, y, o.trimDark); put(L, x + 1, y, o.trimDark);
      }
    }
  }

  // 2. torso body (shirt under an open vest)
  band(27, OH, o.vestTo ? o.cloth2 : o.cloth);

  // 3. vest panels over the shirt
  if (o.vestTo) {
    for (let y = 27; y <= o.vestTo; y++) {
      const hw = rows(y);
      const xl = Math.round(cx - hw), xr = Math.round(cx + hw);
      for (let x = xl; x <= xr; x++) {
        if (side || o.buttons) { put(L, x, y, o.cloth); continue; }
        if (Math.abs(x - cx) >= 2.6) put(L, x, y, o.cloth);
      }
    }
    band(27, 28, o.cloth);
  }

  // 4. outfit details
  if (o.collarBand) band(27, 28, o.collarBand);
  if (o.vneck && !side) {
    rect(L, 14, 27, 17, 27, SKIN_SH); rect(L, 15, 28, 16, 28, SKIN_SH); put(L, 15, 29, SKIN_SH); put(L, 16, 29, SKIN_SH);
  }
  if (o.furCollar) {
    ellipse(L, cx, 29.2, side ? 5.4 : 7.6, 2.7, o.furCollar);
    put(L, cx - 5, 31, o.furCollar); put(L, cx + 5, 31, o.furCollar); put(L, cx, 32, o.furCollar);
  }
  if (o.plate) {
    rect(L, 15, 30, 15, 39, [206, 218, 234]);
    rect(L, 16, 30, 17, 39, [138, 152, 176]);
    band(34, 34, [122, 136, 162]);
    band(27, 28, o.trim);
    band(40, 41, o.trim);
  }
  if (o.quilt) {
    if (side) { for (let y = 29; y <= 40; y++) put(L, 14, y, o.trimDark); }
    else for (const dx of [-4, 0, 4]) for (let y = 29; y <= 40; y++) put(L, Math.round(cx + dx), y, o.trimDark);
  }
  if (o.tabard) {
    if (!side) {
      for (let y = 39; y <= o.tabardTo; y++) {
        const col = y >= o.tabardTo - 1 ? o.trim : o.tabard;
        for (let x = 13; x <= 18; x++) put(L, x, y, col);
      }
      if (view === 'down') { put(L, 15, 43, o.trim); put(L, 16, 43, o.trim); put(L, 15, 47, o.trim); put(L, 16, 47, o.trim); }
    }
  }
  if (o.pads) {
    if (side) ellipse(L, cx + 0.8, 29.8, 3.5, 3.2, o.cloth);
    else { ellipse(L, cx - 7.3, 29.6, 3.3, 3.0, o.cloth); ellipse(L, cx + 7.3, 29.6, 3.3, 3.0, o.cloth); }
  }
  if (o.sash) { band(38, 39, o.sash); band(40, 40, dim(o.sash, 0.78)); }
  if (o.belt) {
    band(41, 42, o.belt);
    if (o.buckle && view === 'down') { rect(L, 15, 41, 16, 42, o.trim); put(L, 15, 42, o.trimDark); put(L, 16, 42, o.trimDark); }
  }
  if (o.buttons && view !== 'up') {
    for (const y of [31, 34, 37]) { put(L, 15, y, o.trim); put(L, 16, y, o.trim); }
  }
  if (o.scarf) {
    band(27, 29, o.scarf);
    if (view !== 'up') for (let y = 30; y <= 36; y++) { put(L, 18, y, o.scarf); put(L, 19, y, dim(o.scarf, 0.85)); }
  }

  // 5. priest stole: two long strips that hang over the robe
  if (o.stole) {
    const to = (o.skirt ? o.skirt.to : 50) - 3;
    const strips = view === 'up' ? [13, 17] : [12, 17];
    for (let y = 29; y <= to; y++) {
      for (const sx of strips) {
        if (side && sx === 12) continue;
        put(L, sx, y, o.cloth2); put(L, sx + 1, y, y >= to - 1 ? o.trim : o.cloth2);
      }
    }
  }

  autoShade(L);
  addOutline(L, OUT);
  return L;
}

// ------------------------------------------------------------------ head
function headPart(view, girl) {
  const L = layer();
  // neck first, the head covers its top
  rect(L, 13, 24, 18, 28, SKIN_SH);
  if (view === 'side') {
    ellipse(L, 15.0, 15.5, 9.6, 10.4, SKIN);
    // ear
    ellipse(L, 11.6, 17.0, 2.0, 2.6, SKIN); put(L, 12, 17, SKIN_SH); put(L, 12, 18, SKIN_SH);
    // nose
    put(L, 25, 17, SKIN); put(L, 25, 18, SKIN); put(L, 25, 19, SKIN_SH);
    // eye and brow
    rect(L, 19, 15, 20, 18, EYE); put(L, 19, 15, WHITE); put(L, 19, 16, WHITE);
    rect(L, 18, 13, 21, 13, SKIN_SH);
    put(L, 22, 21, MOUTH); put(L, 18, 20, BLUSH);
    if (girl) { put(L, 21, 14, EYE); put(L, 21, 13, EYE); put(L, 22, 15, EYE); }
  } else {
    ellipse(L, 15.5, 15.5, 10.2, 10.6, SKIN);
    ellipse(L, 5.2, 16.2, 1.8, 2.6, SKIN); ellipse(L, 25.8, 16.2, 1.8, 2.6, SKIN);
    if (view === 'down') {
      rect(L, 10, 15, 11, 18, EYE); put(L, 10, 15, WHITE); put(L, 10, 16, WHITE);
      rect(L, 20, 15, 21, 18, EYE); put(L, 20, 15, WHITE); put(L, 20, 16, WHITE);
      rect(L, 9, 13, 11, 13, SKIN_SH); rect(L, 20, 13, 22, 13, SKIN_SH);
      rect(L, 15, 21, 16, 21, MOUTH);
      put(L, 8, 19, BLUSH); put(L, 8, 20, BLUSH); put(L, 23, 19, BLUSH); put(L, 23, 20, BLUSH);
      if (girl) { put(L, 9, 14, EYE); put(L, 9, 15, EYE); put(L, 22, 14, EYE); put(L, 22, 15, EYE); }
    } else {
      // back of the head: ears only, hair covers the rest
      put(L, 5, 17, SKIN_SH); put(L, 5, 18, SKIN_SH); put(L, 26, 17, SKIN_SH); put(L, 26, 18, SKIN_SH);
    }
  }
  autoShade(L);
  addOutline(L, OUT);
  return L;
}

// ------------------------------------------------------------------ hair
// Hair is drawn in grey values (see HAIR) and tinted by the hair colour in game.
const HAIR_STYLES = ['short', 'bob', 'long', 'pony', 'twin', 'spiky'];

// Last hair row across the forehead (front view, x = 8..23; side view, x = 12..24).
const FRONT_FRINGE = {
  short: [13, 14, 12, 13, 15, 13, 12, 14, 15, 13, 12, 13, 15, 13, 13, 13],
  bob:   [14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14],
  long:  [14, 14, 14, 14, 14, 14, 14, 15, 15, 14, 14, 14, 14, 14, 14, 14],
  pony:  [13, 14, 12, 13, 15, 13, 12, 14, 15, 13, 12, 13, 15, 13, 13, 13],
  twin:  [14, 13, 14, 13, 14, 14, 13, 14, 14, 13, 14, 14, 13, 14, 13, 14],
  spiky: [15, 11, 14, 12, 15, 11, 14, 13, 15, 11, 14, 12, 15, 13, 11, 15],
};
const SIDE_FRINGE = {
  short: [16, 15, 14, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12],
  bob:   [16, 15, 14, 13, 13, 12, 12, 12, 12, 12, 12, 12, 12],
  long:  [16, 15, 14, 13, 13, 12, 12, 12, 12, 12, 12, 13, 14],
  pony:  [16, 15, 14, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12],
  twin:  [16, 15, 14, 13, 13, 13, 12, 12, 12, 12, 12, 13, 13],
  spiky: [16, 14, 12, 14, 12, 11, 13, 12, 12, 13, 11, 12, 13],
};

function dome(L, cx, cy, rx, ry, fringe) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    const dx = (x - cx) / rx, dy = (y - cy) / ry;
    if (dx * dx + dy * dy > 1.0) continue;
    if (fringe && fringe(x, y)) continue;
    put(L, x, y, HAIR.bd);
  }
}
function hiBlob(L, cx, cy, rx, ry) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    const dx = (x - cx) / rx, dy = (y - cy) / ry;
    if (dx * dx + dy * dy <= 1.0 && isOp(L, x, y)) put(L, x, y, HAIR.hi);
  }
}
function hairFinish(L) {
  const src = new Uint8ClampedArray(L.data);
  const op = (x, y) => x >= 0 && y >= 0 && x < FW && y < FH && src[(y * FW + x) * 4 + 3] > 128;
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    if (!op(x, y)) continue;
    if (!op(x + 1, y) || !op(x, y + 1)) put(L, x, y, HAIR.sh);
  }
  addOutline(L, HAIR.out);
  return L;
}

function hairPart(style, view) {
  const L = layer();
  const side = view === 'side';
  const up = view === 'up';
  const cx = side ? 14.6 : 15.5;
  // 1. cap with the fringe cut out (no cut in the back view)
  const fringe = up ? null : side
    ? (x, y) => x >= 12 && x <= 24 && y > SIDE_FRINGE[style][x - 12]
    : (x, y) => x >= 8 && x <= 23 && y > FRONT_FRINGE[style][x - 8];
  dome(L, cx, 13.0, side ? 10.6 : 11.0, 9.6, fringe);

  // 2. back and side masses, tails and spikes
  if (style === 'short' || style === 'pony' || style === 'spiky') {
    if (up) dome(L, 15.5, 15.0, 10.5, 7.5);
    if (side) dome(L, 10.2, 16.6, 5.6, 5.2);
    if (!side) {
      ellipse(L, 11.0, 4.8, 2.6, 1.9, HAIR.bd); ellipse(L, 19.0, 4.6, 2.4, 1.9, HAIR.bd); ellipse(L, 15.5, 4.4, 1.8, 1.9, HAIR.bd);
    } else {
      ellipse(L, 10.6, 5.0, 2.4, 1.9, HAIR.bd); ellipse(L, 17.0, 4.6, 2.2, 1.8, HAIR.bd);
    }
  }
  if (style === 'bob') {
    if (up) ellipse(L, 15.5, 16.5, 10.5, 8.2, HAIR.bd);
    else if (side) ellipse(L, 9.8, 17.5, 5.4, 6.6, HAIR.bd);
    else { ellipse(L, 6.0, 18.0, 3.0, 6.0, HAIR.bd); ellipse(L, 25.0, 18.0, 3.0, 6.0, HAIR.bd); }
  }
  if (style === 'long') {
    if (up) {
      ellipse(L, 15.5, 28.0, 10.8, 15.5, HAIR.bd);
      ellipse(L, 9.5, 42.0, 2.8, 2.8, HAIR.bd); ellipse(L, 15.5, 43.4, 3.0, 2.6, HAIR.bd); ellipse(L, 21.5, 42.0, 2.8, 2.8, HAIR.bd);
    } else if (side) {
      ellipse(L, 9.0, 28.0, 5.8, 15.5, HAIR.bd);
      ellipse(L, 8.0, 42.5, 3.0, 2.6, HAIR.bd); ellipse(L, 11.6, 42.0, 2.6, 2.4, HAIR.bd);
    } else {
      ellipse(L, 6.0, 29.0, 3.6, 13.0, HAIR.bd); ellipse(L, 25.0, 29.0, 3.6, 13.0, HAIR.bd);
      ellipse(L, 5.8, 41.0, 3.0, 2.4, HAIR.bd); ellipse(L, 25.2, 41.0, 3.0, 2.4, HAIR.bd);
    }
  }
  if (style === 'pony') {
    if (up) {
      rect(L, 13, 10, 18, 11, HAIR.sh);
      ellipse(L, 15.5, 19.0, 3.4, 10.5, HAIR.bd); ellipse(L, 14.6, 29.0, 2.8, 2.6, HAIR.bd);
    } else if (side) {
      rect(L, 8, 10, 10, 11, HAIR.sh);
      ellipse(L, 5.8, 19.5, 3.2, 9.5, HAIR.bd); ellipse(L, 5.2, 28.5, 2.4, 2.4, HAIR.bd);
    } else {
      ellipse(L, 26.4, 14.5, 2.4, 5.6, HAIR.bd); ellipse(L, 27.0, 20.5, 2.0, 2.2, HAIR.bd);
    }
  }
  if (style === 'twin') {
    if (up) ellipse(L, 15.5, 16.5, 10.5, 8.0, HAIR.bd);
    if (!side) {
      ellipse(L, 4.6, 20.0, 3.0, 8.2, HAIR.bd); ellipse(L, 26.4, 20.0, 3.0, 8.2, HAIR.bd);
      ellipse(L, 4.4, 27.8, 2.6, 2.4, HAIR.bd); ellipse(L, 26.6, 27.8, 2.6, 2.4, HAIR.bd);
      rect(L, 5, 11, 8, 12, HAIR.sh); rect(L, 23, 11, 26, 12, HAIR.sh);
    } else {
      rect(L, 6, 11, 9, 12, HAIR.sh);
      ellipse(L, 6.2, 19.5, 3.2, 8.4, HAIR.bd); ellipse(L, 5.6, 27.6, 2.6, 2.4, HAIR.bd);
    }
  }
  if (style === 'spiky') {
    if (!side) {
      ellipse(L, 8.0, 5.0, 1.9, 2.2, HAIR.bd); ellipse(L, 12.0, 4.8, 1.9, 2.2, HAIR.bd); ellipse(L, 15.8, 4.9, 2.0, 2.2, HAIR.bd);
      ellipse(L, 19.6, 4.9, 1.9, 2.2, HAIR.bd); ellipse(L, 23.2, 5.4, 1.9, 2.0, HAIR.bd);
    } else {
      ellipse(L, 4.8, 11.0, 2.0, 1.7, HAIR.bd); ellipse(L, 4.6, 15.8, 2.0, 1.7, HAIR.bd);
      ellipse(L, 9.5, 5.0, 1.9, 2.2, HAIR.bd); ellipse(L, 13.5, 4.8, 2.0, 2.2, HAIR.bd); ellipse(L, 17.5, 5.2, 1.9, 2.0, HAIR.bd);
    }
  }

  // 3. light streak on the top left
  hiBlob(L, cx - 4.0, 8.2, 3.4, 1.3); hiBlob(L, cx + 2.4, 5.6, 2.6, 1.0); hiBlob(L, cx + 6.4, 9.6, 1.3, 0.9);
  // 4. shadow rim and outline
  return hairFinish(L);
}

// ------------------------------------------------------------------ frames and sheets

function shPos(base, P) { return [base[0] + P.lean, base[1] + P.bob]; }

function renderBodyFrame(outfitKey, view, fname, opts) {
  const o = OUTFITS[outfitKey];
  const P = POSES[view][fname];
  const dst = layer();
  const girl = !!opts.girl;
  if (view === 'side') {
    composite(dst, armPart(shPos(SHOULDER_S.far, P), P.f, o), 0, 0, 0.72);
    composite(dst, legPart(HIPS.far, P.far[0], P.far[1], o, true), 0, 0, 0.70);
    composite(dst, legPart(HIPS.near, P.near[0], P.near[1], o, true), 0, 0, 1);
    composite(dst, torsoPart(view, o, P.hem, girl), P.lean, P.bob);
    composite(dst, headPart(view, girl), P.lean, P.bob);
    composite(dst, armPart(shPos(SHOULDER_S.near, P), P.m, o), 0, 0, 1);
  } else {
    composite(dst, legPart(HIPF.L, P.L[0], P.L[1], o, false), 0, 0, 1);
    composite(dst, legPart(HIPF.R, P.R[0], P.R[1], o, false), 0, 0, 1);
    composite(dst, torsoPart(view, o, P.hem, girl), P.lean, P.bob);
    composite(dst, headPart(view, girl), P.lean, P.bob);
    if (view === 'down') {
      composite(dst, armPart(shPos(SHOULDER_F.L, P), P.o, o), 0, 0, 1);
      composite(dst, armPart(shPos(SHOULDER_F.R, P), P.m, o), 0, 0, 1);
    } else {
      composite(dst, armPart(shPos(SHOULDER_F.R, P), P.o, o), 0, 0, 1);
      composite(dst, armPart(shPos(SHOULDER_F.L, P), P.m, o), 0, 0, 1);
    }
  }
  return dst;
}

function renderHairFrame(style, view, fname) {
  const P = POSES[view][fname];
  const dst = layer();
  composite(dst, hairPart(style, view), P.lean, P.bob);
  return dst;
}

// Returns the sheet image and the single frames (for the build checks).
function sheetFrom(renderFrame) {
  const out = newImg(FW * NFRAMES, FH * 3);
  const frames = [];
  for (let v = 0; v < 3; v++) { frames[v] = []; for (let f = 0; f < NFRAMES; f++) {
    const fr = renderFrame(VIEW_NAMES[v], FRAMES[f]);
    frames[v][f] = fr;
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      const s = (y * FW + x) * 4, d = ((v * FH + y) * out.w + f * FW + x) * 4;
      out.data[d] = fr.data[s]; out.data[d + 1] = fr.data[s + 1]; out.data[d + 2] = fr.data[s + 2]; out.data[d + 3] = fr.data[s + 3];
    }
  } }
  return { img: out, frames };
}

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

export function buildBodySheets() {
  return BODY_SHEETS.map((b) => ({ name: b.name, ...sheetFrom((v, f) => renderBodyFrame(b.outfit, v, f, { girl: b.girl })) }));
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
