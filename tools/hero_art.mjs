// Builds the hero sheets and pixel weapons for Emberglen.
//
// Source sheets: tools/hero_src/*.png (3 views of 32x65: down, side, up).
// Output: godot/assets/px/heroes/<name>.png (5 frames of 32x65 per view, 160x195)
//         and godot/px_anim.gd (hand anchors, grip points, attack swing angles).
//
// Walk frames: 0 = idle, 1 = step left, 2 = passing, 3 = step right, 4 = passing.
// Run: node tools/hero_art.mjs
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'tools', 'hero_src');
const OUT = path.join(ROOT, 'godot', 'assets', 'px', 'heroes');
const FW = 32, FH = 65, FRAMES = 5, VIEWS = 3;

// ---------------------------------------------------------------- PNG helpers

function decodePNG(file) {
  const b = readFileSync(file);
  let p = 8, w = 0, h = 0, ct = 6;
  const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p);
    const type = b.toString('ascii', p + 4, p + 8);
    const d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; }
    else if (type === 'IDAT') idat.push(d);
    p += 12 + len;
  }
  const bpp = ct === 2 ? 3 : ct === 6 ? 4 : ct === 0 ? 1 : 4;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const px = Buffer.alloc(stride * h);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, up = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? up : c); }
      cur[x] = v & 255;
    }
    cur.copy(px, y * stride);
    prev = cur;
  }
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    if (bpp === 4) { data[i * 4] = px[i * 4]; data[i * 4 + 1] = px[i * 4 + 1]; data[i * 4 + 2] = px[i * 4 + 2]; data[i * 4 + 3] = px[i * 4 + 3]; }
    else if (bpp === 3) { data[i * 4] = px[i * 3]; data[i * 4 + 1] = px[i * 3 + 1]; data[i * 4 + 2] = px[i * 3 + 2]; data[i * 4 + 3] = 255; }
    else { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = px[i]; data[i * 4 + 3] = 255; }
  }
  return { w, h, data };
}

function encodePNG(img) {
  const { w, h, data } = img;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    raw.set(data.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  const crcT = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function newImg(w, h) { return { w, h, data: new Uint8Array(w * h * 4) }; }
function cloneImg(img) { return { w: img.w, h: img.h, data: new Uint8Array(img.data) }; }

// Opaque colour at (x, y) as [r,g,b], or null.
function colAt(img, x, y) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return null;
  const o = (y * img.w + x) * 4;
  if (img.data[o + 3] < 128) return null;
  return [img.data[o], img.data[o + 1], img.data[o + 2]];
}
function putPx(img, x, y, rgb, mul = 1, a = 255) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const o = (y * img.w + x) * 4;
  img.data[o] = Math.min(255, Math.round(rgb[0] * mul));
  img.data[o + 1] = Math.min(255, Math.round(rgb[1] * mul));
  img.data[o + 2] = Math.min(255, Math.round(rgb[2] * mul));
  img.data[o + 3] = a;
}
function clearPx(img, x, y) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  img.data[(y * img.w + x) * 4 + 3] = 0;
}

// ---------------------------------------------------------------- walk sheets

// One 32x65 view cut from a 96x65 source sheet.
function viewCell(sheet, v) {
  const cell = newImg(FW, FH);
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const so = (y * sheet.w + v * FW + x) * 4, d = (y * FW + x) * 4;
    cell.data[d] = sheet.data[so]; cell.data[d + 1] = sheet.data[so + 1];
    cell.data[d + 2] = sheet.data[so + 2]; cell.data[d + 3] = sheet.data[so + 3];
  }
  return cell;
}

// Passing frame: the body moves up one pixel, the bottom row of the body stays
// so the waist never opens a gap over the legs.
function bobCell(base, hip) {
  const out = cloneImg(base);
  for (let y = 0; y < hip; y++) for (let x = 0; x < FW; x++) {
    const sy = y <= hip - 3 ? y + 1 : hip - 1;
    const c = colAt(base, x, sy);
    if (c) putPx(out, x, y, c); else clearPx(out, x, y);
  }
  return out;
}

