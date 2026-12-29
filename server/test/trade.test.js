// Tests for selling gear, character sheets (inspect) and player-to-player trading.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../db.js';
import { World } from '../world.js';
import { NPCS, MAPS } from '../../public/shared/data.js';

function setup() {
  const store = new Store(':memory:');
  let clock = 1_000_000;
  const world = new World(store, { now: () => clock, random: () => 0.99 });
  let nextConn = 1;
  function connect(username, password) {
    const r = store.createAccount(username, password);
    assert.equal(r.ok, true);
    const inbox = [];
    const inboxes = new Map([[nextConn++, inbox]]);
    const attach = world.attach({ accountId: r.accountId, username }, (m) => inbox.push(m), () => {});
    return { attach, inbox };
  }
  function makePlayer(username, cls, charName) {
    const c = connect(username, 'secret1');
    world.handle(c.attach, { t: 'createChar', name: charName, cls });
    const p = world.byAccount.get(c.attach.accountId);
    return { p, inbox: c.inbox, say: (msg) => world.handle(p, msg), clear: () => { c.inbox.length = 0; } };
  }
  return { store, world, makePlayer, advance: (ms) => { clock += ms; }, get now() { return clock; } };
}

// Put a player right next to an NPC so shop checks pass.
function standAt(p, npcId) {
  const npc = NPCS[npcId];
  p.map = npc.map; p.x = npc.x - 30; p.y = npc.y;
}

test('shops buy spare gear at 40% of the price; priceless items and non-shops refuse', () => {
  const env = setup();
  const c = env.makePlayer('ana', 'warrior', 'Ana');
  const p = c.p;
  standAt(p, 'hana'); // Hana sells potions; nearby shop
  env.world.addItem(p, 'novice_blade', 1);
  env.world.addItem(p, 'vowkeeper_blade', 1); // reward gear with price 0
  const gold0 = p.gold;
  c.clear();
  c.say({ t: 'sell', npcId: 'hana', itemId: 'novice_blade' });
  assert.equal(env.world.countItem(p, 'novice_blade'), 0);
  assert.equal(p.gold, gold0 + Math.floor(60 * 0.4)); // Novice Blade shop price is 60
  assert.ok(c.inbox.some(m => m.t === 'notify' && m.kind === 'good' && /Sold Novice Blade/.test(m.msg)));
  c.clear();
  c.say({ t: 'sell', npcId: 'hana', itemId: 'vowkeeper_blade' });
  assert.equal(env.world.countItem(p, 'vowkeeper_blade'), 1);
  assert.equal(p.gold, gold0 + 24);
  // Hana's shop stock also sells gear? Try selling near an NPC without a shop.
  standAt(p, 'elder');
  env.world.addItem(p, 'traveler_tunic', 1);
  c.say({ t: 'sell', npcId: 'elder', itemId: 'traveler_tunic' });
  assert.equal(env.world.countItem(p, 'traveler_tunic'), 1);
  // Selling something not in the bag does nothing.
  standAt(p, 'hana');
  const gold1 = p.gold;
  c.say({ t: 'sell', npcId: 'hana', itemId: 'wolfhide_vest' });
  assert.equal(p.gold, gold1);
});

test('tapping a player sends their character sheet with gear and stats', () => {
  const env = setup();
  const a = env.makePlayer('ana', 'warrior', 'Ana');
  const b = env.makePlayer('ben', 'mage', 'Ben');
  env.world.addItem(b.p, 'apprentice_staff', 1);
  b.say({ t: 'equip', itemId: 'apprentice_staff' });
  a.clear();
  a.say({ t: 'inspect', targetId: b.p.charId });
  const msg = a.inbox.find(m => m.t === 'profile');
  assert.ok(msg, 'profile message is sent');
  const pr = msg.profile;
  assert.equal(pr.name, 'Ben');
  assert.equal(pr.cls, 'mage');
  assert.equal(pr.level, 1);
  assert.equal(pr.equipment.weapon, 'apprentice_staff');
  assert.equal(pr.equipment.armor, null);
  assert.ok(pr.atk > 0 && pr.maxHp > 0 && pr.maxMp > 0 && pr.speed > 0);
  assert.equal(pr.sameMap, true);
  assert.equal(pr.gold, undefined, 'gold is private');
  // unknown player
  a.clear();
  a.say({ t: 'inspect', targetId: 99999 });
  assert.ok(a.inbox.some(m => m.t === 'notify' && m.kind === 'warn'));
});

