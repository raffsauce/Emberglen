// Pixel weapons for the hero. Drawn in a tiny ASCII canvas, trimmed, then outlined.
import { newImg, put } from './pixels.mjs';

const RGB = {
  W: [246, 250, 253], S: [205, 218, 231], M: [150, 169, 193], D: [92, 112, 140],
  Y: [255, 226, 130], G: [222, 166, 64], O: [150, 98, 40],
  L: [182, 130, 75], B: [138, 90, 52], N: [86, 56, 34],
  l: [160, 104, 66], g: [112, 72, 44], n: [72, 46, 32],
  C: [214, 247, 255], c: [112, 208, 238], e: [48, 136, 184],
  R: [236, 92, 86], r: [160, 52, 58],
};

function canvas(w, h) {
  const a = new Array(w * h).fill(null);
  return {
    w, h, a,
    set(x, y, ch) { if (x >= 0 && y >= 0 && x < w && y < h) a[y * w + x] = ch; },
    row(x0, y, s) { for (let i = 0; i < s.length; i++) if (s[i] !== '.') this.set(x0 + i, y, s[i]); },
  };
}

// Trim to the painted pixels, add 1px padding and a dark outline around the whole shape.
function finish(cv, outline = [36, 26, 38]) {
  let minx = cv.w, miny = cv.h, maxx = -1, maxy = -1;
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) if (cv.a[y * cv.w + x]) {
    if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
  }
  const w = maxx - minx + 3, h = maxy - miny + 3;
  const img = newImg(w, h);
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
    const ch = cv.a[y * cv.w + x];
    if (!ch) continue;
    const dx = x - minx + 1, dy = y - miny + 1;
    solid[dy * w + dx] = 1;
    put(img, dx, dy, RGB[ch]);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (solid[y * w + x]) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < w && ny < h && solid[ny * w + nx]) { near = true; break; }
    }
    if (near) put(img, x, y, outline);
  }
  return img;
}

export function makeSword() {
  const c = canvas(15, 40);
  const X = 7;
  for (let y = 1; y <= 23; y++) {
    let pts;
    if (y === 1) pts = [[0, 'W']];
    else if (y === 2) pts = [[-1, 'W'], [0, 'W'], [1, 'S']];
    else if (y === 3) pts = [[-2, 'W'], [-1, 'W'], [0, 'S'], [1, 'M']];
    else if (y >= 7 && y <= 9) pts = [[-2, 'W'], [-1, 'W'], [0, 'S'], [1, 'M'], [2, 'D']];
    else pts = [[-2, 'W'], [-1, 'S'], [0, 'S'], [1, 'M'], [2, 'D']];
    for (const [dx, ch] of pts) c.set(X + dx, y, ch);
  }
  c.row(X - 4, 24, 'YYYYYYYYY');
  c.row(X - 6, 25, 'YYGGGGCGGGGYY');
  c.row(X - 6, 26, 'OOGGGGcGGGGOO');
  const wrap = ['lgn', 'nlg', 'gnl'];
  for (let i = 0; i < 7; i++) c.row(X - 1, 27 + i, wrap[i % 3]);
  c.row(X - 1, 34, 'YGY');
  c.row(X - 2, 35, 'YGGGY');
  c.row(X - 1, 36, 'OGO');
  return finish(c);
}

export function makeStaff() {
  const c = canvas(16, 44);
  const X = 7;
  for (let y = 15; y <= 41; y++) { c.set(X - 1, y, 'L'); c.set(X, y, 'B'); c.set(X + 1, y, 'N'); }
  c.row(X - 1, 27, 'YGY');
  c.row(X - 1, 28, 'OGO');
  c.row(X - 3, 12, 'YYYYYYY');
  c.row(X - 2, 13, 'YGGGY');
  c.row(X - 1, 14, 'OGO');
  c.set(X + 3, 13, 'R'); c.set(X + 4, 14, 'R'); c.set(X + 4, 15, 'r'); c.set(X + 5, 16, 'r');
  c.set(X + 5, 14, 'R'); c.set(X + 5, 15, 'R'); c.set(X + 6, 16, 'r');
  const cy = 6.5, R = 6.0;
  for (let y = 0; y < 14; y++) for (let x = 0; x < 16; x++) {
    const dx = x - X, dy = y - cy, d = Math.hypot(dx, dy);
    if (Math.abs(d - R) > 0.72) continue;
    if (dy < -2.6 && Math.abs(dx) < 2.0) continue;
    const ch = dx + dy > 2.2 ? 'O' : (d > R ? 'Y' : 'G');
    c.set(x, y, ch);
  }
  for (let y = 0; y < 14; y++) for (let x = 0; x < 16; x++) {
    const dx = x - X, dy = y - cy, d = Math.hypot(dx, dy);
    if (d > 3.9) continue;
    let ch = 'c';
    if (d > 3.1) ch = 'e';
    else if (dx + dy < -3.0) ch = 'W';
    else if (dx + dy < -1.4) ch = 'C';
    c.set(x, y, ch);
  }
  return finish(c);
}

export function makeCrook() {
  const c = canvas(16, 46);
  const X = 7;
  for (let y = 15; y <= 43; y++) { c.set(X - 1, y, 'L'); c.set(X, y, 'B'); c.set(X + 1, y, 'N'); }
  c.row(X - 2, 15, 'YGGGY');
  c.row(X - 1, 16, 'OGO');
  c.row(X - 1, 31, 'YGY');
  c.row(X - 1, 32, 'OGO');
  const cy = 8.5, R = 5.8;
  for (let y = 0; y < 17; y++) for (let x = 0; x < 16; x++) {
    const dx = x - X, dy = y - cy, d = Math.hypot(dx, dy);
    if (Math.abs(d - R) > 0.85) continue;
    if (dy > 2.2 && dx > 0.6) continue;
    const ch = dx + dy < -2.6 ? 'L' : (dx + dy > 3.0 ? 'N' : 'B');
    c.set(x, y, ch);
  }
  c.set(X + 5, 12, 'C');
  c.row(X + 4, 13, 'CWc');
  c.row(X + 4, 14, 'cce');
  c.set(X + 5, 15, 'e');
  return finish(c);
}

export function makeDagger() {
  const c = canvas(11, 24);
  const X = 5;
  for (let y = 1; y <= 11; y++) {
    let pts;
    if (y === 1) pts = [[0, 'W']];
    else if (y === 2) pts = [[-1, 'W'], [0, 'W'], [1, 'S']];
    else if (y === 6) pts = [[-2, 'W'], [-1, 'W'], [0, 'S'], [1, 'M'], [2, 'D']];
    else pts = [[-2, 'W'], [-1, 'S'], [0, 'S'], [1, 'M'], [2, 'D']];
    for (const [dx, ch] of pts) c.set(X + dx, y, ch);
  }
  c.row(X - 3, 12, 'WWSSMMD');
  c.row(X - 4, 13, 'YYGGGGGYY');
  c.row(X - 4, 14, 'OGGGcGGGO');
  const wrap = ['lgn', 'nlg', 'gnl', 'lgn'];
  for (let i = 0; i < 4; i++) c.row(X - 1, 15 + i, wrap[i % 3]);
  c.row(X - 2, 19, 'YGGGY');
  c.row(X - 1, 20, 'OGO');
  return finish(c);
}

// Fraction of the weapon height, from the top, where the hand holds it.
export const GRIP = { sword: 0.79, staff: 0.75, crook: 0.75, daggers: 0.74 };

export function buildWeapons() {
  return { sword: makeSword(), staff: makeStaff(), crook: makeCrook(), daggers: makeDagger() };
}
