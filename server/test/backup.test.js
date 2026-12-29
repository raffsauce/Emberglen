import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../db.js';
import { SaveBackup, encryptSave, decryptSave, characterListMarkdown, characterTablePart } from '../backup.js';

const KEY = 'test-backup-key-0123456789';

// In-memory stand-in for the GitHub contents API.
function fakeGitHub() {
  const files = new Map();
  let n = 0;
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const method = init.method || 'GET';
    const path = decodeURIComponent(url.split('/contents/')[1]);
    calls.push(method + ' ' + path);
    const ok = (obj, status = 200) => ({ ok: true, status, json: async () => obj, text: async () => JSON.stringify(obj) });
    const bad = (msg, status) => ({ ok: false, status, json: async () => ({ message: msg }), text: async () => JSON.stringify({ message: msg }) });
    if (method === 'GET') {
      const f = files.get(path);
      return f ? ok({ sha: f.sha, content: f.content }) : bad('Not Found', 404);
    }
    if (method === 'PUT') {
      const body = JSON.parse(init.body);
      const cur = files.get(path);
      if (cur && !body.sha) return bad('sha required', 422);
      if (cur && body.sha !== cur.sha) return bad('sha mismatch', 409);
      const sha = 'sha' + (++n);
      files.set(path, { sha, content: body.content });
      return ok({ content: { sha } });
    }
    return bad('unsupported', 405);
  };
  return { files, calls, fetchImpl };
}

function makeStore() {
  const dir = mkdtempSync(join(tmpdir(), 'ember-backup-test-'));
  return { dir, dbPath: join(dir, 'emberglen.db') };
}

test('save backup encrypts and decrypts, and rejects a wrong key or changed bytes', () => {
  const plain = Buffer.from('SQLite format 3\0hello characters');
  const enc = encryptSave(plain, KEY);
  assert.equal(enc.subarray(0, 8).toString(), 'EGSAVE1\n');
  assert.ok(!enc.includes(Buffer.from('hello characters')));
  assert.deepEqual(decryptSave(enc, KEY), plain);
  assert.throws(() => decryptSave(enc, 'another-key'));
  const tampered = Buffer.from(enc); tampered[tampered.length - 1] ^= 1;
  assert.throws(() => decryptSave(tampered, KEY));
  assert.throws(() => decryptSave(Buffer.from('not a backup at all, just text padding here'), KEY));
});

test('character list shows names, class, level and map sorted by name', () => {
  const md = characterListMarkdown([
    { name: 'Zed', cls: 'thief', level: 4, map: 'town', updatedAt: 0 },
    { name: 'Ana', cls: 'priest', level: 2, map: 'wilds', updatedAt: 0 }
  ], new Date('2026-12-26T06:00:00Z'));
  const lines = md.trim().split('\n');
  assert.ok(lines.some(l => l.includes('Ana') && l.includes('Priest') && l.includes('| 2 |')));
  assert.ok(lines.findIndex(l => l.includes('Ana')) < lines.findIndex(l => l.includes('Zed')));
  assert.ok(md.includes('2026-12-26 06:00:00 UTC'));
  assert.equal(characterTablePart(md), characterTablePart(md.replace(/Last character list change:.*/, 'Last character list change: something else')));
});