test('two players trade an item and gold; both must press Ready', () => {
  const env = setup();
  const a = env.makePlayer('ana', 'warrior', 'Ana');
  const b = env.makePlayer('ben', 'thief', 'Ben');
  env.world.addItem(b.p, 'novice_blade', 1);
  a.p.gold = 100; b.p.gold = 7;

  // request -> invite -> accept
  a.say({ t: 'trade', action: 'request', targetId: b.p.charId });
  const inv = b.inbox.find(m => m.t === 'tradeInvite');
  assert.ok(inv);
  assert.equal(inv.fromName, 'Ana');
  b.say({ t: 'trade', action: 'accept', fromId: a.p.charId });
  assert.ok(a.inbox.some(m => m.t === 'trade'));
  assert.ok(b.inbox.some(m => m.t === 'trade'));

  // Ana offers one health potion + 25 gold; Ben offers a blade
  a.say({ t: 'trade', action: 'add', itemId: 'small_hp' });
  a.say({ t: 'trade', action: 'gold', amount: 25 });
  b.say({ t: 'trade', action: 'add', itemId: 'novice_blade' });
  b.clear();
  let lastA = () => a.inbox.filter(m => m.t === 'trade').at(-1).trade;
  assert.deepEqual(lastA().mine.items, { small_hp: 1 });
  assert.equal(lastA().mine.gold, 25);
  assert.deepEqual(lastA().theirs.items, { novice_blade: 1 });

  // Ready on one side does not trade yet; a ready side cannot change its offer
  a.say({ t: 'trade', action: 'lock', locked: true });
  assert.ok(b.inbox.some(m => m.t === 'notify' && /Ana is ready/.test(m.msg)));
  a.clear();
  a.say({ t: 'trade', action: 'add', itemId: 'small_mp' });
  assert.ok(a.inbox.some(m => m.t === 'notify' && m.kind === 'warn'));
  assert.equal(env.world.countItem(b.p, 'novice_blade'), 1, 'no swap before both are ready');

  // Ben presses Ready -> swap happens at once
  b.say({ t: 'trade', action: 'lock', locked: true });
  assert.equal(env.world.countItem(a.p, 'novice_blade'), 1);
  assert.equal(env.world.countItem(b.p, 'novice_blade'), 0);
  assert.equal(env.world.countItem(a.p, 'small_hp'), 2);
  assert.equal(env.world.countItem(b.p, 'small_hp'), 4);
  assert.equal(a.p.gold, 75);
  assert.equal(b.p.gold, 32);
  assert.ok(a.inbox.some(m => m.t === 'tradeEnd' && m.good === true));
  assert.ok(b.inbox.some(m => m.t === 'tradeEnd' && m.good === true));
  assert.equal(env.world.tradeByChar.size, 0, 'trade is cleaned up');
  // Both got fresh self data with the new inventory and gold
  assert.equal(a.inbox.filter(m => m.t === 'self').at(-1).self.gold, 75);
  assert.equal(b.inbox.filter(m => m.t === 'self').at(-1).self.gold, 32);
});

test('trade guards: more than you own, gold over your purse, too far away, cancel and disconnect', () => {
  const env = setup();
  const a = env.makePlayer('ana', 'warrior', 'Ana');
  const b = env.makePlayer('ben', 'mage', 'Ben');
  a.p.gold = 10;

  // Ben is not in the same area -> request refused
  b.p.map = 'wilds';
  a.clear();
  a.say({ t: 'trade', action: 'request', targetId: b.p.charId });
  assert.ok(a.inbox.some(m => m.t === 'notify' && m.kind === 'warn'));
  b.p.map = 'town';

  a.say({ t: 'trade', action: 'request', targetId: b.p.charId });
  b.say({ t: 'trade', action: 'accept', fromId: a.p.charId });

  // can't offer an item you do not have; gold is capped to your purse
  a.clear();
  a.say({ t: 'trade', action: 'add', itemId: 'wolfhide_vest' });
  assert.ok(a.inbox.some(m => m.t === 'notify' && m.kind === 'warn'));
  a.say({ t: 'trade', action: 'gold', amount: 500 });
  assert.equal(a.inbox.filter(m => m.t === 'trade').at(-1).trade.mine.gold, 10);

  // an item that leaves the bag before locking is dropped from the offer at lock time
  a.say({ t: 'trade', action: 'add', itemId: 'small_hp' });
  env.world.removeItem(a.p, 'small_hp', 3);
  a.say({ t: 'trade', action: 'lock', locked: true });
  const mine = a.inbox.filter(m => m.t === 'trade').at(-1).trade.mine;
  assert.equal(mine.locked, true);
  assert.deepEqual(mine.items, {});
  assert.equal(mine.gold, 10);
  // Unlock again, then cancel: nothing moves, both are told
  a.say({ t: 'trade', action: 'lock', locked: false });
  const before = { a: JSON.stringify(a.p.inventory), b: JSON.stringify(b.p.inventory), ag: a.p.gold, bg: b.p.gold };
  b.clear();
  a.say({ t: 'trade', action: 'cancel' });
  assert.ok(b.inbox.some(m => m.t === 'tradeEnd' && !m.good));
  assert.equal(JSON.stringify(a.p.inventory), before.a);
  assert.equal(JSON.stringify(b.p.inventory), before.b);
  assert.equal(a.p.gold, before.ag);
  assert.equal(b.p.gold, before.bg);
  assert.equal(env.world.tradeByChar.size, 0);

  // a player who leaves while trading cancels it for the other side
  a.say({ t: 'trade', action: 'request', targetId: b.p.charId });
  b.say({ t: 'trade', action: 'accept', fromId: a.p.charId });
  b.clear();
  env.world.detach(a.p);
  assert.ok(b.inbox.some(m => m.t === 'tradeEnd'));
  assert.equal(env.world.tradeByChar.size, 0);

  // declining a request tells the sender
  const c = env.makePlayer('cat', 'priest', 'Cat');
  c.clear();
  b.say({ t: 'trade', action: 'request', targetId: c.p.charId });
  c.say({ t: 'trade', action: 'decline' });
  assert.ok(b.inbox.some(m => m.t === 'notify' && /declined/.test(m.msg)));
});

test('walking into a portal cancels an open trade', () => {
  const env = setup();
  const a = env.makePlayer('ana', 'warrior', 'Ana');
  const b = env.makePlayer('ben', 'mage', 'Ben');
  a.say({ t: 'trade', action: 'request', targetId: b.p.charId });
  b.say({ t: 'trade', action: 'accept', fromId: a.p.charId });
  const portal = MAPS.town.portals[0];
  a.p.x = portal.x + portal.w / 2; a.p.y = portal.y + portal.h / 2;
  a.p.portalLock = 0;
  env.world.tick();
  assert.ok(b.inbox.some(m => m.t === 'tradeEnd'));
  assert.equal(env.world.tradeByChar.size, 0);
});
