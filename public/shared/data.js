// Emberglen shared game data loader and rules helpers.
// The data itself lives in ONE place: public/shared/data.json (used by the server and both clients).
// This module is used by the Node server.

let data;
if (typeof window !== 'undefined') {
  const res = await fetch(new URL('./data.json', import.meta.url));
  data = await res.json();
} else {
  const fs = await import('node:fs');
  data = JSON.parse(fs.readFileSync(new URL('./data.json', import.meta.url), 'utf8'));
}

export const GAME_NAME = data.gameName;
export const VERSION = data.version;
export const APP_VERSION = data.appVersion || data.version;
export const TILE = data.tile;
export const MAX_LEVEL = data.maxLevel;
export const LOOK = data.look || { genders: [], hairs: [], colors: [] };
export const CLASSES = data.classes;
export const CLASS_ORDER = data.classOrder;
export const SKILLS = data.skills;
export const ITEMS = data.items;
export const MONSTERS = data.monsters;
export const NPCS = data.npcs;
export const QUESTS = data.quests;
export const QUEST_ORDER = data.questOrder;
export const MAPS = data.maps;

export function xpToNext(level) {
  return Math.round(55 * Math.pow(level, 1.55));
}

// ------------------------------------------------------------ character look
// A look has three ids: gender, hair style and hair color. Unknown values fall back to the class default.
export function lookOptions(field) {
  return LOOK[field] || [];
}
export function lookHex(colorId) {
  const c = lookOptions('colors').find(o => o.id === colorId);
  return c ? c.hex : '#7a4a2b';
}
export function defaultLook(cls) {
  const l = (CLASSES[cls] && CLASSES[cls].look) || {};
  const first = (field) => { const o = lookOptions(field)[0]; return o ? o.id : ''; };
  const pick = (key, field) => {
    const id = l[key];
    return lookOptions(field).some(o => o.id === id) ? id : first(field);
  };
  return { gender: pick('gender', 'genders'), hair: pick('hair', 'hairs'), color: pick('color', 'colors') };
}
export function cleanLook(raw, cls) {
  const def = defaultLook(cls);
  const l = raw && typeof raw === 'object' ? raw : {};
  const pick = (key, field) => (lookOptions(field).some(o => o.id === l[key]) ? l[key] : def[key]);
  return { gender: pick('gender', 'genders'), hair: pick('hair', 'hairs'), color: pick('color', 'colors') };
}

export function classWeapon(cls, tier = 'basic') {
  const map = {
    warrior: { starter: 'novice_blade', basic: 'iron_sword', rare: 'vowkeeper_blade' },
    mage: { starter: 'apprentice_staff', basic: 'oak_staff', rare: 'starweaver_staff' },
    thief: { starter: 'twin_daggers', basic: 'shadow_daggers', rare: 'nightpiercer' },
    priest: { starter: 'novice_crook', basic: 'dawn_crook', rare: 'sunlit_crook' }
  };
  return map[cls][tier];
}

function tree(x, y) { return { x: x - 14, y: y - 12, w: 30, h: 26 }; }

export function circleHitsRect(cx, cy, r, rect) {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

export function mapSolids(map) {
  if (map._solids) return map._solids;
  const list = [...map.solids];
  for (const b of map.buildings) list.push({ x: b.x, y: b.y, w: b.w, h: b.h });
  for (const w of map.water) list.push(w);
  if (map.trees) for (const [tx, ty] of map.trees) list.push(tree(tx, ty));
  map._solids = list;
  return list;
}

export function isBlocked(mapId, x, y, radius = 14) {
  const map = MAPS[mapId];
  if (!map) return true;
  if (x < radius || y < radius || x > map.w - radius || y > map.h - radius) return true;
  for (const rect of mapSolids(map)) {
    if (circleHitsRect(x, y, radius, rect)) return true;
  }
  return false;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// Basic stats for a character including equipment and buffs (server-side helper, also exported for tests).
export function baseStats(char) {
  const c = CLASSES[char.cls];
  const lvl = char.level;
  const s = {
    maxHp: Math.round(c.hp + c.hpGain * (lvl - 1)),
    maxMp: Math.round(c.mp + c.mpGain * (lvl - 1)),
    atk: c.atk + c.atkGain * (lvl - 1),
    def: c.def + c.defGain * (lvl - 1),
    crit: c.crit || 0.05,
    speed: c.speed,
    range: c.range,
    attackCd: c.attackCd,
    dodge: c.dodge || 0,
    lootBonus: c.lootBonus || 0,
    healPower: c.healPower || 1
  };
  for (const slot of ['weapon', 'armor', 'ring']) {
    const id = char.equipment && char.equipment[slot];
    if (!id) continue;
    const it = ITEMS[id];
    if (!it || !it.stats) continue;
    for (const [k, v] of Object.entries(it.stats)) {
      if (k === 'hp') s.maxHp += v;
      else if (k === 'mp') s.maxMp += v;
      else if (k in s) s[k] += v;
    }
  }
  return s;
}
