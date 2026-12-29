// Unit tests for the Emberglen world logic. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../db.js';
import { World } from '../world.js';
import { MAPS, NPCS, QUESTS, MONSTERS, SKILLS } from '../../public/shared/data.js';

function setup(opts = {}) {
  const store = new Store(':memory:');
  let clock = 1_000_000;
  const world = new World(store, { now: () => clock, ...opts });
  const inboxes = new Map();
  let nextConn = 1;
  function connect(username, password, { register = true } = {}) {
    let account;
    if (register) {
      const r = store.createAccount(username, password);
      assert.equal(r.ok, true);
      account = { accountId: r.accountId, username };
    } else {
      account = store.verifyAccount(username, password);
      assert.ok(account);
    }
    const id = nextConn++;
    const inbox = [];
    inboxes.set(id, inbox);
    const p = world.attach(account, (m) => inbox.push(m), () => {});
    return { p, inbox, advance: (ms) => { clock += ms; }, get now() { return clock; } };
  }
  return { store, world, connect, get now() { return clock; }, advance: (ms) => { clock += ms; } };
}

// Create an account, character, and return a helper that keeps the client connected.
function makePlayer(env, username, cls = 'warrior', charName = username) {
  const c = env.connect(username, 'secret1');
  if (!c.p.hasChar) {
    c.p.send({ t: 'createChar', name: charName, cls }); // auth player has .send bound to inbox
    worldHandle(env, c.p, { t: 'createChar', name: charName, cls });
  }
  const p = env.world.byAccount.get(c.p.accountId);
  c.p = p;
  return c;
}
function worldHandle(env, p, msg) { env.world.handle(p, msg); }

test('account register, create character, and login', () => {
  const env = setup();
  const c = makePlayer(env, 'ana', 'mage', 'Ana');
  assert.equal(c.p.name, 'Ana');
  assert.equal(c.p.cls, 'mage');
  assert.equal(c.p.map, 'town');
  assert.ok(c.inbox.some(m => m.t === 'welcome'));
  // a wrong password fails
  assert.equal(env.store.verifyAccount('ana', 'nope'), null);
  // duplicate username fails
  assert.equal(env.store.createAccount('ana', 'other').ok, false);
});

test('character progress is saved and restored', () => {
  const env = setup();
  const c = makePlayer(env, 'ben', 'warrior', 'Ben');
  c.p.gold = 999;
  env.world.addItem(c.p, 'small_hp', 2);
  env.world.savePlayer(c.p);
  const data = env.store.getCharacter(c.p.accountId);
  assert.equal(data.gold, 999);
  assert.equal(data.name, 'Ben');
  c.p.disconnected = true; // simulate close
  const again = env.connect('ben', 'secret1', { register: false });
  const p2 = env.world.byAccount.get(again.p.accountId);
  assert.equal(p2.gold, 999);
  assert.equal(p2.inventory.find(i => i.id === 'small_hp').qty, 5);
});

test('server rejects movement that is too fast or into walls', () => {
  const env = setup();
  const c = makePlayer(env, 'cara', 'thief', 'Cara');
  const p = c.p;
  const start = { x: p.x, y: p.y };
  env.advance(200);
  env.world.handle(p, { t: 'move', x: start.x + 900, y: start.y }); // too far
  assert.equal(p.x, start.x);
  env.world.handle(p, { t: 'move', x: start.x + 40, y: start.y });
  assert.equal(p.x, start.x + 40);
  // wall: town entrance hall building at 520..760, 250..386
  env.advance(2000);
  env.world.handle(p, { t: 'move', x: 640, y: 300 });
  assert.equal(p.y, start.y); // blocked by the hall wall, stays put
});

test('messages sent through the auth-time player reference still work after character creation', () => {
  const env = setup();
  const r = env.store.createAccount('rita', 'secret1');
  const inbox = [];
  const wrapper = env.world.attach({ accountId: r.accountId, username: 'rita' }, (m) => inbox.push(m), () => {});
  env.world.handle(wrapper, { t: 'createChar', name: 'Rita', cls: 'mage' });
  assert.equal(wrapper.hasChar, false); // the socket keeps this object
  const startX = env.world.byAccount.get(r.accountId).x;
  env.advance(200);
  // the server passes the same wrapper object to handle() for every later message
  env.world.handle(wrapper, { t: 'move', x: startX + 30, y: env.world.byAccount.get(r.accountId).y });
  assert.equal(env.world.byAccount.get(r.accountId).x, startX + 30);
  env.world.handle(wrapper, { t: 'interact', npcId: 'pip' });
  assert.ok(inbox.some(m => m.t === 'dialog' && m.npcId === 'pip'));
});

