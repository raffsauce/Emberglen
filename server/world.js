// Emberglen game world: shared multiplayer state, combat, monsters, quests, parties, chat.
import {
  MAPS, CLASSES, SKILLS, ITEMS, MONSTERS, NPCS, QUESTS, MAX_LEVEL,
  xpToNext, baseStats, isBlocked, dist, classWeapon, cleanLook
} from '../public/shared/data.js';

const BAG_SLOTS = 36;

const TICK_MS = 100;
const SAVE_EVERY_MS = 3000;
const RESPAWN_MS = 3000;
const RADIUS = 14;

export function cleanName(s, max = 14) {
  return String(s || '').trim().replace(/[^A-Za-z0-9 _-]/g, '').slice(0, max);
}

export function cleanUsername(s) {
  return String(s || '').trim().replace(/[^A-Za-z0-9_]/g, '').slice(0, 16);
}

export class World {
  constructor(store, opts = {}) {
    this.store = store;
    this.now = opts.now || (() => Date.now());
    this.random = opts.random || Math.random;
    this.players = new Map();      // charId -> runtime player
    this.byAccount = new Map();    // accountId -> runtime player
    this.parties = new Map();      // partyId -> { id, leader, members: Set<charId> }
    this.invites = new Map();      // targetCharId -> { partyId, fromId, fromName, at }
    this.nextPartyId = 1;
    this.trades = new Map();       // tradeId -> { id, a, b, offer: { [charId]: { items: { itemId: qty }, gold, locked } } }
    this.tradeByChar = new Map();  // charId -> tradeId
    this.tradeInvites = new Map(); // targetCharId -> { fromId, at }
    this.nextTradeId = 1;
    this.worldChat = [];
    this.maps = {};
    this.seq = 0;
    this.lastSave = this.now();
    this.lastChatAt = new Map();
    for (const mapId of Object.keys(MAPS)) this.maps[mapId] = this.spawnMonsters(mapId);
  }

  // ------------------------------------------------------------ monsters

  spawnMonsters(mapId) {
    const list = [];
    let seed = 1337;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const map = MAPS[mapId];
    for (const sp of map.monsterSpawns || []) {
      for (let i = 0; i < sp.count; i++) {
        let x = sp.x, y = sp.y;
        for (let tries = 0; tries < 40; tries++) {
          const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * sp.radius;
          const tx = Math.round(sp.x + Math.cos(a) * r), ty = Math.round(sp.y + Math.sin(a) * r);
          if (!isBlocked(mapId, tx, ty, 20)) { x = tx; y = ty; break; }
        }
        const def = MONSTERS[sp.type];
        list.push({
          id: `m_${mapId}_${list.length}`, map: mapId, def, type: sp.type,
          spawn: { x: sp.x, y: sp.y }, home: { x, y }, x, y,
          hp: def.hp, maxHp: def.hp, state: 'idle', dead: false, respawnAt: 0,
          nextAttack: 0, slowUntil: 0, poison: null, targetId: null,
          wanderAt: 0, wx: x, wy: y
        });
      }
    }
    return list;
  }

  tick() {
    const now = this.now();
    // monsters
    for (const mapId of Object.keys(this.maps)) {
      for (const m of this.maps[mapId]) {
        if (m.dead) {
          if (now >= m.respawnAt) {
            m.dead = false; m.hp = m.maxHp; m.x = m.home.x; m.y = m.home.y;
            m.state = 'idle'; m.targetId = null; m.poison = null; m.slowUntil = 0;
          }
          continue;
        }
        if (m.poison && now < m.poison.until) {
          m.poison.tickAt = m.poison.tickAt || now;
          if (now >= m.poison.tickAt) {
            m.poison.tickAt = now + 1000;
            const killer = this.players.get(m.poison.by) || null;
            this.hurtMonster(m, m.poison.dps, killer, { silentCrit: true, noAggro: true });
            if (m.dead) continue;
          }
        }
        const slowed = now < m.slowUntil;
        const speed = m.def.speed * (slowed ? 0.45 : 1) * (TICK_MS / 1000);
        // pick target: monsters stay calm until a player provokes them (m.targetId is set in hurtMonster)
        let target = m.targetId ? this.players.get(m.targetId) : null;
        if (target && (target.dead || target.map !== mapId || dist(m.x, m.y, target.x, target.y) > m.def.aggro * 2.4)) {
          m.state = 'return'; m.targetId = null; target = null;
        }
        if (!target && m.state === 'chase') { m.state = 'return'; }
        if (m.state === 'chase' && target) {
          const d = dist(m.x, m.y, target.x, target.y);
          const reach = m.def.range + 14;
          if (d > reach) this.stepMonster(m, target.x, target.y, speed, mapId);
          else if (now >= m.nextAttack) {
            m.nextAttack = now + m.def.cd * 1000;
            this.hurtPlayer(target, m.def.atk, m.def.name);
          }
        } else if (m.state === 'return') {
          const hd = dist(m.x, m.y, m.home.x, m.home.y);
          if (hd < 6) { m.state = 'idle'; m.hp = m.maxHp; }
          else this.stepMonster(m, m.home.x, m.home.y, speed, mapId);
        } else {
          // idle wander
          if (now >= m.wanderAt) {
            m.wanderAt = now + 3000 + this.random() * 5000;
            const a = this.random() * Math.PI * 2, r = 20 + this.random() * 70;
            m.wx = m.spawn.x + Math.cos(a) * r; m.wy = m.spawn.y + Math.sin(a) * r;
          }
          if (dist(m.x, m.y, m.wx, m.wy) > 6) this.stepMonster(m, m.wx, m.wy, speed * 0.5, mapId);
        }
      }
    }
    // player regen, respawn, portals
    for (const p of this.players.values()) {
      const s = baseStats(p);
      if (p.dead) {
        if (now >= p.respawnAt) this.respawn(p);
        continue;
      }
      const notHit = now - (p.lastCombat || 0) > 4000;
      if (notHit) {
        p.regenAt = p.regenAt || now;
        if (now >= p.regenAt) {
          p.regenAt = now + 1000;
          p.hp = Math.min(s.maxHp, p.hp + Math.max(1, Math.round(s.maxHp * 0.02)));
          p.mp = Math.min(s.maxMp, p.mp + Math.max(1, Math.round(s.maxMp * 0.025)));
        }
      }
      if (p.portalLock && now < p.portalLock) continue;
      const map = MAPS[p.map];
      for (const portal of map.portals) {
        if (p.x >= portal.x - 8 && p.x <= portal.x + portal.w + 8 && p.y >= portal.y - 8 && p.y <= portal.y + portal.h + 8) {
          this.travel(p, portal);
          break;
        }
      }
    }
    // snapshots
    this.seq++;
    const snapMaps = new Set();
    for (const p of this.players.values()) snapMaps.add(p.map);
    for (const mapId of snapMaps) {
      const players = this.playersInMap(mapId);
      if (!players.length) continue;
      const monsters = this.maps[mapId].filter(m => !m.dead);
      const base = {
        t: 'snap', seq: this.seq, map: mapId, online: this.players.size,
        players: players.map(p => this.pubPlayer(p)),
        monsters: monsters.map(m => ({
          id: m.id, type: m.type, x: Math.round(m.x), y: Math.round(m.y),
          hp: m.hp, maxHp: m.maxHp, dead: m.dead, slowed: this.now() < m.slowUntil,
          poison: !!(m.poison && this.now() < m.poison.until)
        }))
      };
      for (const p of players) {
        this.send(p, { ...base, party: this.partySnap(p) });
      }
    }
    // autosave
    if (now - this.lastSave >= SAVE_EVERY_MS) {
      this.lastSave = now;
      this.saveAll();
    }
  }

  stepMonster(m, tx, ty, step, mapId) {
    const dx = tx - m.x, dy = ty - m.y;
    const d = Math.hypot(dx, dy);
    if (d < 1) return;
    const nx = m.x + (dx / d) * Math.min(step, d);
    const ny = m.y + (dy / d) * Math.min(step, d);
    if (!isBlocked(mapId, nx, ny, m.def.size)) { m.x = nx; m.y = ny; }
    else if (!isBlocked(mapId, nx, m.y, m.def.size)) m.x = nx;
    else if (!isBlocked(mapId, m.x, ny, m.def.size)) m.y = ny;
  }

  playersInMap(mapId) {
    const out = [];
    for (const p of this.players.values()) if (p.map === mapId && p.entered) out.push(p);
    return out;
  }

  // ------------------------------------------------------------ connections