// Front or back view (down/up): one leg lifts and tucks in while the other stays planted.
// Everything from the hip row down is leg pixels (the hip row is chosen per sheet, see FRONT_HIP).
// A lifted leg is drawn under the body: pixels that would rise above the hip row are dropped.
function frontStepCell(base, hip, stepLeft, lift, tuck) {
  const out = cloneImg(base);
  for (let y = hip; y < FH; y++) for (let x = 0; x < FW; x++) clearPx(out, x, y);
  const drawLeg = (left, dx, dy) => {
    for (let y = hip; y < FH; y++) for (let x = 0; x < FW; x++) {
      if ((x < 16) !== left) continue;
      const c = colAt(base, x, y);
      if (!c) continue;
      const ty = y + dy;
      if (ty < hip) continue;
      putPx(out, x + dx, ty, c);
    }
  };
  if (stepLeft) {
    drawLeg(false, 0, 0);
    drawLeg(true, tuck, -lift);
  } else {
    drawLeg(true, 0, 0);
    drawLeg(false, -tuck, -lift);
  }
  return out;
}

// Side view with trousers: two legs, one copied and shaded darker as the far leg.
// Each leg is sheared around the hip so the foot swings forward or back.
// Side view with trousers: the leg block (rows hip..64) is drawn twice, sheared around the hip.
// One leg reaches forward, the other reaches back. The far leg is tinted darker
// so the two legs stay readable where they overlap.
function sideLegsCell(base, hip, shearFar, shearNear, farMul) {
  const out = cloneImg(base);
  for (let y = hip; y < FH; y++) for (let x = 0; x < FW; x++) clearPx(out, x, y);
  const span = FH - 1 - hip;
  const leg = (amp, mul) => {
    for (let y = hip; y < FH; y++) {
      const dx = Math.round(amp * (y - hip) / span);
      for (let x = 0; x < FW; x++) {
        const c = colAt(base, x, y);
        if (c && x + dx >= 0 && x + dx < FW) putPx(out, x + dx, y, c, mul);
      }
    }
  };
  leg(shearFar, farMul);
  leg(shearNear, 1.0);
  return out;
}

// Side view with a robe: the hem swings forward and back below the hip.
function sideHemCell(base, hip, amp) {
  const out = cloneImg(base);
  for (let y = hip; y < FH; y++) for (let x = 0; x < FW; x++) clearPx(out, x, y);
  const span = FH - 1 - hip;
  for (let y = hip; y < FH; y++) {
    const dx = Math.round(amp * (y - hip) / span);
    for (let x = 0; x < FW; x++) {
      const c = colAt(base, x, y);
      if (c && x + dx >= 0 && x + dx < FW) putPx(out, x + dx, y, c);
    }
  }
  return out;
}

// First row where the two feet split apart under a robe (gap at x = 15 and 16).
function bootRow(base) {
  for (let y = 54; y <= 64; y++) {
    if (colAt(base, 15, y) || colAt(base, 16, y)) continue;
    let l = false, r = false, hem = false;
    for (let x = 6; x <= 14; x++) if (colAt(base, x, y)) l = true;
    for (let x = 17; x <= 26; x++) if (colAt(base, x, y)) r = true;
    for (let x = 8; x <= 24; x++) if (colAt(base, x, y - 1)) hem = true;
    if (l && r && hem) return y;
  }
  return 60;
}

function wholeUpCell(base) {
  const out = newImg(FW, FH);
  for (let y = 0; y < FH - 1; y++) for (let x = 0; x < FW; x++) {
    const c = colAt(base, x, y + 1);
    if (c) putPx(out, x, y, c);
  }
  return out;
}