test('killing a monster gives xp, gold and quest progress; level up works', () => {
  const env = setup({ random: () => 0.01 });
  const c = makePlayer(env, 'dov', 'warrior', 'Dov');
  const p = c.p;
  // accept the slime quest directly (bypasses NPC distance for this unit test)
  p.quests.q_slimes = { status: 'active', progress: [{ cur: 0 }] };
  const slime = env.world.maps.wilds.find(m => m.type === 'slime');
  p.map = 'wilds'; p.x = slime.x + 20; p.y = slime.y;
  const xpBefore = p.xp, goldBefore = p.gold;
  env.world.killMonster(slime, p);
  assert.equal(slime.dead, true);
  assert.equal(p.gold, goldBefore + 2);
  assert.equal(p.xp, xpBefore + MONSTERS.slime.xp);
  assert.equal(p.quests.q_slimes.progress[0].cur, 1);
  assert.ok(c.inbox.some(m => m.t === 'loot'));
  // grant a lot of xp to force a level up
  env.world.grantXp(p, 5000);
  assert.ok(p.level > 1);
  assert.ok(c.inbox.filter(m => m.t === 'notify').some(m => m.msg.includes('Level up')));
});

test('skills unlock by level and spend mana', () => {
  const env = setup({ random: () => 0.5 });
  const c = makePlayer(env, 'eve', 'mage', 'Eve');
  const p = c.p;
  const slime = env.world.maps.wilds.find(m => m.type === 'slime');
  p.map = 'wilds'; p.x = slime.x + 100; p.y = slime.y;
  // frost_ring needs level 5
  env.world.handle(p, { t: 'skill', skill: 'frost_ring' });
  assert.ok(c.inbox.some(m => m.t === 'notify' && m.msg.includes('unlocks at level 5')));
  // ember_bolt works at level 1
  const mpBefore = p.mp, hpBefore = slime.hp;
  env.world.handle(p, { t: 'skill', skill: 'ember_bolt', targetId: slime.id });
  assert.equal(p.mp, mpBefore - SKILLS.ember_bolt.mp);
  assert.ok(slime.hp < hpBefore);
  // not enough mana
  p.mp = 0;
  env.advance(2000);
  c.inbox.length = 0;
  env.world.handle(p, { t: 'skill', skill: 'ember_bolt' });
  assert.ok(c.inbox.some(m => m.t === 'notify' && m.msg.includes('Not enough mana')));
});

test('party members on the same map share xp; party chat reaches members only', () => {
  const env = setup({ random: () => 0.01 });
  const a = makePlayer(env, 'fay', 'warrior', 'Fay');
  const b = makePlayer(env, 'gus', 'priest', 'Gus');
  const s = makePlayer(env, 'hal', 'thief', 'Hal');
  env.world.handle(a.p, { t: 'party', action: 'create' });
  env.world.handle(a.p, { t: 'party', action: 'invite', name: 'Gus' });
  env.world.handle(b.p, { t: 'party', action: 'accept', fromId: a.p.charId });
  assert.equal(env.world.partyOf(a.p).members.size, 2);
  assert.ok(!env.world.partyOf(s.p));
  for (const p of [a.p, b.p]) { p.map = 'wilds'; }
  const slime = env.world.maps.wilds.find(m => m.type === 'slime');
  a.p.x = slime.x + 10; a.p.y = slime.y;
  b.p.x = slime.x + 40; b.p.y = slime.y;
  const bXp = b.p.xp;
  env.world.killMonster(slime, a.p);
  assert.equal(b.p.xp, bXp + MONSTERS.slime.xp);
  // party chat
  a.inbox.length = 0; b.inbox.length = 0; s.inbox.length = 0;
  env.advance(1000);
  env.world.handle(a.p, { t: 'chat', channel: 'party', text: 'pull the slime' });
  assert.ok(b.inbox.some(m => m.t === 'chat' && m.channel === 'party' && m.text === 'pull the slime'));
  assert.ok(!s.inbox.some(m => m.t === 'chat'));
});

