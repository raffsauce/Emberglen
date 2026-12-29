// SQLite storage for accounts and characters. Uses Node's built-in node:sqlite (no native deps).
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

export class Store {
  constructor(dbPath = join(process.cwd(), 'data', 'emberglen.db')) {
    if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.dirty = false; // true after a save, so the backup job knows to upload
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        salt TEXT NOT NULL,
        hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS characters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id INTEGER NOT NULL UNIQUE,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY(account_id) REFERENCES accounts(id)
      );
    `);
  }

  createAccount(username, password) {
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    try {
      const res = this.db.prepare('INSERT INTO accounts (username, salt, hash, created_at) VALUES (?, ?, ?, ?)')
        .run(username, salt, hash, Date.now());
      this.dirty = true;
      return { ok: true, accountId: Number(res.lastInsertRowid) };
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) return { ok: false, error: 'That username is already taken.' };
      throw e;
    }
  }

  verifyAccount(username, password) {
    const row = this.db.prepare('SELECT * FROM accounts WHERE username = ?').get(username);
    if (!row) return null;
    const hash = scryptSync(password, row.salt, 64);
    const stored = Buffer.from(row.hash, 'hex');
    if (hash.length !== stored.length || !timingSafeEqual(hash, stored)) return null;
    return { accountId: row.id, username: row.username };
  }

  getCharacter(accountId) {
    const row = this.db.prepare('SELECT data FROM characters WHERE account_id = ?').get(accountId);
    return row ? JSON.parse(row.data) : null;
  }

  characterNameTaken(name, exceptAccountId = -1) {
    const row = this.db.prepare('SELECT account_id FROM characters WHERE name = ?').get(name);
    return !!row && row.account_id !== exceptAccountId;
  }

  saveCharacter(accountId, data) {
    this.db.prepare(`
      INSERT INTO characters (account_id, name, data, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(account_id) DO UPDATE SET name = excluded.name, data = excluded.data, updated_at = excluded.updated_at
    `).run(accountId, data.name, JSON.stringify(data), Date.now());
    this.dirty = true;
  }

  // Consistent copy of the whole database (safe while WAL writes are pending). Marks the store clean.
  snapshotBytes() {
    const tmp = join(tmpdir(), `emberglen-snap-${process.pid}-${randomBytes(6).toString('hex')}.db`);
    try {
      this.db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
      const buf = readFileSync(tmp);
      this.dirty = false;
      return buf;
    } finally {
      rmSync(tmp, { force: true });
    }
  }

  // Short list for the backup repo: who is saved, plus class, level and map.
  listCharacters() {
    const rows = this.db.prepare('SELECT name, data, updated_at FROM characters').all();
    return rows.map(r => {
      let d = {};
      try { d = JSON.parse(r.data); } catch { /* keep the row with defaults */ }
      return { name: r.name, cls: d.cls || '', level: d.level || 1, map: d.map || '', updatedAt: r.updated_at };
    });
  }

  close() {
    this.db.close();
  }
}