  attach(account, send, close) {
    const existing = this.byAccount.get(account.accountId);
    if (existing) {
      try { this.send(existing, { t: 'error', fatal: true, msg: 'This account signed in on another device.' }); existing.close(); } catch { /* ignore */ }
      this.detach(existing);
    }
    const saved = this.store.getCharacter(account.accountId);
    let p;
    if (saved) {
      p = this.hydrate(saved, account.accountId, send, close);
      this.players.set(p.charId, p);
      this.byAccount.set(account.accountId, p);
      this.send(p, { t: 'auth', ok: true, username: account.username, hasCharacter: true });
      this.enter(p);
    } else {
      p = { accountId: account.accountId, username: account.username, charId: null, send, close, hasChar: false };
      this.byAccount.set(account.accountId, p);
      this.send(p, { t: 'auth', ok: true, username: account.username, hasCharacter: false });
    }
    return p;
  }

  hydrate(data, accountId, send, close) {
    const p = {
      accountId, charId: data.charId, name: data.name, cls: data.cls,
      level: data.level || 1, xp: data.xp || 0, gold: data.gold || 0,
      map: MAPS[data.map] ? data.map : 'town', x: data.x || MAPS.town.spawn.x, y: data.y || MAPS.town.spawn.y,
      dx: 0, dy: 1, hasDir: false,
      hp: data.hp, mp: data.mp,
      inventory: Array.isArray(data.inventory) ? data.inventory : [],
      look: cleanLook(data.look, data.cls),
      equipment: data.equipment || { weapon: null, armor: null, ring: null },
      hotbar: Array.isArray(data.hotbar) ? data.hotbar.slice(0, 4) : [],
      quests: data.quests || {},
      storage: Array.isArray(data.storage) ? data.storage : [],
      visited: data.visited || {},
      send, close,
      hasChar: true, entered: false, dead: false, respawnAt: 0,
      lastAttack: 0, lastSkillAt: {}, lastCombat: 0, lastMove: { x: data.x || 0, y: data.y || 0, t: this.now() },
      buffs: {}, shield: null, cds: {}, portalLock: 0, dirty: false, disconnected: false
    };
    if (data.charId == null) p.charId = this.store.db.prepare('SELECT id FROM characters WHERE account_id = ?').get(accountId).id;
    const s = baseStats(p);
    if (typeof p.hp !== 'number' || p.hp > s.maxHp) p.hp = s.maxHp;
    if (typeof p.mp !== 'number' || p.mp > s.maxMp) p.mp = s.maxMp;
    if (!isBlocked(p.map, p.x, p.y, RADIUS)) { /* keep */ } else { const sp = MAPS[p.map].spawn; p.x = sp.x; p.y = sp.y; }
    return p;
  }

  createCharacter(p, rawName, cls, rawLook) {
    if (p.hasChar) return this.send(p, { t: 'error', msg: 'You already have a character.' });
    const name = cleanName(rawName);
    if (name.length < 3) return this.send(p, { t: 'error', msg: 'Name must be at least 3 letters.' });
    if (!CLASSES[cls]) return this.send(p, { t: 'error', msg: 'Pick a class.' });
    if (this.store.characterNameTaken(name, p.accountId)) return this.send(p, { t: 'error', msg: 'That name is already used.' });
    for (const other of this.players.values()) {
      if (other.name && other.name.toLowerCase() === name.toLowerCase()) return this.send(p, { t: 'error', msg: 'That name is already used.' });
    }
    const equipment = { weapon: classWeapon(cls, 'starter'), armor: null, ring: null };
    const look = cleanLook(rawLook, cls);
    const st = baseStats({ cls, level: 1, equipment });
    const data = {
      name, cls, look, level: 1, xp: 0, gold: 20, map: 'town', x: MAPS.town.spawn.x, y: MAPS.town.spawn.y,
      hp: st.maxHp, mp: st.maxMp, inventory: [{ id: 'small_hp', qty: 3 }, { id: 'small_mp', qty: 2 }],
      equipment, hotbar: [], quests: {}, storage: [], visited: {}
    };
    this.store.saveCharacter(p.accountId, data);
    const row = this.store.db.prepare('SELECT id FROM characters WHERE account_id = ?').get(p.accountId);
    data.charId = row ? row.id : p.accountId;
    const rt = this.hydrate(data, p.accountId, p.send, p.close);
    this.players.set(rt.charId, rt);
    this.byAccount.set(p.accountId, rt);
    this.send(rt, { t: 'auth', ok: true, username: p.username, hasCharacter: true, created: true });
    this.enter(rt);
  }

  enter(p) {
    p.entered = true;
    p.visited = p.visited || {};
    p.visited[p.map] = true;
    const map = MAPS[p.map];
    this.send(p, {
      t: 'welcome', mapId: p.map,
      self: this.selfInfo(p),
      players: this.playersInMap(p.map).map(o => this.pubPlayer(o)),
      monsters: this.maps[p.map].filter(m => !m.dead).map(m => ({
        id: m.id, type: m.type, x: Math.round(m.x), y: Math.round(m.y), hp: m.hp, maxHp: m.maxHp, dead: false
      })),
      party: this.partySnap(p),
      chatLog: this.worldChat.slice(-30),
      online: this.players.size,
      mapInfo: { id: map.id, name: map.name, safe: !!map.safe }
    });
  }

  detach(p) {
    if (!p) return;
    if (!p.hasChar) {
      // The auth-only wrapper was replaced by the real character when it was created.
      const active = this.byAccount.get(p.accountId);
      if (!active || active === p) { if (active === p) this.byAccount.delete(p.accountId); return; }
      p = active;
    }
    if (p.disconnected) return;
    p.disconnected = true;
    if (p.hasChar) {
      try { this.savePlayer(p); } catch { /* ignore */ }
      this.leaveParty(p, true);
      this.cancelTradesFor(p, `${p.name} left. Trade cancelled.`);
      this.players.delete(p.charId);
      this.invites.delete(p.charId);
    }
    if (this.byAccount.get(p.accountId) === p) this.byAccount.delete(p.accountId);
  }

  send(p, obj) {
    if (!p || !p.send || p.disconnected) return;
    try { p.send(obj); } catch { /* ignore */ }
  }

  savePlayer(p) {
    if (!p.hasChar || !p.charId) return;
    this.store.saveCharacter(p.accountId, {
      charId: p.charId, name: p.name, cls: p.cls, look: p.look, level: p.level, xp: p.xp, gold: p.gold,
      map: p.map, x: Math.round(p.x), y: Math.round(p.y), hp: Math.round(p.hp), mp: Math.round(p.mp),
      inventory: p.inventory, equipment: p.equipment, hotbar: p.hotbar, quests: p.quests,
      storage: p.storage, visited: p.visited
    });
    p.dirty = false;
  }

  saveAll() {
    for (const p of this.players.values()) if (p.dirty) this.savePlayer(p);
  }

  // ------------------------------------------------------------ serialization

  pubPlayer(p) {
    const s = baseStats(p);
    return {
      id: p.charId, name: p.name, cls: p.cls, look: p.look, equipment: p.equipment, level: p.level,
      x: Math.round(p.x), y: Math.round(p.y), dx: p.dx, dy: p.dy,
      hp: Math.round(p.hp), maxHp: s.maxHp, mp: Math.round(p.mp), maxMp: s.maxMp,
      dead: p.dead, moving: p.moving || false, shield: !!(p.shield && p.shield.until > this.now())
    };
  }

  selfInfo(p) {
    const s = baseStats(p);
    return {
      id: p.charId, name: p.name, cls: p.cls, look: p.look, level: p.level, xp: p.xp, xpNext: xpToNext(p.level),
      hp: Math.round(p.hp), maxHp: s.maxHp, mp: Math.round(p.mp), maxMp: s.maxMp,
      atk: Math.round(s.atk * 10) / 10, def: Math.round(s.def * 10) / 10, crit: s.crit, speed: s.speed, range: s.range,
      gold: p.gold, map: p.map, x: Math.round(p.x), y: Math.round(p.y),
      inventory: p.inventory, equipment: p.equipment, hotbar: p.hotbar, storage: p.storage,
      quests: this.questState(p), partyId: this.partyOf(p)?.id || null, dead: p.dead,
      maxLevel: MAX_LEVEL
    };
  }

  pushSelf(p) {
    p.dirty = true;
    this.send(p, { t: 'self', self: this.selfInfo(p) });
  }

  fx(mapId, obj) {
    for (const p of this.playersInMap(mapId)) this.send(p, { t: 'fx', ...obj });
  }

  notify(p, msg, kind = 'info') {
    this.send(p, { t: 'notify', msg, kind });
  }

