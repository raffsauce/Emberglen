// Builds the hero sheets, pixel weapons and the pose manifest for Emberglen.
// Heroes are drawn by the pixel rig in tools/rig/: 3 views (down, side, up)
// x 10 frames of 32x64 px: 0 idle, 1-4 walk, 5-8 attack (windup, swing, strike, recover), 9 cast.
// Output: godot/assets/px/heroes/<name>.png (320x192) and godot/px_anim.gd.
// Run: node tools/hero_art.mjs
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePNG } from './rig/paint.mjs';
import { buildWeapons } from './rig/weapons.mjs';
import { buildBodySheets, buildHairSheets, buildManifest, PW, PH } from './rig/hero.mjs';
import { FRAMES, NFRAMES, POSES, VIEW_NAMES } from './rig/outfits.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'godot', 'assets', 'px', 'heroes');
const problems = [];

// ---- build and check everything before writing any file -------------------
function opaque(fr, x, y) {
  if (x < 0 || y < 0 || x >= PW || y >= PH) return 0;
  return fr.data[(y * PW + x) * 4 + 3];
}

function checkSheet(s, isHair) {
  const m = s.img.data, tag0 = s.name;
  if (s.img.w !== PW * NFRAMES || s.img.h !== PH * 3) problems.push(tag0 + ' sheet is ' + s.img.w + 'x' + s.img.h + ', expected ' + PW * NFRAMES + 'x' + PH * 3);
  for (let v = 0; v < 3; v++) for (let f = 0; f < NFRAMES; f++) {
    const tag = tag0 + ' ' + VIEW_NAMES[v] + ' ' + FRAMES[f];
    let n = 0, minX = PW, maxX = -1, minY = PH, maxY = -1;
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      if (m[((v * PH + y) * s.img.w + f * PW + x) * 4 + 3] < 128) continue;
      n++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    if (n < (isHair ? 64 : 400)) problems.push(tag + ' is almost empty (' + n + ' px)');
    if (minX < 1 || maxX > PW - 2 || minY < 1) problems.push(tag + ' touches the frame edge (' + minX + '..' + maxX + ', ' + minY + '..' + maxY + ')');
    if (isHair) { if (maxY > 29) problems.push(tag + ' reaches too low (' + maxY + ')'); continue; }
    if (maxY !== PH - 1) problems.push(tag + ' feet are not on the ground row (' + maxY + ')');
    // Every hand anchor must sit on the drawn hand of that frame.
    const P = POSES[VIEW_NAMES[v]][FRAMES[f]];
    const hands = VIEW_NAMES[v] === 'side' ? [P.m] : [P.m, P.o];
    for (const h of hands) {
      if (opaque(s.frames[v][f], Math.floor(h[0] / 2), Math.floor(h[1] / 2)) < 160) problems.push(tag + ' hand anchor ' + h + ' is not on the hand');
    }
  }
}

const bodySheets = buildBodySheets();
const hairSheets = buildHairSheets();
for (const s of bodySheets) checkSheet(s, false);
for (const s of hairSheets) checkSheet(s, true);

const weapons = buildWeapons();
for (const [k, w] of Object.entries(weapons)) {
  if (!(w.grip > 0.6 && w.grip < 0.9)) problems.push('weapon ' + k + ' grip ' + w.grip.toFixed(3) + ' is outside 0.6..0.9');
  let n = 0;
  for (let i = 3; i < w.img.data.length; i += 4) if (w.img.data[i] > 128) n++;
  if (n < 110) problems.push('weapon ' + k + ' is almost empty (' + n + ' px)');
  if (w.img.w > 24 || w.img.h > 48) problems.push('weapon ' + k + ' is too big (' + w.img.w + 'x' + w.img.h + ')');
}

// Every hair, class/gender body and armour kind the shared game data can show must have a sheet.
const data = JSON.parse(readFileSync(path.join(ROOT, 'public', 'shared', 'data.json'), 'utf8'));
const names = new Set([...bodySheets, ...hairSheets].map((s) => s.name));
for (const h of data.look.hairs) if (!names.has('hair_' + h.id)) problems.push('no hair sheet for look hair "' + h.id + '"');
for (const c of Object.keys(data.classes)) for (const g of ['m', 'f']) if (!names.has('body_' + c + '_' + g)) problems.push('no body sheet for ' + c + ' ' + g);
const armorKinds = new Set();
for (const item of Object.values(data.items)) { const l = item.look || {}; if (item.slot === 'armor' && l.kind) armorKinds.add(l.kind); }
for (const k of armorKinds) if (!names.has('armor_' + k)) problems.push('no armor sheet for kind "' + k + '"');

const man = buildManifest();
if (man.size[0] !== PW || man.size[1] !== PH) problems.push('manifest size ' + man.size + ' does not match the frame size');
for (const v of VIEW_NAMES) {
  if (man.hand[v].length !== NFRAMES || man.angle[v].length !== NFRAMES) problems.push('manifest hand/angle length is wrong for ' + v);
  if (v !== 'side' && man.off[v].length !== NFRAMES) problems.push('manifest off length is wrong for ' + v);
}

if (problems.length > 0) {
  for (const p of problems) console.error('ERROR: ' + p);
  process.exit(1);
}

// ---- write outputs ---------------------------------------------------------
mkdirSync(OUT, { recursive: true });
for (const s of [...bodySheets, ...hairSheets]) writeFileSync(path.join(OUT, s.name + '.png'), encodePNG(s.img));
console.log('hero sheets: ' + (bodySheets.length + hairSheets.length) + ' -> ' + PW * NFRAMES + 'x' + PH * 3);

const grip = {};
for (const [k, w] of Object.entries(weapons)) {
  writeFileSync(path.join(OUT, 'weapon_' + k + '.png'), encodePNG(w.img));
  grip[k] = Math.round(w.grip * 1000) / 1000;
  console.log('weapon_' + k + '.png ' + w.img.w + 'x' + w.img.h + ' grip ' + grip[k]);
}

const manifest = { ...man, grip };
writeFileSync(path.join(ROOT, 'godot', 'px_anim.gd'), '# Generated by tools/hero_art.mjs. Do not edit by hand.\nclass_name PxAnim\n\nconst DATA := ' + JSON.stringify(manifest, null, 1) + '\n');
console.log('manifest written');
console.log('checks ok');
