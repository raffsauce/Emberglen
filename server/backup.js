// Encrypted save backups to a private GitHub repository.
// The live database stays SQLite; this module pushes an encrypted snapshot plus a
// human-readable character list, and restores the snapshot when the server boots.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { CLASSES, MAPS } from '../public/shared/data.js';

const MAGIC = Buffer.from('EGSAVE1\n');
const SALT_LEN = 16, IV_LEN = 12, TAG_LEN = 16;

export function encryptSave(plain, passphrase) {
  if (!passphrase) throw new Error('backup passphrase is empty');
  const salt = randomBytes(SALT_LEN), iv = randomBytes(IV_LEN);
  const key = scryptSync(passphrase, salt, 32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

export function decryptSave(data, passphrase) {
  if (!Buffer.isBuffer(data)) data = Buffer.from(data);
  if (data.length < MAGIC.length + SALT_LEN + IV_LEN + TAG_LEN || !data.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('not an Emberglen save backup');
  }
  let o = MAGIC.length;
  const salt = data.subarray(o, o += SALT_LEN);
  const iv = data.subarray(o, o += IV_LEN);
  const tag = data.subarray(o, o += TAG_LEN);
  const body = data.subarray(o);
  const key = scryptSync(passphrase, salt, 32);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]);
}

// Turn saved character rows into a short markdown list for quick checks on GitHub.
export function characterListMarkdown(rows, when = new Date()) {
  const lines = [
    '# Emberglen characters',
    '',
    `Last character list change: ${when.toISOString().replace('T', ' ').slice(0, 19)} UTC`,
    '',
    '| Character | Class | Level | Map | Last saved |',
    '| --- | --- | --- | --- | --- |',
  ];
  const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name));
  for (const c of sorted) {
    const mapName = MAPS[c.map]?.name || c.map || '-';
    const t = c.updatedAt ? new Date(c.updatedAt).toISOString().replace('T', ' ').slice(0, 19) : '-';
    lines.push(`| ${c.name} | ${CLASSES[c.cls]?.name || c.cls || '-'} | ${c.level} | ${mapName} | ${t} |`);
  }
  if (!rows.length) lines.push('| _(no characters yet)_ | | | | |');
  return lines.join('\n') + '\n';
}

// The character table part of the markdown (everything except the timestamp line).
export function characterTablePart(md) {
  return md.split('\n').filter(l => !l.startsWith('Last character list change:')).join('\n');
}