test('quest flow: accept at the giver, collect items, turn in for rewards', () => {
  const env = setup();
  const c = makePlayer(env, 'ivy', 'warrior', 'Ivy');
  const p = c.p;
  // too far from Hana: accept must fail
  env.world.handle(p, { t: 'questAccept', questId: 'q_herbs' });
  assert.equal(p.quests.q_herbs, undefined);
  // stand at Hana
  p.x = NPCS.hana.x; p.y = NPCS.hana.y + 30;
  env.world.handle(p, { t: 'interact', npcId: 'hana' });
  assert.ok(c.inbox.some(m => m.t === 'dialog' && m.npcId === 'hana' && m.quests.some(q => q.id === 'q_herbs' && q.state === 'available')));
  env.world.handle(p, { t: 'questAccept', questId: 'q_herbs' });
  assert.equal(p.quests.q_herbs.status, 'active');
  // not ready yet
  c.inbox.length = 0;
  env.world.handle(p, { t: 'questComplete', questId: 'q_herbs' });
  assert.equal(p.quests.q_herbs.status, 'active');
  // add the petals
  env.world.addItem(p, 'moonpetal', 4);
  assert.equal(env.world.questStateOne(p, 'q_herbs'), 'ready');
  const gold = p.gold, xp = p.xp;
  env.world.handle(p, { t: 'questComplete', questId: 'q_herbs' });
  assert.equal(p.quests.q_herbs.status, 'done');
  assert.equal(p.gold, gold + QUESTS.q_herbs.rewards.gold);
  assert.ok(p.xp > xp);
  assert.equal(env.world.countItem(p, 'moonpetal'), 0);
});

test('quest chain is gated: bram quest needs the letter quest done first', () => {
  const env = setup();
  const c = makePlayer(env, 'jon', 'warrior', 'Jon');
  const p = c.p;
  p.level = 3;
  p.x = NPCS.bram.x - 20; p.y = NPCS.bram.y;
  assert.equal(env.world.questStateOne(p, 'q_slimes'), 'locked');
  // do the letter quest
  p.x = NPCS.elder.x; p.y = NPCS.elder.y + 30;
  env.world.handle(p, { t: 'questAccept', questId: 'q_letter' });
  p.x = NPCS.bram.x - 20; p.y = NPCS.bram.y;
  env.world.handle(p, { t: 'interact', npcId: 'bram' });
  assert.equal(env.world.questStateOne(p, 'q_letter'), 'ready');
  // turn the quest in at the giver (Elder Maribel)
  p.x = NPCS.elder.x; p.y = NPCS.elder.y + 30;
  env.world.handle(p, { t: 'questComplete', questId: 'q_letter' });
  assert.equal(p.quests.q_letter.status, 'done');
  assert.equal(env.world.questStateOne(p, 'q_slimes'), 'available');
});

test('portals move the player between maps and mark visit quests', () => {
  const env = setup();
  const c = makePlayer(env, 'kim', 'warrior', 'Kim');
  const p = c.p;
  p.quests.q_dungeon = { status: 'active', progress: [{ cur: 0 }] };
  p.map = 'wilds'; p.x = 1470; p.y = 60;
  env.world.tick();
  assert.equal(p.map, 'dungeon');
  assert.equal(env.world.questStateOne(p, 'q_dungeon'), 'ready');
  assert.ok(c.inbox.some(m => m.t === 'travel' && m.mapId === 'dungeon'));
});

test('monsters ignore players until provoked; provoked monsters hurt back, players die and respawn', () => {
  const env = setup({ random: () => 0.5 });
  const c = makePlayer(env, 'lee', 'mage', 'Lee');
  const p = c.p;
  p.map = 'wilds';
  const slime = env.world.maps.wilds.find(m => m.type === 'slime');
  p.x = slime.x + 30; p.y = slime.y;
  p.hp = 5;
  // standing next to a monster does not start a fight
  env.advance(200);
  for (let i = 0; i < 8; i++) { env.world.tick(); env.advance(200); }
  assert.equal(p.dead, false);
  assert.ok(p.hp >= 5); // only passive regen, no damage
  assert.notEqual(slime.state, 'chase');
  // provoke it: one hit
  env.world.hurtMonster(slime, 1, p);
  assert.equal(slime.state, 'chase');
  for (let i = 0; i < 30 && !p.dead; i++) { env.advance(200); env.world.tick(); }
  assert.equal(p.dead, true);
  assert.ok(c.inbox.some(m => m.t === 'fx' && m.kind === 'playerDeath'));
  env.advance(4000);
  env.world.tick();
  assert.equal(p.dead, false);
  assert.ok(p.hp > 0);
});