  // ------------------------------------------------------------ messaging

  handle(p, msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    // A connection keeps the auth-time wrapper; resolve it to the real character when one exists.
    if (p && !p.hasChar) {
      const active = this.byAccount.get(p.accountId);
      if (active && active !== p) p = active;
    }
    try {
      if (msg.t === 'ping') return this.send(p, { t: 'pong', c: msg.c });
      if (!p.hasChar && msg.t !== 'createChar') return;
      switch (msg.t) {
        case 'createChar': return this.createCharacter(p, msg.name, msg.cls, msg.look);
        case 'move': return this.onMove(p, msg);
        case 'attack': return this.onAttack(p, msg);
        case 'skill': return this.onSkill(p, msg);
        case 'useItem': return this.onUseItem(p, msg);
        case 'equip': return this.onEquip(p, msg);
        case 'unequip': return this.onUnequip(p, msg);
        case 'hotbar': return this.onHotbar(p, msg);
        case 'rest': return this.onRest(p, msg);
        case 'buy': return this.onBuy(p, msg);
        case 'sell': return this.onSell(p, msg);
        case 'interact': return this.onInteract(p, msg);
        case 'questAccept': return this.onQuestAccept(p, msg);
        case 'questComplete': return this.onQuestComplete(p, msg);
        case 'storage': return this.onStorage(p, msg);
        case 'chat': return this.onChat(p, msg);
        case 'party': return this.onParty(p, msg);
        case 'inspect': return this.onInspect(p, msg);
        case 'trade': return this.onTrade(p, msg);
        case 'revive': return p.dead ? this.respawn(p) : null;
        default: return;
      }
    } catch (e) {
      console.error('handle error', msg.t, e);
      this.notify(p, 'Server error. Try again.', 'error');
    }
  }