// Where the leg block starts under the clothes, per sheet, for the front (down) and back (up) views.
// armor_jerkin has a long coat and armor_fur a fur hem that reach lower than the usual waist.
const FRONT_HIP = {
  armor_jerkin: { down: 55, up: 55 },
  armor_fur: { down: 54, up: 55 },
};

// Every step or sway frame must keep the body above the hip cut exactly as in the base sheet.
function bodyUnchanged(frame, base, hip) {
  for (let y = 0; y < hip; y++) for (let x = 0; x < FW; x++) {
    const o = (y * FW + x) * 4;
    if (frame.data[o + 3] !== base.data[o + 3]) return false;
    if (frame.data[o + 3] > 0 && (frame.data[o] !== base.data[o] || frame.data[o + 1] !== base.data[o + 1] || frame.data[o + 2] !== base.data[o + 2])) return false;
  }
  return true;
}

const problems = [];

function buildSheet(name, sheet) {
  const isHair = name.startsWith('hair_');
  const isRobe = name === 'armor_robe' || name.startsWith('body_mage_') || name.startsWith('body_priest_');
  const out = newImg(FW * FRAMES, FH * VIEWS);
  for (let v = 0; v < VIEWS; v++) {
    const base = viewCell(sheet, v);
    let frames;
    let cut = 0;
    if (isHair) {
      const up = wholeUpCell(base);
      frames = [base, base, up, base, up];
    } else if (v === 1) {
      if (isRobe) {
        cut = 58;
        frames = [base, sideHemCell(base, cut, 3.0), bobCell(base, cut), sideHemCell(base, cut, -3.0), bobCell(base, cut)];
      } else {
        cut = 53;
        // The hand must stay above the hip cut in the side view.
        let hand = 0;
        for (let y = cut; y <= cut + 4; y++) for (let x = 0; x < FW; x++) {
          const c = colAt(base, x, y);
          if (c && c[0] > 170 && c[1] > 110 && c[1] < 200 && c[2] > 70 && c[2] < 170 && c[0] - c[2] > 45 && c[0] >= c[1]) hand++;
        }
        if (hand > 0) problems.push(name + ' side view has ' + hand + ' skin pixels below row ' + cut);
        frames = [base, sideLegsCell(base, cut, -5.5, 5.5, 0.72), bobCell(base, cut), sideLegsCell(base, cut, 5.5, -5.5, 0.72), bobCell(base, cut)];
      }
    } else if (isRobe) {
      cut = bootRow(base);
      const lift = (FH - cut) >= 5 ? 2 : 1;
      const tuck = lift >= 2 ? 2 : 1;
      frames = [base, frontStepCell(base, cut, true, lift, tuck), bobCell(base, cut), frontStepCell(base, cut, false, lift, tuck), bobCell(base, cut)];
    } else {
      cut = v === 0 ? (FRONT_HIP[name]?.down ?? 50) : (FRONT_HIP[name]?.up ?? 50);
      frames = [base, frontStepCell(base, cut, true, 3, 2), bobCell(base, cut), frontStepCell(base, cut, false, 3, 2), bobCell(base, cut)];
    }
    if (cut > 0) {
      for (const f of [1, 3]) {
        if (!bodyUnchanged(frames[f], base, cut)) problems.push(name + ' view ' + v + ' frame ' + f + ' changed body pixels above row ' + cut);
      }
    }
    for (let f = 0; f < FRAMES; f++) {
      for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
        const s = (y * FW + x) * 4, d = ((v * FH + y) * out.w + f * FW + x) * 4;
        out.data[d] = frames[f].data[s]; out.data[d + 1] = frames[f].data[s + 1];
        out.data[d + 2] = frames[f].data[s + 2]; out.data[d + 3] = frames[f].data[s + 3];
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- pixel weapons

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
    putPx(img, dx, dy, RGB[ch]);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (solid[y * w + x]) continue;
    const near = (x > 0 && solid[y * w + x - 1]) || (x < w - 1 && solid[y * w + x + 1]) || (y > 0 && solid[(y - 1) * w + x]) || (y < h - 1 && solid[(y + 1) * w + x]);
    const diag = (x > 0 && y > 0 && solid[(y - 1) * w + x - 1]) || (x < w - 1 && y > 0 && solid[(y - 1) * w + x + 1]) || (x > 0 && y < h - 1 && solid[(y + 1) * w + x - 1]) || (x < w - 1 && y < h - 1 && solid[(y + 1) * w + x + 1]);
    if (near || diag) putPx(img, x, y, outline);
  }
  return img;
}

function makeSword() {
  const c = canvas(15, 40);
  const X = 7;
  // Blade rows 1..23.
  for (let y = 1; y <= 23; y++) {
    let pts;
    if (y === 1) pts = [[0, 'W']];
    else if (y === 2) pts = [[-1, 'W'], [0, 'W'], [1, 'S']];
    else if (y === 3) pts = [[-2, 'W'], [-1, 'W'], [0, 'S'], [1, 'M']];
    else if (y >= 7 && y <= 9) pts = [[-2, 'W'], [-1, 'W'], [0, 'S'], [1, 'M'], [2, 'D']];
    else pts = [[-2, 'W'], [-1, 'S'], [0, 'S'], [1, 'M'], [2, 'D']];
    for (const [dx, ch] of pts) c.set(X + dx, y, ch);
  }
  // Crossguard with a small gem.
  c.row(X - 4, 24, 'YYYYYYYYY');
  c.row(X - 6, 25, 'YYGGGGCGGGGYY');
  c.row(X - 6, 26, 'OOGGGGcGGGGOO');
  // Wrapped grip.
  const wrap = ['lgn', 'nlg', 'gnl'];
  for (let i = 0; i < 7; i++) c.row(X - 1, 27 + i, wrap[i % 3]);
  // Pommel.
  c.row(X - 1, 34, 'YGY');
  c.row(X - 2, 35, 'YGGGY');
  c.row(X - 1, 36, 'OGO');
  return finish(c);
}

function makeStaff() {
  const c = canvas(16, 44);
  const X = 7;
  // Shaft rows 15..41.
  for (let y = 15; y <= 41; y++) { c.set(X - 1, y, 'L'); c.set(X, y, 'B'); c.set(X + 1, y, 'N'); }
  c.row(X - 1, 27, 'YGY');
  c.row(X - 1, 28, 'OGO');
  // Collar under the orb.
  c.row(X - 3, 12, 'YYYYYYY');
  c.row(X - 2, 13, 'YGGGY');
  c.row(X - 1, 14, 'OGO');
  // Red ribbon tied to the collar.
  c.set(X + 3, 13, 'R'); c.set(X + 4, 14, 'R'); c.set(X + 4, 15, 'r'); c.set(X + 5, 16, 'r');
  c.set(X + 5, 14, 'R'); c.set(X + 5, 15, 'R'); c.set(X + 6, 16, 'r');
  // Cradle ring around the orb.
  const cy = 6.5, R = 6.0;
  for (let y = 0; y < 14; y++) for (let x = 0; x < 16; x++) {
    const dx = x - X, dy = y - cy, d = Math.hypot(dx, dy);
    if (Math.abs(d - R) > 0.72) continue;
    if (dy < -2.6 && Math.abs(dx) < 2.0) continue;
    const ch = dx + dy > 2.2 ? 'O' : (d > R ? 'Y' : 'G');
    c.set(x, y, ch);
  }
  // Glowing orb.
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

function makeCrook() {
  const c = canvas(16, 46);
  const X = 7;
  // Shaft rows 15..43.
  for (let y = 15; y <= 43; y++) { c.set(X - 1, y, 'L'); c.set(X, y, 'B'); c.set(X + 1, y, 'N'); }
  c.row(X - 2, 15, 'YGGGY');
  c.row(X - 1, 16, 'OGO');
  c.row(X - 1, 31, 'YGY');
  c.row(X - 1, 32, 'OGO');
  // Shepherd's hook: a wooden ring open at the lower right, joined to the shaft.
  const cy = 8.5, R = 5.8;
  for (let y = 0; y < 17; y++) for (let x = 0; x < 16; x++) {
    const dx = x - X, dy = y - cy, d = Math.hypot(dx, dy);
    if (Math.abs(d - R) > 0.85) continue;
    if (dy > 2.2 && dx > 0.6) continue;
    const ch = dx + dy < -2.6 ? 'L' : (dx + dy > 3.0 ? 'N' : 'B');
    c.set(x, y, ch);
  }
  // Charm that hangs from the hook tip.
  c.set(X + 5, 12, 'C');
  c.row(X + 4, 13, 'CWc');
  c.row(X + 4, 14, 'cce');
  c.set(X + 5, 15, 'e');
  return finish(c);
}

function makeDagger() {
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

// ---------------------------------------------------------------- manifest

const HAND = { down: [26.5, 46.0], side: [24.5, 46.5], up: [4.5, 46.0] };
const OFF = { down: [5.5, 46.0], up: [27.0, 46.0] };
// Fraction of the weapon height, from the top, where the hand holds it.
const GRIP = { sword: 0.79, staff: 0.75, crook: 0.75, daggers: 0.74 };
// Resting angle of the weapon in each view, degrees (0 = straight up, positive turns clockwise).
const REST = {
  sword: { down: 14, side: 20, up: -14 },
  staff: { down: 7, side: 12, up: -7 },
  crook: { down: 9, side: 18, up: -9 },
  daggers: { down: 12, side: 26, up: -12 },
};
// Three keys per view: windup, strike, recover.
const ATK = {
  sword: { down: [12, 200, 100], side: [-65, 115, 50], up: [-15, 195, 265] },
  staff: { down: [18, 180, 100], side: [-40, 100, 45], up: [-18, 175, 265] },
  crook: { down: [24, 190, 110], side: [-55, 125, 60], up: [-24, 185, 255] },
  daggers: { down: [10, 190, 95], side: [-75, 105, 35], up: [-12, 185, 270] },
};
const MANIFEST = { hand: HAND, off: OFF, grip: GRIP, rest: REST, attack: ATK };

// ---------------------------------------------------------------- main

mkdirSync(OUT, { recursive: true });
const sheets = readdirSync(SRC).filter((f) => f.endsWith('.png')).sort();
for (const f of sheets) {
  const name = f.replace(/\.png$/, '');
  const src = decodePNG(path.join(SRC, f));
  if (src.w !== FW * VIEWS || src.h !== FH) { console.log('skip (unexpected size): ' + f); continue; }
  const sheet = buildSheet(name, src);
  writeFileSync(path.join(OUT, name + '.png'), encodePNG(sheet));
}
console.log('hero sheets: ' + sheets.length + ' -> ' + FW * FRAMES + 'x' + FH * VIEWS);

const weapons = { sword: makeSword(), staff: makeStaff(), crook: makeCrook(), daggers: makeDagger() };
for (const [k, img] of Object.entries(weapons)) {
  writeFileSync(path.join(OUT, 'weapon_' + k + '.png'), encodePNG(img));
  console.log('weapon_' + k + '.png ' + img.w + 'x' + img.h);
}

const json = JSON.stringify(MANIFEST, null, 1);
writeFileSync(path.join(ROOT, 'godot', 'px_anim.gd'), '# Generated by tools/hero_art.mjs. Do not edit by hand.\nclass_name PxAnim\n\nconst DATA := ' + json + '\n');
console.log('manifest written');
if (problems.length > 0) {
  for (const p of problems) console.error('ERROR: ' + p);
  process.exit(1);
}
console.log('checks ok');