test('shop buy and sell check gold and distance', () => {
  const env = setup();
  const c = makePlayer(env, 'max', 'warrior', 'Max');
  const p = c.p;
  p.gold = 100;
  // far away: buy fails
  env.world.handle(p, { t: 'buy', npcId: 'hana', itemId: 'small_hp', qty: 1 });
  assert.equal(p.gold, 100);
  p.x = NPCS.hana.x; p.y = NPCS.hana.y + 30;
  env.world.handle(p, { t: 'buy', npcId: 'hana', itemId: 'small_hp', qty: 2 });
  assert.equal(p.gold, 50);
  env.world.handle(p, { t: 'buy', npcId: 'hana', itemId: 'large_hp', qty: 1 });
  assert.equal(p.gold, 50); // not enough gold for 70
  env.world.handle(p, { t: 'sell', npcId: 'hana', itemId: 'small_hp' });
  assert.equal(p.gold, 60); // 40% of 25 = 10
});

test('inn: rest restores health and mana for gold and refuses bad cases', () => {
  const env = setup();
  const c = makePlayer(env, 'tessa', 'mage', 'Tessa');
  const p = c.p;
  p.gold = 100;
  p.hp = 10; p.mp = 5;
  // too far away: no rest, no charge
  env.world.handle(p, { t: 'rest', npcId: 'tobias' });
  assert.equal(p.hp, 10);
  assert.equal(p.gold, 100);
  // not an innkeeper
  p.x = NPCS.hana.x; p.y = NPCS.hana.y + 30;
  env.world.handle(p, { t: 'rest', npcId: 'hana' });
  assert.equal(p.hp, 10);
  // at the innkeeper: the dialog shows the inn tab and the cost
  p.x = NPCS.tobias.x; p.y = NPCS.tobias.y + 30;
  c.inbox.length = 0;
  env.world.handle(p, { t: 'interact', npcId: 'tobias' });
  const dlg = c.inbox.find(m => m.t === 'dialog');
  assert.ok(dlg && dlg.inn === true);
  const cost = dlg.restCost;
  assert.ok(cost > 0, 'cost shown');
  assert.equal(cost, env.world.restCost(p));
  // no gold: refused
  p.gold = cost - 1;
  env.world.handle(p, { t: 'rest', npcId: 'tobias' });
  assert.equal(p.hp, 10);
  assert.equal(p.gold, cost - 1);
  // enough gold: full health and mana, gold goes down by the cost
  p.gold = 100;
  env.world.handle(p, { t: 'rest', npcId: 'tobias' });
  assert.equal(p.hp, env.world.selfInfo(p).maxHp);
  assert.equal(p.mp, env.world.selfInfo(p).maxMp);
  assert.equal(p.gold, 100 - cost);
  // resting again at full health and mana is free and does nothing
  const goldAfter = p.gold;
  env.world.handle(p, { t: 'rest', npcId: 'tobias' });
  assert.equal(p.gold, goldAfter);
  // a dead character cannot rest
  p.hp = 0; p.dead = true; p.gold = 100;
  env.world.handle(p, { t: 'rest', npcId: 'tobias' });
  assert.equal(p.gold, 100);
  assert.equal(p.hp, 0);
});

