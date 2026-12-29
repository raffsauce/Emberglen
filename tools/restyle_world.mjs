// Emberglen world art restyle pass (run once on the base sprites in godot/assets/px/world).
// Pushes the palette toward the Aetherwild Pixel Edition look: vivid yellow-green grass and
// trees, warm sandstone brick paths, blossom beds at tree roots and flowering vines on buildings.
// Usage: node tools/restyle_world.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import zlib from 'node:zlib';

const DIR = 'godot/assets/px/world/';

function decode(file) {
  const b = readFileSync(file); let p = 8; let w = 0, h = 0; const idat = [];
  while (p < b.length) { const len = b.readUInt32BE(p); const type = b.toString('ascii', p + 4, p + 8); const d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); } else if (type === 'IDAT') idat.push(d); p += 12 + len; }
  const raw = zlib.inflateSync(Buffer.concat(idat)); const out = Buffer.alloc(w * h * 4); const stride = w * 4; let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) { const f = raw[y * (stride + 1)]; const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)); const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) { const a = x >= 4 ? cur[x - 4] : 0, up = prev[x], c = x >= 4 ? prev[x - 4] : 0; let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1; else if (f === 4) { const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? up : c); }
      cur[x] = v & 255; } cur.copy(out, y * stride); prev = cur; }
  return { w, h, data: out };
}
function encode(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
function px(im, x, y, c) { if (x < 0 || y < 0 || x >= im.w || y >= im.h) return; const i = (y * im.w + x) * 4; im.data[i] = clamp(c[0]); im.data[i + 1] = clamp(c[1]); im.data[i + 2] = clamp(c[2]); im.data[i + 3] = 255; }
function over(im, x, y, c, a) { if (x < 0 || y < 0 || x >= im.w || y >= im.h) return; const i = (y * im.w + x) * 4; if (im.data[i + 3] < 40) return; for (let k = 0; k < 3; k++) im.data[i + k] = clamp(im.data[i + k] * (1 - a) + c[k] * a); im.data[i + 3] = 255; }

// --- colour grades -----------------------------------------------------------
// Green leaves and grass: brighter, more yellow-green, with warmer sunlit tips.
function gradeGreen(im, k) {
  for (let i = 0; i < im.w * im.h; i++) {
    const a = im.data[i * 4 + 3]; if (a < 40) continue;
    const r = im.data[i * 4], g = im.data[i * 4 + 1], b = im.data[i * 4 + 2];
    if (!(g > r + 8 && g > b + 8)) continue;
    const sun = Math.max(0, Math.min(1, (g - r - 20) / 60));
    im.data[i * 4] = clamp(r + (r * 0.30 + 16 + sun * 24) * k);
    im.data[i * 4 + 1] = clamp(g + (g * 0.20 + 10 + sun * 14) * k);
    im.data[i * 4 + 2] = clamp(b + (b * 0.02 - 4 - sun * 10) * k);
  }
}
// Warm sandstone brick: push tan/grey stone toward orange-tan.
function gradeStone(im, k) {
  for (let i = 0; i < im.w * im.h; i++) {
    const a = im.data[i * 4 + 3]; if (a < 40) continue;
    const r = im.data[i * 4], g = im.data[i * 4 + 1], b = im.data[i * 4 + 2];
    if (g > r + 8 && g > b + 8) continue; // moss stays green
    if (!(r >= g - 6 && g >= b - 4)) continue;
    im.data[i * 4] = clamp(r * 1.14 + 16);
    im.data[i * 4 + 1] = clamp(g * 1.05 + 6);
    im.data[i * 4 + 2] = clamp(b * 0.84 - 2);
  }
}

// --- blossom helpers -----------------------------------------------------------
const BLOSSOM = [[252, 244, 236], [248, 178, 208], [186, 148, 230], [214, 184, 246], [252, 222, 128]];
const LEAF = [[70, 128, 72], [96, 156, 82], [48, 100, 62]];
function flower(im, x, y, c) {
  px(im, x, y, c); px(im, x + 1, y, c); px(im, x, y + 1, mix(c, [255, 240, 200], 0.25)); px(im, x + 1, y + 1, c);
  px(im, x, y - 1, [48, 100, 62]);
}
const mix = (a, b, f) => [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * f);

// Flower bed around the trunk base of a tree.
function addRootBed(im, r) {
  const cx = 24, by = im.h - 2;
  for (let i = 0; i < 26; i++) {
    const x = cx - 16 + Math.floor(r() * 32), y = by - Math.floor(r() * 6) + Math.floor(r() * 2);
    over(im, x, y, LEAF[Math.floor(r() * 3)], 0.85);
    over(im, x + 1, y, LEAF[0], 0.8);
  }
  for (let i = 0; i < 14; i++) {
    const x = cx - 14 + Math.floor(r() * 28), y = by - 1 - Math.floor(r() * 5);
    if (im.data[(y * im.w + x) * 4 + 3] < 40) continue;
    const c = BLOSSOM[[0, 0, 1, 2, 4, 3][Math.floor(r() * 6)]];
    px(im, x, y, c); px(im, x, y - 1, mix(c, [255, 255, 255], 0.4));
    if (r() < 0.5) px(im, x + 1, y, c);
  }
}

// Wisteria-like blossom strands hanging under the roof eave, plus flowers in the window boxes
// and a flower bed at the foot of the walls.
function addVineDressing(im, r) {
  const W = im.w, H = im.h;
  // find the eave line: the first opaque row of the wall below the wide roof (longest opaque run)
  let roofBot = 0;
  for (let y = 4; y < H * 0.6; y++) {
    let l = -1, rr = -1;
    for (let x = 0; x < W; x++) if (im.data[(y * W + x) * 4 + 3] > 128) { if (l < 0) l = x; rr = x; }
    if (l >= 0 && rr - l > W * 0.72) roofBot = y;
  }
  const wallTop = roofBot + 2;
  // hanging strands: clusters near the two roof shoulders and a few across the middle
  const spots = [];
  const n = 7 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n;
    spots.push([Math.round(W * (0.14 + f * 0.72)), Math.round(r() * 4)]);
  }
  for (const [sx, off] of spots) {
    const len = 7 + Math.floor(r() * 10);
    for (let k = 0; k < len; k++) {
      const y = wallTop + off + k;
      const wob = Math.round(Math.sin(k * 0.6 + sx) * 1.1);
      const t = k / len;
      for (let dx = -1; dx <= 1; dx++) {
        if (dx !== 0 && r() < 0.55) continue;
        if (r() < 0.18) continue;
        const c = t < 0.25 ? LEAF[Math.floor(r() * 2)] : BLOSSOM[t < 0.5 ? 1 : t < 0.75 ? 3 : 0];
        over(im, sx + wob + dx, y, c, 0.92);
      }
      if (k === len - 1) over(im, sx + wob, y + 1, BLOSSOM[2], 0.9);
    }
  }
  // a leafy garland along the eave
  for (let x = 6; x < W - 6; x++) {
    if (r() < 0.62) over(im, x, wallTop - 1 + Math.floor(r() * 2), LEAF[Math.floor(r() * 3)], 0.85);
    if (r() < 0.16) over(im, x, wallTop - 1, BLOSSOM[Math.floor(r() * 5)], 0.9);
  }
  // flower bed at both wall feet
  const foot = H - 6;
  for (let i = 0; i < 46; i++) {
    const left = i % 2 === 0;
    const x = left ? 4 + Math.floor(r() * 18) : W - 22 + Math.floor(r() * 18);
    const y = foot + Math.floor(r() * 5);
    over(im, x, y, LEAF[Math.floor(r() * 3)], 0.85);
  }
  for (let i = 0; i < 22; i++) {
    const left = i % 2 === 0;
    const x = left ? 5 + Math.floor(r() * 17) : W - 21 + Math.floor(r() * 17);
    const y = foot - 1 + Math.floor(r() * 5);
    if (im.data[(y * W + x) * 4 + 3] < 30) continue;
    const c = BLOSSOM[[1, 0, 3, 4, 0, 1][Math.floor(r() * 6)]];
    px(im, x, y, c); px(im, x, y - 1, mix(c, [255, 255, 255], 0.35));
  }
}