  onMove(p, msg) {
    if (p.dead || !p.entered) return;
    const x = Number(msg.x), y = Number(msg.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const now = this.now();
    const dt = Math.min(1.0, Math.max(0.05, (now - p.lastMove.t) / 1000));
    const s = baseStats(p);
    const maxD = s.speed * dt * 1.9 + 28;
    const d = dist(p.x, p.y, x, y);
    if (d > maxD) return; // speed hack or big lag spike: ignore, next snap corrects
    if (isBlocked(p.map, x, y, RADIUS)) return;
    p.x = x; p.y = y;
    if (Number.isFinite(msg.dx) || Number.isFinite(msg.dy)) {
      const dx = Number(msg.dx) || 0, dy = Number(msg.dy) || 0;
      const m = Math.hypot(dx, dy);
      if (m > 0.01) { p.dx = dx / m; p.dy = dy / m; p.hasDir = true; }
    }
    p.moving = !!msg.moving;
    p.lastMove = { x, y, t: now };
  }

  nearestMonster(p, maxDist, preferId) {
    const list = this.maps[p.map];
    if (preferId) {
      const m = list.find(x => x.id === preferId && !x.dead);
      if (m && dist(p.x, p.y, m.x, m.y) - m.def.size <= maxDist) return m;
    }
    let best = null, bestD = Infinity;
    for (const m of list) {
      if (m.dead) continue;
      const d = dist(p.x, p.y, m.x, m.y) - m.def.size;
      if (d <= maxDist && d < bestD) { bestD = d; best = m; }
    }
    return best;
  }

  face(p, tx, ty) {
    const dx = tx - p.x, dy = ty - p.y, m = Math.hypot(dx, dy);
    if (m > 0.01) { p.dx = dx / m; p.dy = dy / m; p.hasDir = true; }
  }

  onAttack(p, msg) {
    if (p.dead || !p.entered) return;
    const now = this.now();
    const s = baseStats(p);
    if (now - p.lastAttack < s.attackCd * 1000) return;
    const m = this.nearestMonster(p, s.range, msg.targetId);
    p.lastAttack = now;
    p.lastCombat = now;
    if (!m) {
      this.fx(p.map, { kind: 'miss', by: p.charId, x: p.x, y: p.y, dx: p.dx, dy: p.dy, tx: p.x + p.dx * s.range * 0.85, ty: p.y + p.dy * s.range * 0.85, range: s.range });
      return;
    }
    this.face(p, m.x, m.y);
    const ranged = s.range > 120;
    let dmg = s.atk;
    const crit = this.random() < s.crit;
    if (crit) dmg *= 1.65;
    this.fx(p.map, { kind: ranged ? 'bolt' : 'slash', by: p.charId, x: p.x, y: p.y, tx: m.x, ty: m.y, cls: p.cls, color: CLASSES[p.cls].accent });
    this.hurtMonster(m, dmg, p, { crit });
  }

  onSkill(p, msg) {
    if (p.dead || !p.entered) return;
    const sk = SKILLS[msg.skill];
    if (!sk) return;
    const c = CLASSES[p.cls];
    if (!c.skills.includes(sk.id)) return;
    if (p.level < sk.lvl) return this.notify(p, `${sk.name} unlocks at level ${sk.lvl}.`, 'warn');
    const now = this.now();
    if ((p.cds[sk.id] || 0) > now) return;
    if (p.mp < sk.mp) return this.notify(p, 'Not enough mana.', 'warn');
    const s = baseStats(p);
    let target = null;
    if (['bolt', 'aoe_target', 'strike'].includes(sk.type)) {
      target = this.nearestMonster(p, sk.range + 20, msg.targetId);
      if (!target) return this.notify(p, 'No enemy in range.', 'warn');
    }
    let ally = null;
    if (sk.type === 'heal') {
      ally = this.pickAlly(p, 320);
      if (ally.p.hp >= ally.maxHp) return this.notify(p, 'Everyone is at full health.', 'warn');
    } else if (sk.type === 'shield') {
      ally = this.pickAlly(p, 320);
    }
    p.cds[sk.id] = now + sk.cd * 1000;
    p.mp -= sk.mp;
    p.lastCombat = now;
    p.dirty = true;
    const mapId = p.map;
    const crit = this.random() < s.crit;

    switch (sk.type) {
      case 'aoe_self': {
        this.fx(mapId, { kind: 'aoe', by: p.charId, x: p.x, y: p.y, r: sk.radius, color: sk.color });
        for (const m of this.maps[mapId]) {
          if (m.dead) continue;
          if (dist(p.x, p.y, m.x, m.y) - m.def.size <= sk.radius) {
            this.hurtMonster(m, s.atk * sk.mult, p, { crit, noFxBolt: true });
          }
        }
        break;
      }
      case 'bolt': {
        this.face(p, target.x, target.y);
        this.fx(mapId, { kind: 'bolt', by: p.charId, x: p.x, y: p.y, tx: target.x, ty: target.y, color: sk.color, big: true });
        this.hurtMonster(target, s.atk * sk.mult, p, { crit });
        break;
      }
      case 'aoe_target': {
        this.face(p, target.x, target.y);
        const cx = target.x, cy = target.y;
        this.fx(mapId, { kind: 'aoe', by: p.charId, x: cx, y: cy, r: sk.radius, color: sk.color });
        for (const m of this.maps[mapId]) {
          if (m.dead) continue;
          if (dist(cx, cy, m.x, m.y) - m.def.size <= sk.radius) {
            if (sk.slow) m.slowUntil = now + sk.slow * 1000;
            this.hurtMonster(m, s.atk * sk.mult, p, { crit, noFxBolt: true });
          }
        }
        break;
      }
      case 'strike': {
        this.face(p, target.x, target.y);
        this.fx(mapId, { kind: 'slash', by: p.charId, x: p.x, y: p.y, tx: target.x, ty: target.y, color: sk.color });
        this.hurtMonster(target, s.atk * sk.mult, p, { crit });
        if (!target.dead) target.poison = { dps: sk.poison + Math.round(s.atk * 0.2), until: now + sk.poisonDur * 1000, by: p.charId };
        break;
      }
      case 'dash': {
        if (!p.hasDir) {
          const near = this.nearestMonster(p, sk.dist + 40, msg.targetId);
          if (near) this.face(p, near.x, near.y);
          else { p.dx = 1; p.dy = 0; p.hasDir = true; }
        }
        let moved = 0;
        const step = 10;
        let hit = null;
        for (let i = 0; i < sk.dist / step; i++) {
          const nx = p.x + p.dx * step, ny = p.y + p.dy * step;
          if (isBlocked(mapId, nx, ny, RADIUS)) break;
          p.x = nx; p.y = ny; moved += step;
          if (!hit) hit = this.nearestMonster(p, 60);
        }
        p.lastMove = { x: p.x, y: p.y, t: now };
        this.fx(mapId, { kind: 'dash', by: p.charId, x: p.x, y: p.y, color: sk.color });
        if (hit) this.hurtMonster(hit, s.atk * sk.mult * 1.5, p, { crit });
        break;
      }
      case 'buff': {
        p.buffs.def = { amount: sk.amount, until: now + sk.dur * 1000 };
        const heal = Math.round(s.maxHp * (sk.healPct || 0));
        p.hp = Math.min(s.maxHp, p.hp + heal);
        this.fx(mapId, { kind: 'buff', by: p.charId, x: p.x, y: p.y, color: sk.color, amount: heal });
        break;
      }
      case 'heal': {
        const t = ally;
        const heal = Math.round((t.maxHp * sk.pct + sk.flat) * (t.healPower || 1));
        t.p.hp = Math.min(t.maxHp, t.p.hp + heal);
        t.p.dirty = true;
        this.fx(mapId, { kind: 'heal', by: p.charId, x: t.p.x, y: t.p.y, amount: heal, color: sk.color, target: t.p.charId });
        break;
      }
      case 'shield': {
        const t = ally;
        const amount = Math.round(t.maxHp * sk.pct + sk.flat);
        t.p.shield = { amount, until: now + sk.dur * 1000 };
        t.p.dirty = true;
        this.fx(mapId, { kind: 'shield', by: p.charId, x: t.p.x, y: t.p.y, color: sk.color, target: t.p.charId });
        break;
      }
      case 'radiance': {
        this.fx(mapId, { kind: 'aoe', by: p.charId, x: p.x, y: p.y, r: sk.radius, color: sk.color });
        const party = this.partyOf(p);
        for (const o of this.playersInMap(mapId)) {
          if (o.dead) continue;
          const sameParty = o.charId === p.charId || (party && party.members.has(o.charId));
          if (!sameParty || dist(p.x, p.y, o.x, o.y) > sk.radius) continue;
          const os = baseStats(o);
          const heal = Math.round(os.maxHp * sk.healPct * (p.healPower || 1));
          o.hp = Math.min(os.maxHp, o.hp + heal);
          o.dirty = true;
          this.fx(mapId, { kind: 'heal', x: o.x, y: o.y, amount: heal, color: sk.color, target: o.charId });
        }
        for (const m of this.maps[mapId]) {
          if (m.dead) continue;
          if (dist(p.x, p.y, m.x, m.y) - m.def.size <= sk.radius) this.hurtMonster(m, s.atk * sk.mult, p, { crit, noFxBolt: true });
        }
        break;
      }
    }
    this.pushSelf(p);
  }

  // Pick self or the most hurt party member nearby (for heals and shields).
  // The caster's healPower bonus applies to every ally, not only to self-heals.
  pickAlly(p, range) {
    const casterHealPower = CLASSES[p.cls].healPower || 1;
    const self = { p, maxHp: baseStats(p).maxHp, healPower: casterHealPower };
    let best = self, bestRatio = p.hp / self.maxHp;
    const party = this.partyOf(p);
    if (party) {
      for (const id of party.members) {
        if (id === p.charId) continue;
        const o = this.players.get(id);
        if (!o || o.map !== p.map || o.dead) continue;
        if (dist(p.x, p.y, o.x, o.y) > range) continue;
        const ratio = o.hp / baseStats(o).maxHp;
        if (ratio < bestRatio) { best = { p: o, maxHp: baseStats(o).maxHp, healPower: casterHealPower }; bestRatio = ratio; }
      }
    }
    return best;
  }

  // ------------------------------------------------------------ combat numbers

  hurtMonster(m, raw, attacker, opts = {}) {
    if (m.dead) return 0;
    const now = this.now();
    let dmg = raw;
    if (opts.crit) dmg *= 1.65;
    dmg = Math.max(1, Math.round(dmg - m.def.def * 0.5));
    if (opts.noAggro || attacker === null || attacker === undefined) {
      // still credit damage to attacker if given
    } else if (attacker && attacker.charId) {
      m.targetId = attacker.charId;
      if (m.state !== 'chase') m.state = 'chase';
      attacker.lastCombat = now;
    }
    m.hp -= dmg;
    this.fx(m.map, { kind: 'dmg', x: m.x, y: m.y, amount: dmg, crit: !!opts.crit, onMonster: true });
    if (m.hp <= 0) this.killMonster(m, attacker && attacker.charId ? attacker : null);
    return dmg;
  }

  killMonster(m, killer) {
    const now = this.now();
    m.dead = true; m.hp = 0; m.state = 'idle'; m.targetId = null; m.poison = null;
    m.respawnAt = now + m.def.respawn * 1000;
    this.fx(m.map, { kind: 'death', x: m.x, y: m.y, color: m.def.color, boss: !!m.def.boss });
    if (!killer) return;
    // credit: killer + party members on the same map within 600px
    const credit = [];
    credit.push(killer);
    const party = this.partyOf(killer);
    if (party) {
      for (const id of party.members) {
        if (id === killer.charId) continue;
        const o = this.players.get(id);
        if (!o || o.dead || o.map !== m.map) continue;
        if (dist(o.x, o.y, m.x, m.y) <= 600) credit.push(o);
      }
    }
    for (const c of credit) {
      this.grantXp(c, m.def.xp, `Defeated ${m.def.name}`);
      this.questKill(c, m.type);
    }
    // gold + drops to the killer
    const gold = Math.floor(m.def.gold[0] + this.random() * (m.def.gold[1] - m.def.gold[0] + 1));
    killer.gold += gold;
    killer.dirty = true;
    const lootNames = [];
    const bonus = CLASSES[killer.cls].lootBonus || 0;
    for (const drop of m.def.drops) {
      const chance = drop.chance + bonus * drop.chance;
      if (this.random() < chance) {
        if (this.addItem(killer, drop.item, 1)) lootNames.push(ITEMS[drop.item].name);
      }
    }
    if (m.def.boss) {
      this.broadcastWorld(`The Hollow King has fallen at the hands of ${killer.name}!`, 'system');
    }
    this.send(killer, { t: 'loot', gold, items: lootNames, xp: m.def.xp, name: m.def.name });
    if (lootNames.length) this.pushSelf(killer); else this.send(killer, { t: 'self', self: this.selfInfo(killer) });
  }

  hurtPlayer(p, raw, sourceName) {
    if (p.dead) return 0;
    const now = this.now();
    const s = baseStats(p);
    if (this.random() < (s.dodge || 0)) {
      this.fx(p.map, { kind: 'dodge', x: p.x, y: p.y, target: p.charId });
      return 0;
    }
    let dmg = Math.max(1, raw - s.def * 0.45);
    if (p.buffs.def && p.buffs.def.until > now) dmg *= (1 - p.buffs.def.amount);
    dmg = Math.max(1, Math.round(dmg));
    if (p.shield && p.shield.until > now) {
      const absorbed = Math.min(p.shield.amount, dmg);
      p.shield.amount -= absorbed;
      dmg -= absorbed;
      if (p.shield.amount <= 0) p.shield = null;
      if (absorbed > 0) this.fx(p.map, { kind: 'block', x: p.x, y: p.y, target: p.charId, amount: Math.round(absorbed) });
    }
    p.hp -= dmg;
    p.lastCombat = now;
    p.dirty = true;
    if (dmg > 0) this.fx(p.map, { kind: 'dmg', x: p.x, y: p.y, amount: dmg, target: p.charId, onPlayer: true });
    if (p.hp <= 0) {
      p.hp = 0; p.dead = true; p.respawnAt = now + RESPAWN_MS; p.moving = false;
      this.cancelTradesFor(p, 'Trade cancelled: you fell.');
      this.fx(p.map, { kind: 'playerDeath', target: p.charId, x: p.x, y: p.y, name: p.name });
      this.notify(p, `You fell to ${sourceName}. You will wake up at the entrance of this area in a moment.`, 'error');
      this.pushSelf(p);
    }
    return dmg;
  }

  respawn(p) {
    if (!p.dead) return;
    const s = baseStats(p);
    const map = MAPS[p.map];
    p.dead = false;
    p.x = map.spawn.x; p.y = map.spawn.y;
    p.hp = Math.round(s.maxHp * 0.6); p.mp = Math.round(s.maxMp * 0.6);
    p.lastMove = { x: p.x, y: p.y, t: this.now() };
    p.portalLock = this.now() + 1200;
    this.pushSelf(p);
    this.fx(p.map, { kind: 'respawn', x: p.x, y: p.y, target: p.charId });
    this.notify(p, 'You are back on your feet.', 'info');
  }

  // ------------------------------------------------------------ xp, items, quests

  grantXp(p, amount, reason = '') {
    if (!amount) return;
    p.xp += amount;
    p.dirty = true;
    let leveled = false;
    while (p.level < MAX_LEVEL && p.xp >= xpToNext(p.level)) {
      p.xp -= xpToNext(p.level);
      p.level++;
      leveled = true;
      const s = baseStats(p);
      p.hp = s.maxHp; p.mp = s.maxMp;
      const unlocked = CLASSES[p.cls].skills.map(id => SKILLS[id]).filter(sk => sk.lvl === p.level && sk.lvl > 1);
      this.fx(p.map, { kind: 'levelup', target: p.charId, x: p.x, y: p.y, level: p.level });
      this.notify(p, `Level up! You are now level ${p.level}.` + (unlocked.length ? ` New skill: ${unlocked[0].name}!` : ''), 'good');
    }
    if (p.level >= MAX_LEVEL) p.xp = Math.min(p.xp, xpToNext(MAX_LEVEL) - 1);
    this.send(p, { t: 'xp', amount, reason, leveled });
    this.pushSelf(p);
  }

  // Add items to a plain inventory array. Stacks up to 99 and opens new stacks as needed.
  _invAdd(inv, itemId, qty = 1) {
    const it = ITEMS[itemId];
    let left = qty;
    if (it.type !== 'gear') {
      for (const i of inv) {
        if (left <= 0) break;
        if (i.id === itemId && i.qty < 99) { const add = Math.min(99 - i.qty, left); i.qty += add; left -= add; }
      }
    }
    while (left > 0) {
      const add = it.type === 'gear' ? 1 : Math.min(99, left);
      inv.push({ id: itemId, qty: add });
      left -= add;
    }
  }

  _fits(inv, itemId, qty = 1) {
    if (!ITEMS[itemId]) return false;
    const copy = inv.map(i => ({ id: i.id, qty: i.qty }));
    this._invAdd(copy, itemId, qty);
    return copy.length <= BAG_SLOTS;
  }

  canAddItem(p, itemId, qty = 1) {
    return this._fits(p.inventory, itemId, qty);
  }

  addItem(p, itemId, qty = 1) {
    if (!ITEMS[itemId]) return false;
    if (!this._fits(p.inventory, itemId, qty)) { this.notify(p, 'Your bag is full!', 'warn'); return false; }
    this._invAdd(p.inventory, itemId, qty);
    p.dirty = true;
    return true;
  }

  removeItem(p, itemId, qty = 1) {
    const idx = p.inventory.findIndex(i => i.id === itemId);
    if (idx < 0 || p.inventory[idx].qty < qty) return false;
    p.inventory[idx].qty -= qty;
    if (p.inventory[idx].qty <= 0) p.inventory.splice(idx, 1);
    p.dirty = true;
    return true;
  }

  countItem(p, itemId) {
    return p.inventory.filter(i => i.id === itemId).reduce((a, i) => a + i.qty, 0);
  }

  onUseItem(p, msg) {
    if (p.dead) return;
    const item = ITEMS[msg.itemId];
    if (!item || item.type !== 'consumable') return;
    const idx = p.inventory.findIndex(i => i.id === msg.itemId);
    if (idx < 0) return;
    const s = baseStats(p);
    const needHp = !!item.heal && p.hp < s.maxHp;
    const needMp = !!item.mana && p.mp < s.maxMp;
    if (!needHp && !needMp) {
      const both = item.heal && item.mana;
      return this.notify(p, both ? 'Health and mana are already full.' : (item.heal ? 'Health is already full.' : 'Mana is already full.'), 'warn');
    }
    if (needHp) {
      p.hp = Math.min(s.maxHp, p.hp + item.heal);
      this.fx(p.map, { kind: 'heal', x: p.x, y: p.y, target: p.charId, amount: item.heal, color: '#9ff0a8' });
    }
    if (needMp) {
      p.mp = Math.min(s.maxMp, p.mp + item.mana);
      this.fx(p.map, { kind: 'mana', x: p.x, y: p.y, target: p.charId, amount: item.mana });
    }
    p.inventory[idx].qty--;
    if (p.inventory[idx].qty <= 0) p.inventory.splice(idx, 1);
    p.dirty = true;
    this.pushSelf(p);
  }

  onEquip(p, msg) {
    if (p.dead) return;
    const item = ITEMS[msg.itemId];
    if (!item || item.type !== 'gear') return;
    if (item.cls && item.cls !== p.cls) return this.notify(p, `Only a ${CLASSES[item.cls].name} can use this.`, 'warn');
    const idx = p.inventory.findIndex(i => i.id === msg.itemId);
    if (idx < 0) return;
    this.removeItem(p, msg.itemId, 1);
    const old = p.equipment[item.slot];
    if (old) this.addItem(p, old, 1);
    p.equipment[item.slot] = msg.itemId;
    const s = baseStats(p);
    p.hp = Math.min(p.hp, s.maxHp); p.mp = Math.min(p.mp, s.maxMp);
    p.dirty = true;
    this.pushSelf(p);
  }

  onUnequip(p, msg) {
    if (p.dead) return;
    const slot = msg.slot;
    if (!['weapon', 'armor', 'ring'].includes(slot)) return;
    const id = p.equipment[slot];
    if (!id) return;
    if (!this.canAddItem(p, id, 1)) return this.notify(p, 'Your bag is full!', 'warn');
    p.equipment[slot] = null;
    this.addItem(p, id, 1);
    const s = baseStats(p);
    p.hp = Math.min(p.hp, s.maxHp); p.mp = Math.min(p.mp, s.maxMp);
    p.dirty = true;
    this.pushSelf(p);
  }

  onHotbar(p, msg) {
    const slot = Number(msg.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot > 3) return;
    const id = msg.itemId;
    if (id && (!ITEMS[id] || ITEMS[id].type !== 'consumable')) return;
    if (id && !p.inventory.some(i => i.id === id)) return;
    p.hotbar[slot] = id || null;
    p.hotbar = p.hotbar.slice(0, 4);
    p.dirty = true;
    this.pushSelf(p);
  }

  npcNear(p, npcId, range = 125) {
    const npc = NPCS[npcId];
    if (!npc || npc.map !== p.map) return null;
    if (dist(p.x, p.y, npc.x, npc.y) > range) return null;
    return npc;
  }

  // Items in a shop that this character can use: neutral gear, plus gear for the character's class.
  shopFor(p, npc) {
    return (npc.shop || []).filter(id => {
      const it = ITEMS[id];
      return it && (!it.cls || it.cls === p.cls);
    });
  }

  // Gold cost to rest at the inn: more gold for more missing health and mana.
  restCost(p) {
    const s = baseStats(p);
    const missHp = Math.max(0, s.maxHp - p.hp) / s.maxHp;
    const missMp = Math.max(0, s.maxMp - p.mp) / s.maxMp;
    if (missHp <= 0 && missMp <= 0) return 0;
    const full = 8 + p.level * 2;
    return Math.max(1, Math.ceil((missHp * 0.65 + missMp * 0.35) * full));
  }

  onRest(p, msg) {
    if (p.dead) return;
    const npc = this.npcNear(p, msg.npcId);
    if (!npc || !npc.inn) return this.notify(p, 'Find the innkeeper to rest.', 'warn');
    const cost = this.restCost(p);
    if (cost <= 0) return this.notify(p, 'You are already well rested.', 'info');
    if (p.gold < cost) return this.notify(p, `You need ${cost} gold to rest.`, 'warn');
    const s = baseStats(p);
    p.gold -= cost;
    p.hp = s.maxHp; p.mp = s.maxMp;
    p.dirty = true;
    this.fx(p.map, { kind: 'heal', x: p.x, y: p.y, target: p.charId, amount: s.maxHp, color: '#ffd98a' });
    this.notify(p, `You rest at the inn. Health and mana are full. (-${cost} gold)`, 'good');
    this.pushSelf(p);
    this.sendDialog(p, npc);
  }

  // One dialog payload for every NPC talk, quest and rest update.
  sendDialog(p, npc) {
    this.send(p, {
      t: 'dialog', npcId: npc.id, lines: npc.lines, shop: npc.shop ? this.shopFor(p, npc) : null,
      storage: !!npc.storage, inn: !!npc.inn, restCost: npc.inn ? this.restCost(p) : 0,
      quests: this.npcQuestList(p, npc.id), selfQuests: this.questState(p)
    });
  }

  onBuy(p, msg) {
    if (p.dead) return;
    const item = ITEMS[msg.itemId];
    if (!item) return;
    const npc = this.npcNear(p, msg.npcId);
    if (!npc || !npc.shop || !npc.shop.includes(msg.itemId)) return this.notify(p, 'That item is not for sale here.', 'warn');
    if (item.cls && item.cls !== p.cls) return this.notify(p, `Only a ${CLASSES[item.cls].name} can use this.`, 'warn');
    const qty = Math.max(1, Math.min(10, Number(msg.qty) || 1));
    const cost = item.price * qty;
    if (p.gold < cost) return this.notify(p, 'You do not have enough gold.', 'warn');
    if (!this.addItem(p, msg.itemId, qty)) return;
    p.gold -= cost;
    p.dirty = true;
    this.notify(p, `Bought ${item.name}${qty > 1 ? ' x' + qty : ''} for ${cost} gold.`, 'good');
    this.pushSelf(p);
  }

  onSell(p, msg) {
    if (p.dead) return;
    const item = ITEMS[msg.itemId];
    if (!item) return;
    const npc = this.npcNear(p, msg.npcId);
    if (!npc || !npc.shop) return this.notify(p, 'No shopkeeper nearby.', 'warn');
    if (!(item.price > 0)) return this.notify(p, `${item.name} cannot be sold.`, 'warn');
    if (!this.removeItem(p, msg.itemId, 1)) return;
    const price = Math.max(1, Math.floor(item.price * 0.4));
    p.gold += price;
    p.dirty = true;
    this.notify(p, `Sold ${item.name} for ${price} gold.`, 'good');
    this.pushSelf(p);
  }

  onStorage(p, msg) {
    if (p.dead) return;
    const npc = this.npcNear(p, 'mira');
    if (!npc) return this.notify(p, 'Mira is not nearby.', 'warn');
    const item = ITEMS[msg.itemId];
    if (!item) return;
    const qty = Math.max(1, Math.min(99, Number(msg.qty) || 1));
    if (msg.action === 'deposit') {
      if (!this.removeItem(p, msg.itemId, qty)) return;
      let left = qty;
      for (const st of p.storage) {
        if (left <= 0) break;
        if (st.id === msg.itemId && st.qty < 99) { const add = Math.min(99 - st.qty, left); st.qty += add; left -= add; }
      }
      while (left > 0) {
        const add = item.type === 'gear' ? 1 : Math.min(99, left);
        p.storage.push({ id: msg.itemId, qty: add });
        left -= add;
      }
    } else if (msg.action === 'withdraw') {
      const st = p.storage.find(i => i.id === msg.itemId);
      if (!st || st.qty < qty) return;
      if (!this._fits(p.inventory, msg.itemId, qty)) return this.notify(p, 'Your bag is full!', 'warn');
      st.qty -= qty;
      if (st.qty <= 0) p.storage.splice(p.storage.indexOf(st), 1);
      this._invAdd(p.inventory, msg.itemId, qty);
    }
    p.dirty = true;
    this.pushSelf(p);
  }

  onInteract(p, msg) {
    if (p.dead) return;
    const npc = this.npcNear(p, msg.npcId);
    if (!npc) return this.notify(p, 'Walk closer to talk.', 'warn');
    // talk steps
    let changed = false;
    for (const [qid, q] of Object.entries(p.quests)) {
      if (q.status !== 'active') continue;
      const def = QUESTS[qid];
      def.steps.forEach((st, i) => {
        if (st.type === 'talk' && st.npc === npc.id && !(q.progress[i]?.cur >= 1)) {
          q.progress[i] = { cur: 1 }; changed = true;
        }
      });
    }
    if (changed) this.pushSelf(p);
    this.sendDialog(p, npc);
  }

  questStateOne(p, qid) {
    const def = QUESTS[qid];
    const q = p.quests[qid];
    if (q) {
      if (q.status === 'done') return 'done';
      const steps = def.steps.map((st, i) => this.stepProgress(p, q, st, i));
      return steps.every(s => s.cur >= s.need) ? 'ready' : 'active';
    }
    if (def.minLvl > p.level) return 'locked_level';
    if (def.requires && p.quests[def.requires]?.status !== 'done') return 'locked';
    return 'available';
  }

  stepProgress(p, q, st, i) {
    let cur = q.progress?.[i]?.cur || 0;
    if (st.type === 'collect') cur = Math.min(st.count, this.countItem(p, st.item));
    return { type: st.type, text: st.text, cur, need: st.count || 1 };
  }

  questState(p) {
    const out = {};
    for (const qid of Object.keys(p.quests)) {
      const def = QUESTS[qid];
      const q = p.quests[qid];
      const steps = def.steps.map((st, i) => this.stepProgress(p, q, st, i));
      out[qid] = {
        status: q.status === 'done' ? 'done' : (steps.every(s => s.cur >= s.need) ? 'ready' : 'active'),
        steps
      };
    }
    return out;
  }

  onQuestAccept(p, msg) {
    const def = QUESTS[msg.questId];
    if (!def) return;
    const npc = this.npcNear(p, def.giver);
    if (!npc) return this.notify(p, 'Speak with the quest giver first.', 'warn');
    if (p.quests[def.id]) return;
    const state = this.questStateOne(p, def.id);
    if (state === 'locked_level') return this.notify(p, `Reach level ${def.minLvl} first.`, 'warn');
    if (state === 'locked') return this.notify(p, 'Finish the earlier quest first.', 'warn');
    const progress = def.steps.map(st => ({ cur: 0 }));
    def.steps.forEach((st, i) => {
      if (st.type === 'visit' && p.map === st.map) progress[i].cur = 1;
    });
    p.quests[def.id] = { status: 'active', progress };
    p.dirty = true;
    this.notify(p, `Quest accepted: ${def.name}`, 'good');
    this.pushSelf(p);
    this.sendDialog(p, npc);
  }

  npcQuestList(p, npcId) {
    const quests = [];
    for (const qid of Object.keys(QUESTS)) {
      const def = QUESTS[qid];
      if (def.giver !== npcId) continue;
      quests.push({ id: qid, state: this.questStateOne(p, qid) });
    }
    return quests;
  }

  onQuestComplete(p, msg) {
    const def = QUESTS[msg.questId];
    if (!def) return;
    const q = p.quests[def.id];
    if (!q || q.status !== 'active') return;
    const npc = this.npcNear(p, def.giver);
    if (!npc) return this.notify(p, 'Speak with the quest giver first.', 'warn');
    const state = this.questStateOne(p, def.id);
    if (state !== 'ready') return this.notify(p, 'The quest is not finished yet.', 'warn');
    // Check bag space for every item reward before anything is taken or marked done.
    const r = def.rewards;
    const rewardItems = [];
    if (r.items) for (const [id, qty] of r.items) rewardItems.push([id, qty]);
    if (r.classWeapon) rewardItems.push([classWeapon(p.cls, r.classWeapon), 1]);
    const probe = p.inventory.map(i => ({ id: i.id, qty: i.qty }));
    for (const st of def.steps) {
      if (st.type !== 'collect') continue;
      const slot = probe.find(i => i.id === st.item);
      if (slot) { slot.qty -= st.count; if (slot.qty <= 0) probe.splice(probe.indexOf(slot), 1); }
    }
    for (const [id, qty] of rewardItems) {
      if (!this._fits(probe, id, qty)) return this.notify(p, 'Your bag is full! Make room for the quest reward first.', 'warn');
      this._invAdd(probe, id, qty);
    }
    // take collection items
    for (const st of def.steps) if (st.type === 'collect') this.removeItem(p, st.item, st.count);
    q.status = 'done';
    p.dirty = true;
    if (r.gold) p.gold += r.gold;
    if (r.items) for (const [id, qty] of r.items) this.addItem(p, id, qty);
    if (r.classWeapon) this.addItem(p, classWeapon(p.cls, r.classWeapon), 1);
    this.notify(p, `Quest complete: ${def.name}! Reward: ${r.xp} XP, ${r.gold} gold.`, 'good');
    this.pushSelf(p);
    if (r.xp) this.grantXp(p, r.xp, `Quest: ${def.name}`);
    this.sendDialog(p, npc);
  }

  questKill(p, monsterType) {
    if (!p.quests) return;
    let changed = false;
    for (const [qid, q] of Object.entries(p.quests)) {
      if (q.status !== 'active') continue;
      const def = QUESTS[qid];
      def.steps.forEach((st, i) => {
        if (st.type === 'kill' && st.monster === monsterType) {
          const cur = q.progress?.[i]?.cur || 0;
          if (cur < st.count) {
            q.progress[i] = { cur: cur + 1 };
            changed = true;
            if (cur + 1 >= st.count) this.notify(p, `Quest ready to turn in: ${def.name}`, 'good');
          }
        }
      });
    }
    if (changed) { p.dirty = true; this.pushSelf(p); }
  }

  travel(p, portal) {
    const now = this.now();
    p.map = portal.to;
    p.x = portal.tx; p.y = portal.ty;
    p.lastMove = { x: p.x, y: p.y, t: now };
    p.portalLock = now + 900;
    p.moving = false;
    this.cancelTradesFor(p, 'Trade cancelled: you changed area.');
    p.visited[p.map] = true;
    let changed = false;
    for (const [qid, q] of Object.entries(p.quests)) {
      if (q.status !== 'active') continue;
      QUESTS[qid].steps.forEach((st, i) => {
        if (st.type === 'visit' && st.map === p.map && !(q.progress[i]?.cur >= 1)) { q.progress[i] = { cur: 1 }; changed = true; }
      });
    }
    const map = MAPS[p.map];
    this.send(p, {
      t: 'travel', mapId: p.map, x: p.x, y: p.y,
      mapInfo: { id: map.id, name: map.name, safe: !!map.safe },
      players: this.playersInMap(p.map).map(o => this.pubPlayer(o)),
      monsters: this.maps[p.map].filter(m => !m.dead).map(m => ({
        id: m.id, type: m.type, x: Math.round(m.x), y: Math.round(m.y), hp: m.hp, maxHp: m.maxHp, dead: false
      }))
    });
    if (changed) this.pushSelf(p);
    this.notify(p, `Entered ${map.name}`, 'info');
  }

  // ------------------------------------------------------------ chat

  onChat(p, msg) {
    const now = this.now();
    if (now - (this.lastChatAt.get(p.charId) || 0) < 700) return;
    this.lastChatAt.set(p.charId, now);
    const text = String(msg.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 160);
    if (!text) return;
    const channel = msg.channel === 'party' ? 'party' : 'world';
    if (channel === 'party') {
      const party = this.partyOf(p);
      if (!party) return this.notify(p, 'You are not in a party.', 'warn');
      const entry = { channel: 'party', from: p.name, cls: p.cls, text, at: now };
      for (const id of party.members) {
        const o = this.players.get(id);
        if (o) this.send(o, { t: 'chat', ...entry });
      }
    } else {
      this.broadcastWorld(text, 'player', p);
    }
  }

  broadcastWorld(text, kind = 'player', from = null) {
    const entry = { channel: 'world', from: from ? from.name : 'System', cls: from ? from.cls : null, text, at: this.now(), kind };
    this.worldChat.push(entry);
    if (this.worldChat.length > 50) this.worldChat.shift();
    for (const o of this.players.values()) if (o.entered) this.send(o, { t: 'chat', ...entry });
  }

  // ------------------------------------------------------------ parties

  partyOf(p) {
    for (const party of this.parties.values()) if (party.members.has(p.charId)) return party;
    return null;
  }

  partySnap(p) {
    const party = this.partyOf(p);
    if (!party) return null;
    const members = [];
    for (const id of party.members) {
      const o = this.players.get(id);
      if (!o) continue;
      const s = baseStats(o);
      members.push({
        id: o.charId, name: o.name, cls: o.cls, level: o.level,
        hp: Math.round(o.hp), maxHp: s.maxHp, mp: Math.round(o.mp), maxMp: s.maxMp,
        map: o.map, dead: o.dead, online: true, leader: party.leader === o.charId
      });
    }
    return { id: party.id, leader: party.leader, members };
  }

  pushParty(party) {
    if (!party) return;
    for (const id of party.members) {
      const o = this.players.get(id);
      if (!o) continue;
      this.send(o, { t: 'party', party: this.partySnap(o) });
      this.send(o, { t: 'self', self: this.selfInfo(o) });
    }
  }

  onParty(p, msg) {
    switch (msg.action) {
      case 'create': {
        this.leaveParty(p, true);
        const party = { id: this.nextPartyId++, leader: p.charId, members: new Set([p.charId]) };
        this.parties.set(party.id, party);
        this.notify(p, 'Party created. Invite your friends by name.', 'good');
        this.pushParty(party);
        break;
      }
      case 'invite': {
        const party = this.partyOf(p);
        if (!party) return this.notify(p, 'Create a party first.', 'warn');
        if (party.members.size >= 8) return this.notify(p, 'Party is full (8 players).', 'warn');
        const name = String(msg.name || '').trim().toLowerCase();
        let target = null;
        for (const o of this.players.values()) if (o.entered && o.name && o.name.toLowerCase() === name) target = o;
        if (!target) return this.notify(p, 'No player with that name is online.', 'warn');
        if (target.charId === p.charId) return;
        if (this.partyOf(target)) return this.notify(p, `${target.name} is already in a party.`, 'warn');
        this.invites.set(target.charId, { partyId: party.id, fromId: p.charId, fromName: p.name, at: this.now() });
        this.send(target, { t: 'partyInvite', fromId: p.charId, fromName: p.name, partySize: party.members.size });
        this.notify(p, `Invited ${target.name}.`, 'good');
        break;
      }
      case 'accept': {
        const inv = this.invites.get(p.charId);
        if (!inv) return this.notify(p, 'No party invite to accept.', 'warn');
        this.invites.delete(p.charId);
        if (this.now() - inv.at > 60000) return this.notify(p, 'That invite has expired.', 'warn');
        const party = this.parties.get(inv.partyId);
        if (!party) return this.notify(p, 'That party no longer exists.', 'warn');
        if (party.members.size >= 8) return this.notify(p, 'That party is full.', 'warn');
        this.leaveParty(p, true);
        party.members.add(p.charId);
        for (const id of party.members) {
          const o = this.players.get(id);
          if (o) this.notify(o, `${p.name} joined the party.`, 'info');
        }
        this.pushParty(party);
        break;
      }
      case 'decline': {
        const inv = this.invites.get(p.charId);
        if (inv) { this.invites.delete(p.charId); this.notify(p, 'Invite declined.', 'info'); }
        break;
      }
      case 'leave': {
        this.leaveParty(p, false);
        break;
      }
      case 'kick': {
        const party = this.partyOf(p);
        if (!party || party.leader !== p.charId) return;
        const name = String(msg.name || '').trim().toLowerCase();
        for (const id of [...party.members]) {
          const o = this.players.get(id);
          if (o && id !== p.charId && o.name.toLowerCase() === name) {
            this.leaveParty(o, false);
            break;
          }
        }
        break;
      }
    }
  }

  leaveParty(p, silent) {
    const party = this.partyOf(p);
    if (!party) return;
    party.members.delete(p.charId);
    this.invites.delete(p.charId);
    if (party.members.size === 0) {
      this.parties.delete(party.id);
    } else {
      if (party.leader === p.charId) party.leader = [...party.members][0];
      for (const id of party.members) {
        const o = this.players.get(id);
        if (o && !silent) this.notify(o, `${p.name} left the party.`, 'info');
      }
      this.pushParty(party);
    }
    if (!silent) {
      this.send(p, { t: 'party', party: null });
      this.send(p, { t: 'self', self: this.selfInfo(p) });
    } else {
      // remove reference from the leaving player's view
      this.send(p, { t: 'party', party: null });
    }
  }

  // ------------------------------------------------------------ inspect & trade

  // What another player sees when they tap your character in the world.
  profileInfo(o, viewer) {
    const s = baseStats(o);
    return {
      id: o.charId, name: o.name, cls: o.cls, level: o.level,
      hp: Math.round(o.hp), maxHp: s.maxHp, mp: Math.round(o.mp), maxMp: s.maxMp,
      xp: o.xp, xpNext: xpToNext(o.level),
      atk: Math.round(s.atk * 10) / 10, def: Math.round(s.def * 10) / 10, crit: s.crit, speed: s.speed, range: s.range,
      equipment: o.equipment || {}, dead: !!o.dead, map: o.map,
      sameMap: !!(viewer && o.map === viewer.map), party: !!this.partyOf(o)
    };
  }

  onInspect(p, msg) {
    if (!p || !p.hasChar) return;
    const target = this.players.get(Number(msg.targetId));
    if (!target || !target.hasChar || !target.entered) return this.notify(p, 'That player is not here.', 'warn');
    this.send(p, { t: 'profile', profile: this.profileInfo(target, p) });
  }

  tradeOf(p) {
    const id = this.tradeByChar.get(p.charId);
    return id ? this.trades.get(id) || null : null;
  }

  pushTrade(tr) {
    for (const [me, other] of [[tr.a, tr.b], [tr.b, tr.a]]) {
      const p = this.players.get(me), o = this.players.get(other);
      if (!p || !o) continue;
      this.send(p, { t: 'trade', trade: {
        id: tr.id, myId: me, partnerId: o.charId,
        partner: { id: o.charId, name: o.name, cls: o.cls, level: o.level },
        mine: tr.offer[me], theirs: tr.offer[other]
      } });
    }
  }

  endTrade(tr, msg, good = false) {
    if (!this.trades.has(tr.id)) return;
    this.trades.delete(tr.id);
    for (const id of [tr.a, tr.b]) {
      if (this.tradeByChar.get(id) === tr.id) this.tradeByChar.delete(id);
      const p = this.players.get(id);
      if (!p) continue;
      const other = this.players.get(id === tr.a ? tr.b : tr.a);
      const text = typeof msg === 'function' ? msg(p, other) : msg;
      this.send(p, { t: 'tradeEnd', msg: text, good });
    }
  }

  // Cancel the trade and any trade request that involves p.
  cancelTradesFor(p, msg = 'Trade cancelled.') {
    const tr = this.tradeOf(p);
    if (tr) this.endTrade(tr, msg);
    this.tradeInvites.delete(p.charId);
    for (const [k, inv] of [...this.tradeInvites]) if (inv.fromId === p.charId) this.tradeInvites.delete(k);
  }

  onTrade(p, msg) {
    const now = this.now();
    switch (msg.action) {
      case 'request': {
        if (p.dead) return this.notify(p, 'You cannot trade while down.', 'warn');
        const target = this.players.get(Number(msg.targetId));
        if (!target || !target.entered || target.charId === p.charId) return;
        if (target.map !== p.map) return this.notify(p, `${target.name} is not in this area.`, 'warn');
        if (target.dead) return this.notify(p, `${target.name} is down right now.`, 'warn');
        if (this.tradeOf(p) || this.tradeOf(target)) return this.notify(p, 'One of you is already trading.', 'warn');
        this.tradeInvites.set(target.charId, { fromId: p.charId, at: now });
        this.send(target, { t: 'tradeInvite', fromId: p.charId, fromName: p.name });
        this.notify(p, `Trade request sent to ${target.name}.`, 'info');
        break;
      }
      case 'accept': {
        const inv = this.tradeInvites.get(p.charId);
        if (!inv) return this.notify(p, 'No trade request to accept.', 'warn');
        this.tradeInvites.delete(p.charId);
        if (now - inv.at > 30000) return this.notify(p, 'That trade request has expired.', 'warn');
        const from = this.players.get(inv.fromId);
        if (!from || !from.entered || from.disconnected) return this.notify(p, 'That player is no longer here.', 'warn');
        if (from.map !== p.map) return this.notify(p, `${from.name} is not in this area.`, 'warn');
        if (from.dead || p.dead) return this.notify(p, 'You cannot trade while down.', 'warn');
        if (this.tradeOf(p) || this.tradeOf(from)) return this.notify(p, 'One of you is already trading.', 'warn');
        const tr = { id: this.nextTradeId++, a: from.charId, b: p.charId, offer: {} };
        tr.offer[from.charId] = { items: {}, gold: 0, locked: false };
        tr.offer[p.charId] = { items: {}, gold: 0, locked: false };
        this.trades.set(tr.id, tr);
        this.tradeByChar.set(from.charId, tr.id);
        this.tradeByChar.set(p.charId, tr.id);
        this.pushTrade(tr);
        break;
      }
      case 'decline': {
        const inv = this.tradeInvites.get(p.charId);
        if (!inv) return;
        this.tradeInvites.delete(p.charId);
        const from = this.players.get(inv.fromId);
        if (from) this.notify(from, `${p.name} declined the trade.`, 'info');
        break;
      }
      case 'cancel': {
        const tr = this.tradeOf(p);
        if (!tr) return;
        this.endTrade(tr, `${p.name} cancelled the trade.`);
        break;
      }
      case 'add': {
        const tr = this.tradeOf(p);
        if (!tr) return;
        const offer = tr.offer[p.charId];
        if (offer.locked) return this.notify(p, 'You are ready. Press "Not ready" to change your offer.', 'warn');
        const id = msg.itemId;
        if (!ITEMS[id]) return;
        const already = offer.items[id] || 0;
        if (this.countItem(p, id) - already <= 0) return this.notify(p, 'You have no more of that item to offer.', 'warn');
        if (ITEMS[id].type === 'gear' && already >= 1) return this.notify(p, 'You can only offer one of that item.', 'warn');
        offer.items[id] = already + 1;
        this.pushTrade(tr);
        break;
      }
      case 'remove': {
        const tr = this.tradeOf(p);
        if (!tr) return;
        const offer = tr.offer[p.charId];
        if (offer.locked) return this.notify(p, 'You are ready. Press "Not ready" to change your offer.', 'warn');
        const id = msg.itemId;
        if (!offer.items[id]) return;
        offer.items[id] -= 1;
        if (offer.items[id] <= 0) delete offer.items[id];
        this.pushTrade(tr);
        break;
      }
      case 'gold': {
        const tr = this.tradeOf(p);
        if (!tr) return;
        const offer = tr.offer[p.charId];
        if (offer.locked) return this.notify(p, 'You are ready. Press "Not ready" to change your offer.', 'warn');
        const amount = Math.floor(Number(msg.amount));
        offer.gold = Number.isFinite(amount) ? Math.max(0, Math.min(p.gold, amount)) : 0;
        this.pushTrade(tr);
        break;
      }
      case 'lock': {
        const tr = this.tradeOf(p);
        if (!tr) return;
        const offer = tr.offer[p.charId];
        if (!msg.locked) { offer.locked = false; this.pushTrade(tr); break; }
        // Drop anything that is no longer in the bag, so nobody offers what they do not have.
        let changed = false;
        for (const [id, qty] of Object.entries(offer.items)) {
          const have = this.countItem(p, id);
          if (have < qty) { if (have > 0) offer.items[id] = have; else delete offer.items[id]; changed = true; }
        }
        if (offer.gold > p.gold) { offer.gold = p.gold; changed = true; }
        if (changed) this.notify(p, 'Some items were no longer in your bag and were removed from the offer.', 'warn');
        offer.locked = true;
        const otherId = tr.a === p.charId ? tr.b : tr.a;
        if (tr.offer[otherId].locked) return this.executeTrade(tr);
        this.pushTrade(tr);
        const other = this.players.get(otherId);
        if (other) this.notify(other, `${p.name} is ready.`, 'info');
        break;
      }
      default: return;
    }
  }

  executeTrade(tr) {
    const a = this.players.get(tr.a), b = this.players.get(tr.b);
    if (!a || !b || a.disconnected || b.disconnected) return this.endTrade(tr, 'Trade cancelled: a player left.');
    const oa = tr.offer[tr.a], ob = tr.offer[tr.b];
    // Each side must still hold what it is giving (theirs = what the other player hands over).
    for (const [p, mine] of [[a, oa], [b, ob]]) {
      if (mine.gold > p.gold) return this.endTrade(tr, 'Trade cancelled: not enough gold.');
      for (const [id, qty] of Object.entries(mine.items)) if (this.countItem(p, id) < qty) return this.endTrade(tr, 'Trade cancelled: an item is missing.');
    }
    // Swap; put both bags and gold back if a bag turns out to be full.
    const snapA = JSON.stringify(a.inventory), snapB = JSON.stringify(b.inventory);
    const goldA = a.gold, goldB = b.gold;
    let ok = true;
    for (const [p, mine] of [[a, oa], [b, ob]]) {
      for (const [id, qty] of Object.entries(mine.items)) if (!this.removeItem(p, id, qty)) { ok = false; break; }
      if (!ok) break;
    }
    if (ok) {
      for (const [p, mine, theirs] of [[a, oa, ob], [b, ob, oa]]) {
        for (const [id, qty] of Object.entries(theirs.items)) if (!this.addItem(p, id, qty)) { ok = false; break; }
        if (!ok) break;
        p.gold = p.gold - mine.gold + theirs.gold;
      }
    }
    if (!ok) {
      a.inventory = JSON.parse(snapA); a.gold = goldA;
      b.inventory = JSON.parse(snapB); b.gold = goldB;
      return this.endTrade(tr, 'Trade cancelled: a bag is full.');
    }
    this.endTrade(tr, (p, other) => `Trade with ${other ? other.name : 'player'} complete.`, true);
    this.pushSelf(a); this.pushSelf(b);
  }
}