test('torin sells only gear for your class, and buys check class and gold', () => {
  const env = setup();
  const w = makePlayer(env, 'walt', 'warrior', 'Walt');
  const p = w.p;
  p.gold = 600;
  p.x = NPCS.torin.x; p.y = NPCS.torin.y + 30;
  w.inbox.length = 0;
  env.world.handle(p, { t: 'interact', npcId: 'torin' });
  const dlg = w.inbox.find(m => m.t === 'dialog');
  assert.ok(dlg.shop.includes('tempered_blade'));
  assert.ok(dlg.shop.includes('embersteel_greatsword'));
  assert.ok(dlg.shop.includes('embersteel_plate'));
  assert.ok(dlg.shop.includes('padded_jerkin'));
  assert.ok(dlg.shop.includes('hollow_signet'));
  assert.ok(!dlg.shop.includes('emberheart_staff'), 'no mage weapons for a warrior');
  assert.ok(!dlg.shop.includes('starmoth_robe'), 'no mage armor for a warrior');
  // buying another class weapon is refused even if the request skips the list
  env.world.handle(p, { t: 'buy', npcId: 'torin', itemId: 'emberheart_staff', qty: 1 });
  assert.equal(p.gold, 600);
  // a visible upgrade can be bought and equipped
  env.world.handle(p, { t: 'buy', npcId: 'torin', itemId: 'tempered_blade', qty: 1 });
  assert.equal(p.gold, 430);
  const atk0 = env.world.selfInfo(p).atk;
  env.world.handle(p, { t: 'equip', itemId: 'tempered_blade' });
  assert.equal(p.equipment.weapon, 'tempered_blade');
  assert.ok(env.world.selfInfo(p).atk > atk0);
  // mage sees the mage set instead
  const m = makePlayer(env, 'mira2', 'mage', 'Mira2');
  m.p.gold = 600;
  m.p.x = NPCS.torin.x; m.p.y = NPCS.torin.y + 30;
  m.inbox.length = 0;
  env.world.handle(m.p, { t: 'interact', npcId: 'torin' });
  const md = m.inbox.find(x => x.t === 'dialog');
  assert.ok(md.shop.includes('emberheart_staff') && md.shop.includes('starmoth_robe'));
  assert.ok(!md.shop.includes('embersteel_greatsword'));
});

test('hearth tonic restores both pools and is kept when both are full', () => {
  const env = setup();
  const c = makePlayer(env, 'tony', 'priest', 'Tony');
  const p = c.p;
  env.world.addItem(p, 'hearth_tonic', 2);
  const s = env.world.selfInfo(p);
  assert.equal(p.hp, s.maxHp); // new characters start at full health and mana, including starter gear bonuses
  assert.equal(p.mp, s.maxMp);
  // both full: potion is not used
  env.world.handle(p, { t: 'useItem', itemId: 'hearth_tonic' });
  assert.equal(env.world.countItem(p, 'hearth_tonic'), 2);
  // only mana low: one tonic is used, health stays full
  p.mp = 10;
  env.world.handle(p, { t: 'useItem', itemId: 'hearth_tonic' });
  assert.equal(env.world.countItem(p, 'hearth_tonic'), 1);
  assert.equal(p.hp, s.maxHp);
  assert.equal(p.mp, Math.min(s.maxMp, 10 + 110));
  // both low: one tonic restores both
  p.hp = 20; p.mp = 5;
  env.world.handle(p, { t: 'useItem', itemId: 'hearth_tonic' });
  assert.equal(env.world.countItem(p, 'hearth_tonic'), 0);
  assert.equal(p.hp, Math.min(s.maxHp, 20 + 140));
  assert.equal(p.mp, Math.min(s.maxMp, 5 + 110));
  // greater potions work too
  env.world.addItem(p, 'greater_hp', 1);
  env.world.addItem(p, 'greater_mp', 1);
  p.hp = 1; p.mp = 1;
  env.world.handle(p, { t: 'useItem', itemId: 'greater_hp' });
  env.world.handle(p, { t: 'useItem', itemId: 'greater_mp' });
  assert.equal(p.hp, s.maxHp);
  assert.equal(p.mp, s.maxMp);
});

test('equipment changes stats and class restriction holds', () => {
  const env = setup();
  const c = makePlayer(env, 'ned', 'warrior', 'Ned');
  const p = c.p;
  	assert.equal(p.equipment.weapon, 'novice_blade'); // starter weapon
	env.world.addItem(p, 'iron_sword', 1);
	env.world.addItem(p, 'apprentice_staff', 1);
	const atk = env.world.selfInfo(p).atk;
	env.world.handle(p, { t: 'equip', itemId: 'iron_sword' });
	assert.equal(p.equipment.weapon, 'iron_sword');
	assert.ok(env.world.selfInfo(p).atk > atk);
	env.world.handle(p, { t: 'equip', itemId: 'apprentice_staff' });
	assert.equal(p.equipment.weapon, 'iron_sword'); // mage staff refused
	env.world.handle(p, { t: 'unequip', slot: 'weapon' });
	assert.equal(p.equipment.weapon, null);
	assert.ok(p.inventory.some(i => i.id === 'iron_sword'));
	assert.ok(p.inventory.some(i => i.id === 'novice_blade'));
});