// --- run ---------------------------------------------------------------------
const files = readdirSync(DIR).filter(f => f.endsWith('.png')).sort();
for (const f of files) {
  const name = f.replace('.png', '');
  const im = decode(DIR + f);
  const r = rng(im.w * 131 + im.h * 17 + name.length * 7);
  let touched = false;
  if (name === 'grass_town') { gradeGreen(im, 1.0); touched = true; }
  else if (name === 'grass_wilds') { gradeGreen(im, 0.7); touched = true; }
  else if (name === 'stone') { gradeStone(im, 1.0); gradeGreen(im, 1.0); touched = true; }
  else if (/^dirt/.test(name)) { gradeStone(im, 0.45); gradeGreen(im, 1.0); touched = true; }
  else if (/^tree_/.test(name)) { gradeGreen(im, 1.0); addRootBed(im, r); touched = true; }
  else if (/^(bush|flowers)_/.test(name)) { gradeGreen(im, 0.9); touched = true; }
  else if (/^building_/.test(name)) { gradeGreen(im, 0.85); addVineDressing(im, r); touched = true; }
  else if (name === 'plaza' || name === 'fountain') { gradeStone(im, 0.55); gradeGreen(im, 0.9); touched = true; }
  if (touched) { writeFileSync(DIR + f, encode(im.w, im.h, im.data)); console.log('restyled', f); }
}
