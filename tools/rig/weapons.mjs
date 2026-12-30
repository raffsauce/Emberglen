// Pixel weapons for the hero. Drawn in a tiny ASCII canvas, trimmed, then outlined.
// Each maker also returns the grip point (fraction of the height from the top)
// so the hand always lands on the handle.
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
// gripY (canvas row) becomes the grip fraction returned to the caller.
function finish(cv, gripY, outline = [34, 24, 36]) {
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
  return { img, grip: (gripY - miny + 1.5) / h };
}

// Straight sword: slim blade, curved gold guard, short wrapped grip.
export function makeSword() {
  const c = canvas(13, 36);
  const X = 6;
  c.set(X, 1, 'W');
  c.row(X - 1, 2, 'WWS');
  for (let y = 3; y <= 19; y++) {
    if (y === 3) { c.row(X - 1, y, 'WWSM'); continue; }
    const hi = (y >= 6 && y <= 9) ? 'W' : 'S';
    c.set(X - 1, y, 'W'); c.set(X, y, hi); c.set(X + 1, y, 'M'); c.set(X + 2, y, 'D');
  }
  c.row(X - 4, 20, 'YYYYYYYYY');
  c.row(X - 5, 21, 'YYGGGCGGGYY');
  c.row(X - 4, 22, 'OOGGGcGGGOO');
  const wrap = ['lgn', 'nlg', 'gnl'];
  for (let i = 0; i < 5; i++) c.row(X - 1, 23 + i, wrap[i % 3]);
  c.row(X - 1, 28, 'YGY');
  c.row(X - 2, 29, 'YGGGY');
  c.row(X - 1, 30, 'OGO');
  return finish(c, 25);
}

// Orb staff: small glowing orb in a gold cradle, slim shaft, red ribbon.
export function makeStaff() {
  const c = canvas(13, 42);
  const X = 6;
  const cy = 6.0, R = 5.0;
  for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) {
    const dx = x - X, dy = y - cy, d = Math.hypot(dx, dy);
    if (Math.abs(d - R) > 0.7) continue;
    if (dy < -2.4 && Math.abs(dx) < 2.2) continue; // open top shows the orb
    const ch = dx + dy > 1.6 ? 'O' : (d > R ? 'Y' : 'G');
    c.set(x, y, ch);
  }
  for (let y = 0; y < 12; y++) for (let x = 0; x < 13; x++) {
    const dx = x - X, dy = y - cy, d = Math.hypot(dx, dy);
    if (d > 3.15) continue;
    let ch = 'c';
    if (d > 2.45) ch = 'e';
    else if (dx + dy < -2.2) ch = 'W';
    else if (dx + dy < -1.0) ch = 'C';
    c.set(x, y, ch);
  }
  c.row(X - 2, 11, 'YGGGY');
  c.row(X - 1, 12, 'OGO');
  c.set(X + 4, 11, 'R'); c.set(X + 4, 12, 'R'); c.set(X + 5, 13, 'r'); c.set(X + 5, 14, 'r');
  for (let y = 13; y <= 35; y++) { c.set(X - 1, y, 'L'); c.set(X, y, 'B'); c.set(X + 1, y, 'N'); }
  c.row(X - 1, 25, 'YGY');
  c.row(X - 1, 26, 'OGO');
  c.row(X - 1, 36, 'OGO');
  return finish(c, 29);
}

// Shepherd's crook: wooden curl open at the lower right, blue charm, slim shaft.
export function makeCrook() {
  const c = canvas(13, 44);
  const X = 6;
  const cy = 8.5, R = 4.7;
  for (let y = 0; y < 15; y++) for (let x = 0; x < 13; x++) {
    const dx = x - X, dy = y - cy, d = Math.hypot(dx, dy);
    if (Math.abs(d - R) > 0.8) continue;
    if (dy > 1.6 && dx > 0.5) continue; // the hook opens here
    const ch = dx + dy < -2.2 ? 'L' : (dx + dy > 2.4 ? 'N' : 'B');
    c.set(x, y, ch);
  }
  c.set(X + 3, 11, 'C');
  c.row(X + 2, 12, 'CWc');
  c.row(X + 2, 13, 'cce');
  c.set(X + 3, 14, 'e');
  c.row(X - 2, 14, 'YGGGY');
  c.row(X - 1, 15, 'OGO');
  for (let y = 15; y <= 39; y++) { c.set(X - 1, y, 'L'); c.set(X, y, 'B'); c.set(X + 1, y, 'N'); }
  c.row(X - 1, 30, 'YGY');
  c.row(X - 1, 31, 'OGO');
  c.row(X - 1, 40, 'OGO');
  return finish(c, 33);
}

// Short dagger: slim blade, small guard, wrapped grip.
export function makeDagger() {
  const c = canvas(9, 22);
  const X = 4;
  c.set(X, 1, 'W');
  c.row(X - 1, 2, 'WWS');
  for (let y = 3; y <= 10; y++) { c.set(X - 1, y, 'W'); c.set(X, y, y === 5 || y === 6 ? 'W' : 'S'); c.set(X + 1, y, 'M'); c.set(X + 2, y, 'D'); }
  c.row(X - 3, 11, 'YYYYYYY');
  c.row(X - 3, 12, 'OGGcGGO');
  const wrap = ['lgn', 'nlg', 'gnl', 'lgn'];
  for (let i = 0; i < 4; i++) c.row(X - 1, 13 + i, wrap[i % 3]);
  c.row(X - 1, 17, 'YGY');
  c.row(X - 2, 18, 'YGGGY');
  c.row(X - 1, 19, 'OGO');
  return finish(c, 15);
}

export function buildWeapons() {
  return { sword: makeSword(), staff: makeStaff(), crook: makeCrook(), daggers: makeDagger() };
}