test('closing a connection right after character creation still removes the character', () => {
  const env = setup();
  const r = env.store.createAccount('quinn', 'secret1');
  const inbox = [];
  const authPlayer = env.world.attach({ accountId: r.accountId, username: 'quinn' }, (m) => inbox.push(m), () => {});
  assert.equal(authPlayer.hasChar, false);
  env.world.handle(authPlayer, { t: 'createChar', name: 'Quinn', cls: 'priest' });
  assert.equal(env.world.players.size, 1);
  // the socket close handler only has the auth-time wrapper, not the character object
  env.world.detach(authPlayer);
  assert.equal(env.world.players.size, 0);
  assert.equal(env.world.byAccount.size, 0);
});

test('detaching saves progress and removes the player from the party', () => {
  const env = setup();
  const a = makePlayer(env, 'ola', 'warrior', 'Ola');
  const b = makePlayer(env, 'pam', 'priest', 'Pam');
  env.world.handle(a.p, { t: 'party', action: 'create' });
  env.world.handle(a.p, { t: 'party', action: 'invite', name: 'Pam' });
  env.world.handle(b.p, { t: 'party', action: 'accept', fromId: a.p.charId });
  a.p.gold = 77;
  env.world.detach(b.p);
  assert.equal(env.world.partyOf(a.p).members.size, 1);
  assert.equal(env.store.getCharacter(b.p.accountId).gold, 20);
  env.world.detach(a.p);
  assert.equal(env.store.getCharacter(a.p.accountId).gold, 77);
});

test('character look: gender, hair style and hair color are saved, sent to clients, and restored', () => {
  const env = setup();
  const r = env.store.createAccount('luna', 'secret1');
  const inbox = [];
  const wrapper = env.world.attach({ accountId: r.accountId, username: 'luna' }, (m) => inbox.push(m), () => {});
  env.world.handle(wrapper, { t: 'createChar', name: 'Luna', cls: 'mage', look: { gender: 'f', hair: 'twin', color: 'pink' } });
  const p = env.world.byAccount.get(r.accountId);
  const want = { gender: 'f', hair: 'twin', color: 'pink' };
  assert.deepEqual(p.look, want);
  const s = env.world.selfInfo(p);
  assert.deepEqual(s.look, want);
  assert.equal(s.equipment.weapon, 'apprentice_staff');
  const pub = env.world.pubPlayer(p);
  assert.deepEqual(pub.look, want);
  assert.equal(pub.equipment.weapon, 'apprentice_staff');
  env.world.savePlayer(p);
  p.disconnected = true;
  const again = env.connect('luna', 'secret1', { register: false });
  const p2 = env.world.byAccount.get(again.p.accountId);
  assert.deepEqual(p2.look, want);
});

test('character look falls back to class defaults for missing, bad or old data', () => {
  const env = setup();
  // no look sent: class default is used
  const a = makePlayer(env, 'nina', 'priest', 'Nina');
  assert.deepEqual(a.p.look, { gender: 'f', hair: 'long', color: 'blonde' });
  // unknown ids are ignored one by one, the good ones stay
  const r = env.store.createAccount('olga', 'secret1');
  const wrapper = env.world.attach({ accountId: r.accountId, username: 'olga' }, () => {}, () => {});
  env.world.handle(wrapper, { t: 'createChar', name: 'Olga', cls: 'warrior', look: { gender: 'robot', hair: 'pony', color: 'rainbow' } });
  const p = env.world.byAccount.get(r.accountId);
  assert.deepEqual(p.look, { gender: 'm', hair: 'pony', color: 'brown' });
  // an old saved character with no look field gets the class default on login
  const acc = env.store.createAccount('pete', 'secret1');
  env.store.saveCharacter(acc.accountId, { name: 'Pete', cls: 'thief', level: 3, map: 'town' });
  const c = env.connect('pete', 'secret1', { register: false });
  assert.equal(c.p.name, 'Pete');
  assert.deepEqual(c.p.look, { gender: 'm', hair: 'spiky', color: 'green' });
});