function envInt(name, fallback) {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

export class SaveBackup {
  constructor(opts) {
    this.repo = opts.repo;
    this.token = opts.token;
    this.key = opts.key;
    this.path = opts.path || 'save.enc';
    this.namesPath = opts.namesPath || 'characters.md';
    this.dbPath = opts.dbPath;
    this.intervalMs = opts.intervalMs || 15000;
    this.fetchImpl = opts.fetchImpl || fetch;
    this.log = opts.log || ((...a) => console.log('[backup]', ...a));
    this.store = null;
    this.timer = null;
    this.busy = false;
    this.pending = Promise.resolve();
    this.lastError = null;
    this.lastBackupAt = 0;
    this._saveSha = undefined;
  }

  // Build from SAVE_BACKUP_REPO, SAVE_BACKUP_TOKEN and SAVE_BACKUP_KEY. Returns null when they are not set.
  static fromEnv(dbPath, opts = {}) {
    const { SAVE_BACKUP_REPO, SAVE_BACKUP_TOKEN, SAVE_BACKUP_KEY } = process.env;
    if (!SAVE_BACKUP_REPO || !SAVE_BACKUP_TOKEN || !SAVE_BACKUP_KEY) return null;
    return new SaveBackup({
      repo: SAVE_BACKUP_REPO, token: SAVE_BACKUP_TOKEN, key: SAVE_BACKUP_KEY,
      path: process.env.SAVE_BACKUP_PATH || 'save.enc',
      namesPath: process.env.SAVE_BACKUP_NAMES_PATH || 'characters.md',
      dbPath, intervalMs: envInt('SAVE_BACKUP_INTERVAL_MS', 15000), ...opts
    });
  }

  enabled() {
    return !!(this.repo && this.token && this.key);
  }

  headers(extra = {}) {
    return {
      Authorization: `Bearer ${this.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'emberglen-server',
      ...extra
    };
  }

  url(path) {
    return `https://api.github.com/repos/${this.repo}/contents/${encodeURI(path)}`;
  }

  async getFile(path) {
    const res = await this.fetchImpl(this.url(path), { headers: this.headers() });
    if (res.status === 404) return null;
    const text = await res.text();
    if (!res.ok) throw new Error(`GitHub GET ${path} failed: ${res.status} ${text.slice(0, 160)}`);
    const j = JSON.parse(text);
    return { sha: j.sha, data: Buffer.from(j.content || '', 'base64') };
  }

  async putFile(path, data, message, sha) {
    const body = { message, content: Buffer.from(data).toString('base64') };
    if (sha) body.sha = sha;
    const send = () => this.fetchImpl(this.url(path), {
      method: 'PUT', headers: this.headers({ 'Content-Type': 'application/json' }), body: JSON.stringify(body)
    });
    let res = await send();
    if (res.status === 409 || res.status === 422) {
      // sha was stale: read the current one and try again once
      const cur = await this.getFile(path);
      if (cur) body.sha = cur.sha; else delete body.sha;
      res = await send();
    }
    const text = await res.text();
    if (!res.ok) throw new Error(`GitHub PUT ${path} failed: ${res.status} ${text.slice(0, 160)}`);
    return JSON.parse(text).content?.sha;
  }

  // Download the encrypted snapshot (if any) and write it to the local database path.
  async restore() {
    if (!this.enabled()) return { restored: false, reason: 'disabled' };
    const file = await this.getFile(this.path);
    if (!file) { this.log('no backup on GitHub yet; starting fresh'); return { restored: false, reason: 'empty' }; }
    let plain;
    try {
      plain = decryptSave(file.data, this.key);
    } catch (e) {
      this.log('backup could not be decrypted:', e.message);
      return { restored: false, reason: 'bad-key' };
    }
    await mkdir(dirname(this.dbPath), { recursive: true });
    await writeFile(this.dbPath, plain);
    this._saveSha = file.sha;
    this.log(`restored save from ${this.repo}/${this.path} (${plain.length} bytes)`);
    return { restored: true, bytes: plain.length };
  }

  attach(store) { this.store = store; }

  start() {
    if (this.timer || !this.enabled()) return;
    this.timer = setInterval(() => { this.tick().catch(e => this.log('tick error', e.message)); }, this.intervalMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick() {
    if (this.store && this.store.dirty) await this.flush();
  }

  // Build the snapshot, encrypt it, upload it and the character list. Safe to call often.
  flush() {
    this.pending = this.pending.then(() => this._flushOnce(), () => this._flushOnce());
    return this.pending;
  }

  async _flushOnce() {
    if (!this.store || this.busy || !this.enabled()) return;
    this.busy = true;
    try {
      const snap = this.store.snapshotBytes(); // also marks the store clean
      const rows = this.store.listCharacters();
      const enc = encryptSave(snap, this.key);
      const when = new Date();
      const stamp = when.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
      this._saveSha = (await this.putFile(this.path, enc, `Save backup ${stamp}`, this._saveSha)) || this._saveSha;
      const md = characterListMarkdown(rows, when);
      const cur = await this.getFile(this.namesPath);
      if (!cur || characterTablePart(cur.data.toString('utf8')) !== characterTablePart(md)) {
        await this.putFile(this.namesPath, md, `Update character list ${stamp}`, cur ? cur.sha : undefined);
      }
      this.lastBackupAt = Date.now();
      this.lastError = null;
      this.log(`backed up ${rows.length} character(s), ${enc.length} bytes`);
    } catch (e) {
      this.lastError = e.message;
      this.store.dirty = true; // keep trying; the snapshot is still on local disk
      this.log('backup failed:', e.message);
    } finally {
      this.busy = false;
    }
  }

  status() {
    return {
      enabled: this.enabled(),
      repo: this.enabled() ? this.repo : undefined,
      lastBackupAt: this.lastBackupAt ? new Date(this.lastBackupAt).toISOString() : null,
      lastError: this.lastError
    };
  }
}
