// Tiny pixel-art toolkit for the hero rig: PNG codec, shapes, edge shading, outlines, layers.
import zlib from 'node:zlib';

export const FW = 32, FH = 65;

export function newImg(w, h) { return { w, h, data: new Uint8Array(w * h * 4) }; }
export function layer() { return newImg(FW, FH); }

export function decodePNG(b) {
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

let crcT = null;
export function encodePNG(img) {
  const { w, h, data } = img;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    raw.set(data.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  if (!crcT) {
    crcT = [];
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  }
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

// ------------------------------------------------------------------ drawing

export function put(img, x, y, c, a = 255, mul = 1) {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const o = (y * img.w + x) * 4;
  img.data[o] = Math.min(255, Math.round(c[0] * mul));
  img.data[o + 1] = Math.min(255, Math.round(c[1] * mul));
  img.data[o + 2] = Math.min(255, Math.round(c[2] * mul));
  img.data[o + 3] = a;
}
export function isOp(img, x, y) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return false;
  return img.data[(y * img.w + x) * 4 + 3] > 128;
}
export function erase(img, x, y) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  img.data[(y * img.w + x) * 4 + 3] = 0;
}
export function rect(img, x0, y0, x1, y1, c) {
  for (let y = Math.round(y0); y <= Math.round(y1); y++) for (let x = Math.round(x0); x <= Math.round(x1); x++) put(img, x, y, c);
}
export function ellipse(img, cx, cy, rx, ry, c) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    const dx = (x - cx) / rx, dy = (y - cy) / ry;
    if (dx * dx + dy * dy <= 1.0) put(img, x, y, c);
  }
}
function distSeg(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - x0) * dx + (py - y0) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}
// Thick round-capped line, used for limbs.
export function seg(img, x0, y0, x1, y1, w, c) {
  const hw = w / 2 - 0.02;
  const xa = Math.floor(Math.min(x0, x1) - w), xb = Math.ceil(Math.max(x0, x1) + w);
  const ya = Math.floor(Math.min(y0, y1) - w), yb = Math.ceil(Math.max(y0, y1) + w);
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    if (distSeg(x, y, x0, y0, x1, y1) <= hw) put(img, x, y, c);
  }
}

// Volume for free: light from the top left. Outer left/top pixels get a little
// lighter, outer right/bottom pixels get darker.
export function autoShade(img) {
  const src = new Uint8ClampedArray(img.data);
  const op = (x, y) => x >= 0 && y >= 0 && x < img.w && y < img.h && src[(y * img.w + x) * 4 + 3] > 128;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const o = (y * img.w + x) * 4;
    if (src[o + 3] <= 128) continue;
    const l = op(x - 1, y), r = op(x + 1, y), t = op(x, y - 1), b = op(x, y + 1);
    let m = 1.0;
    if (!l && !b) m = 1.16; else if (!t) m = 1.08;
    if (!r || !b) m = Math.min(m, 0.82);
    if (!r && !b) m = 0.72;
    for (let k = 0; k < 3; k++) img.data[o + k] = Math.min(255, Math.round(src[o + k] * m));
  }
}

// Add a 1px dark rim around every opaque pixel of the layer (in place).
export function addOutline(img, c) {
  const src = new Uint8ClampedArray(img.data);
  const op = (x, y) => x >= 0 && y >= 0 && x < img.w && y < img.h && src[(y * img.w + x) * 4 + 3] > 128;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (op(x, y)) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && op(x + dx, y + dy)) { near = true; break; }
    }
    if (near) put(img, x, y, c);
  }
}

// Copy opaque pixels of src onto dst, shifted by (dx, dy) and optionally darkened.
export function composite(dst, src, dx = 0, dy = 0, mul = 1) {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const so = (y * src.w + x) * 4;
    if (src.data[so + 3] <= 128) continue;
    const tx = x + dx, ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= dst.w || ty >= dst.h) continue;
    const d = (ty * dst.w + tx) * 4;
    dst.data[d] = Math.min(255, Math.round(src.data[so] * mul));
    dst.data[d + 1] = Math.min(255, Math.round(src.data[so + 1] * mul));
    dst.data[d + 2] = Math.min(255, Math.round(src.data[so + 2] * mul));
    dst.data[d + 3] = 255;
  }
}

// Outline a part layer, then put it on the frame.
export function stamp(dst, part, dx = 0, dy = 0, mul = 1, outline = null) {
  if (outline) addOutline(part, outline);
  composite(dst, part, dx, dy, mul);
}
