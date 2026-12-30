// Soft painted 2D renderer for the hero sprites.
// Shapes are rasterised at 3x and box-filtered down, so edges are smooth. Every fill
// gets a paint function (flat colour, gradient, ball or cylinder shading), and parts
// get an ink rim drawn under the fill.
import zlib from 'node:zlib';

export const FW = 64, FH = 128, SS = 3;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ PNG
export function newSheet(w, h) { return { w, h, data: new Uint8ClampedArray(w * h * 4) }; }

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
  const data = new Uint8ClampedArray(w * h * 4);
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

// ------------------------------------------------------------------ canvas
// A frame canvas holds premultiplied float RGBA at SS times the frame size.
export function canvas(w = FW, h = FH) {
  return { w, h, W: w * SS, H: h * SS, buf: new Float32Array(w * SS * h * SS * 4) };
}

function blend(cv, ix, iy, c) {
  const a = c[3] === undefined ? 1 : c[3];
  if (a <= 0) return;
  const o = (iy * cv.W + ix) * 4, b = cv.buf, ia = 1 - a;
  b[o] = c[0] * a + b[o] * ia; b[o + 1] = c[1] * a + b[o + 1] * ia; b[o + 2] = c[2] * a + b[o + 2] * ia; b[o + 3] = a + b[o + 3] * ia;
}

// Box-filter the supersampled canvas down to an RGBA sheet.
export function finish(cv) {
  const out = newSheet(cv.w, cv.h), n = SS * SS;
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const o = ((y * SS + sy) * cv.W + x * SS + sx) * 4;
      r += cv.buf[o]; g += cv.buf[o + 1]; b += cv.buf[o + 2]; a += cv.buf[o + 3];
    }
    const d = (y * cv.w + x) * 4;
    if (a > 1e-4) { out.data[d] = r / a; out.data[d + 1] = g / a; out.data[d + 2] = b / a; }
    out.data[d + 3] = (a / n) * 255;
  }
  return out;
}

// ------------------------------------------------------------------ paints
export function mixc(a, b, t) { t = clamp(t, 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
export function mulc(c, k) { return [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)]; }

// tone = { light, base, dark }: map a light value s in [-1, 1] to a colour.
export function tone(t, s) {
  if (s >= 0) return mixc(t.base, t.light, clamp(s / 0.8, 0, 1));
  return mixc(t.base, t.dark, clamp(-s / 0.85, 0, 1));
}
export function flat(c, a = 1) { return () => [c[0], c[1], c[2], a]; }
// Linear gradient between two tones (or colours wrapped as one-colour tones).
export function lgrad(c0, c1, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
  return (x, y) => { const c = mixc(c0, c1, ((x - x0) * dx + (y - y0) * dy) / l2); return [c[0], c[1], c[2], 1]; };
}
// Soft sphere shading for ellipses (uses ellipse-local u, v).
export function ball(t, k = 0.62) {
  const Lx = -0.42, Ly = -0.50, Lz = 0.76;
  return (x, y, i) => {
    const d = i.u * i.u + i.v * i.v;
    const nz = Math.sqrt(Math.max(0, 1 - d));
    const s = (i.u * Lx + i.v * Ly + nz * Lz) * k / 0.76;
    const c = tone(t, s);
    return [c[0], c[1], c[2], 1];
  };
}
// Cylinder shading for capsules (uses cross coordinate u in [-1,1] and t along the axis).
export function cyl(t, k = 0.6) {
  return (x, y, i) => {
    const s = (-0.82 * i.u + (0.45 - i.t) * 0.3) * k / 0.6;
    const c = tone(t, s);
    return [c[0], c[1], c[2], 1];
  };
}
// Flat colour with an alpha ramp along an ellipse edge (for blush, soft shadows).
export function soft(c, a0, fall = 1.6) {
  return (x, y, i) => { const d = Math.sqrt(i.u * i.u + i.v * i.v); return [c[0], c[1], c[2], a0 * clamp((1 - d) * fall, 0, 1)]; };
}

// ------------------------------------------------------------------ shapes
function bbox(cv, x0, y0, x1, y1) {
  const ix0 = Math.max(0, Math.floor(x0 * SS)), ix1 = Math.min(cv.W - 1, Math.ceil(x1 * SS));
  const iy0 = Math.max(0, Math.floor(y0 * SS)), iy1 = Math.min(cv.H - 1, Math.ceil(y1 * SS));
  return [ix0, iy0, ix1, iy1];
}

export function ell(cv, cx, cy, rx, ry, paint, o = {}) {
  const rot = o.rot || 0, cr = Math.cos(rot), sr = Math.sin(rot);
  const R = Math.max(rx, ry);
  const [ix0, iy0, ix1, iy1] = bbox(cv, cx - R, cy - R, cx + R, cy + R);
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const x = (ix + 0.5) / SS, y = (iy + 0.5) / SS;
    const dx = x - cx, dy = y - cy;
    const lx = dx * cr + dy * sr, ly = -dx * sr + dy * cr;
    const u = lx / rx, v = ly / ry;
    if (u * u + v * v >= 1) continue;
    blend(cv, ix, iy, paint(x, y, { u, v, x, y }));
  }
}
export function ellInk(cv, cx, cy, rx, ry, ink, w, paint, o = {}) {
  if (w > 0) ell(cv, cx, cy, rx + w, ry + w, flat(ink), o);
  ell(cv, cx, cy, rx, ry, paint, o);
}