test('backup pushes an encrypted snapshot and a character list, then a new server restores both account and character', async () => {
  const gh = fakeGitHub();
  const a = makeStore();
  const logs = [];
  const backup = new SaveBackup({ repo: 'raffsauce/test-saves', token: 't', key: KEY, dbPath: a.dbPath, fetchImpl: gh.fetchImpl, log: (...x) => logs.push(x.join(' ')) });
  const store = new Store(a.dbPath);
  const acc = store.createAccount('mira', 'secret123');
  store.saveCharacter(acc.accountId, { name: 'Mira', cls: 'mage', level: 7, map: 'wilds', hp: 50, inventory: [{ id: 'herb', n: 3 }] });
  backup.attach(store);
  await backup.flush();
  assert.ok(gh.files.has('save.enc'));
  assert.ok(gh.files.has('characters.md'));
  const md = Buffer.from(gh.files.get('characters.md').content, 'base64').toString('utf8');
  assert.ok(md.includes('| Mira | Mage | 7 |'));
  const enc = Buffer.from(gh.files.get('save.enc').content, 'base64');
  assert.ok(!enc.includes(Buffer.from('"Mira"')), 'character data must not appear in clear text');
  assert.equal(backup.lastError, null);
  assert.equal(store.dirty, false);
  const putCountAfterFirst = gh.calls.filter(c => c === 'PUT characters.md').length;
  await backup.flush(); // nothing changed: snapshot is uploaded again, the list is not rewritten
  assert.equal(gh.calls.filter(c => c === 'PUT characters.md').length, putCountAfterFirst);
  store.close();

  // Simulate a fresh server (empty disk) that boots from the backup.
  const b = makeStore();
  const b2 = new SaveBackup({ repo: 'raffsauce/test-saves', token: 't', key: KEY, dbPath: b.dbPath, fetchImpl: gh.fetchImpl, log: (...x) => logs.push(x.join(' ')) });
  const r = await b2.restore();
  assert.equal(r.restored, true);
  assert.ok(existsSync(b.dbPath));
  const store2 = new Store(b.dbPath);
  const login = store2.verifyAccount('mira', 'secret123');
  assert.ok(login, 'account must survive the restore');
  const char = store2.getCharacter(login.accountId);
  assert.equal(char.name, 'Mira');
  assert.equal(char.cls, 'mage');
  assert.equal(char.level, 7);
  assert.deepEqual(char.inventory, [{ id: 'herb', n: 3 }]);
  store2.close();
  rmSync(a.dir, { recursive: true, force: true });
  rmSync(b.dir, { recursive: true, force: true });
});

test('restore of a repository with no backup starts fresh, and a stale sha is retried', async () => {
  const gh = fakeGitHub();
  const a = makeStore();
  const backup = new SaveBackup({ repo: 'raffsauce/test-saves', token: 't', key: KEY, dbPath: a.dbPath, fetchImpl: gh.fetchImpl, log: () => {} });
  const r0 = await backup.restore();
  assert.deepEqual(r0, { restored: false, reason: 'empty' });
  assert.equal(existsSync(a.dbPath), false);
  // Another writer replaces save.enc between our push attempts -> stale sha -> retry succeeds.
  backup._saveSha = 'sha-old';
  gh.files.set('save.enc', { sha: 'sha-new', content: encryptSave(Buffer.from('other'), KEY).toString('base64') });
  const store = new Store(a.dbPath);
  store.saveCharacter(store.createAccount('tess', 'pass1234').accountId, { name: 'Tess', cls: 'thief', level: 1, map: 'town' });
  backup.attach(store);
  await backup.flush();
  assert.equal(backup.lastError, null);
  assert.ok(gh.calls.includes('PUT characters.md'));
  const again = new SaveBackup({ repo: 'raffsauce/test-saves', token: 't', key: KEY, dbPath: join(a.dir, 'restored.db'), fetchImpl: gh.fetchImpl, log: () => {} });
  assert.equal((await again.restore()).restored, true);
  store.close();
  rmSync(a.dir, { recursive: true, force: true });
});

test('backup stays off when env vars are missing, and a bad key does not overwrite the database', async () => {
  const saved = { ...process.env };
  delete process.env.SAVE_BACKUP_REPO; delete process.env.SAVE_BACKUP_TOKEN; delete process.env.SAVE_BACKUP_KEY;
  assert.equal(SaveBackup.fromEnv('/tmp/x.db'), null);
  process.env.SAVE_BACKUP_REPO = 'raffsauce/test-saves'; process.env.SAVE_BACKUP_TOKEN = 't'; process.env.SAVE_BACKUP_KEY = KEY;
  const b = SaveBackup.fromEnv('/tmp/x.db');
  assert.ok(b);
  Object.assign(process.env, saved);
  if (!saved.SAVE_BACKUP_REPO) delete process.env.SAVE_BACKUP_REPO;
  if (!saved.SAVE_BACKUP_TOKEN) delete process.env.SAVE_BACKUP_TOKEN;
  if (!saved.SAVE_BACKUP_KEY) delete process.env.SAVE_BACKUP_KEY;

  const gh = fakeGitHub();
  gh.files.set('save.enc', { sha: 'sha1', content: encryptSave(Buffer.from('data'), 'the-real-key').toString('base64') });
  const a = makeStore();
  const bad = new SaveBackup({ repo: 'raffsauce/test-saves', token: 't', key: 'wrong-key', dbPath: a.dbPath, fetchImpl: gh.fetchImpl, log: () => {} });
  assert.deepEqual(await bad.restore(), { restored: false, reason: 'bad-key' });
  assert.equal(existsSync(a.dbPath), false);
  rmSync(a.dir, { recursive: true, force: true });
});