// Tapered capsule from (x0,y0) radius r0 to (x1,y1) radius r1.
export function cap(cv, x0, y0, x1, y1, r0, r1, paint) {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
  const len = Math.sqrt(l2) || 1e-6, ax = dx / len, ay = dy / len, px = ay, py = -ax;
  const rm = Math.max(r0, r1);
  const [ix0, iy0, ix1, iy1] = bbox(cv, Math.min(x0, x1) - rm, Math.min(y0, y1) - rm, Math.max(x0, x1) + rm, Math.max(y0, y1) + rm);
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const x = (ix + 0.5) / SS, y = (iy + 0.5) / SS;
    let t = l2 > 0 ? ((x - x0) * dx + (y - y0) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = x - (x0 + dx * t), qy = y - (y0 + dy * t);
    const r = r0 + (r1 - r0) * t;
    if (qx * qx + qy * qy >= r * r) continue;
    blend(cv, ix, iy, paint(x, y, { u: (qx * px + qy * py) / r, t, x, y }));
  }
}
export function capInk(cv, x0, y0, x1, y1, r0, r1, ink, w, paint) {
  if (w > 0) cap(cv, x0, y0, x1, y1, r0 + w, r1 + w, flat(ink));
  cap(cv, x0, y0, x1, y1, r0, r1, paint);
}

// Catmull-Rom smoothing of control points into a closed or open polyline.
export function smooth(pts, closed = true, seg = 6) {
  const n = pts.length, out = [];
  const get = (i) => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let s = 0; s < seg; s++) {
      const t = s / seg, t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

function polyRaw(cv, pts, paint) {
  let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
  for (const p of pts) { if (p[0] < minx) minx = p[0]; if (p[0] > maxx) maxx = p[0]; if (p[1] < miny) miny = p[1]; if (p[1] > maxy) maxy = p[1]; }
  const [ix0, iy0, ix1, iy1] = bbox(cv, minx, miny, maxx, maxy);
  const n = pts.length;
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const x = (ix + 0.5) / SS, y = (iy + 0.5) / SS;
    let inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) blend(cv, ix, iy, paint(x, y, { x, y }));
  }
}

// Filled polygon: optional ink rim (outline drawn as thick edge capsules under the fill).
export function poly(cv, pts, paint, o = {}) {
  if (o.ink && o.inkW > 0) {
    polyRaw(cv, pts, flat(o.ink));
    const n = pts.length;
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; cap(cv, a[0], a[1], b[0], b[1], o.inkW, o.inkW, flat(o.ink)); }
  }
  polyRaw(cv, pts, paint);
}

// Soft coloured glow / shadow drawn as an ellipse that only darkens or tints.
export function tint(cv, cx, cy, rx, ry, c, a) {
  const [ix0, iy0, ix1, iy1] = bbox(cv, cx - rx, cy - ry, cx + rx, cy + ry);
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const x = (ix + 0.5) / SS, y = (iy + 0.5) / SS;
    const u = (x - cx) / rx, v = (y - cy) / ry, d = Math.sqrt(u * u + v * v);
    if (d >= 1) continue;
    const o = (iy * cv.W + ix) * 4, aa = a * (1 - d) * (1 - d);
    if (cv.buf[o + 3] <= 0.01) continue;
    cv.buf[o] = cv.buf[o] * (1 - aa) + c[0] * aa * cv.buf[o + 3];
    cv.buf[o + 1] = cv.buf[o + 1] * (1 - aa) + c[1] * aa * cv.buf[o + 3];
    cv.buf[o + 2] = cv.buf[o + 2] * (1 - aa) + c[2] * aa * cv.buf[o + 3];
  }
}

// Copy the opaque pixels of one sheet into a larger sheet.
export function blit(dst, src, ox, oy) {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const s = (y * src.w + x) * 4, a = src.data[s + 3];
    if (a === 0) continue;
    const tx = ox + x, ty = oy + y;
    if (tx < 0 || ty < 0 || tx >= dst.w || ty >= dst.h) continue;
    const d = (ty * dst.w + tx) * 4;
    const sa = a / 255, da = dst.data[d + 3] / 255, oa = sa + da * (1 - sa);
    for (let k = 0; k < 3; k++) dst.data[d + k] = (src.data[s + k] * sa + dst.data[d + k] * da * (1 - sa)) / (oa || 1);
    dst.data[d + 3] = oa * 255;
  }
}

// Trim a finished canvas to its painted pixels with a 1px margin.
export function trim(img) {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (img.data[(y * img.w + x) * 4 + 3] > 10) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const out = newSheet(x1 - x0 + 3, y1 - y0 + 3);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const s = (y * img.w + x) * 4, d = ((y - y0 + 1) * out.w + (x - x0 + 1)) * 4;
    out.data[d] = img.data[s]; out.data[d + 1] = img.data[s + 1]; out.data[d + 2] = img.data[s + 2]; out.data[d + 3] = img.data[s + 3];
  }
  return { img: out, x0: x0 - 1, y0: y0 - 1 };
}
