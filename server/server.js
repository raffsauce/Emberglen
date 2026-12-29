// Emberglen server: serves the web client and runs the shared multiplayer world over WebSocket.
import http from 'node:http';
import os from 'node:os';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Store } from './db.js';
import { SaveBackup } from './backup.js';
import { World, cleanUsername } from './world.js';
import { APP_VERSION } from '../public/shared/data.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '..');
const PUBLIC_DIR = join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 3000;
const DB_PATH = process.env.DATABASE_PATH || (process.env.DATA_DIR ? join(process.env.DATA_DIR, 'emberglen.db') : join(ROOT, 'data', 'emberglen.db'));

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.pck': 'application/octet-stream'
};

export async function startServer(opts = {}) {
  const dbPath = opts.dbPath || DB_PATH;
  // Restore the latest save from GitHub (when backup env vars are set) before the database opens.
  let backup = null;
  if (opts.backup !== false) {
    backup = opts.backup || SaveBackup.fromEnv(dbPath);
    if (backup) {
      try { await backup.restore(); } catch (e) { console.error('[backup] restore failed:', e.message); }
    }
  }
  const store = new Store(dbPath);
  const world = new World(store, opts.worldOpts || {});

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, online: world.players.size, version: APP_VERSION, backup: backup ? backup.status() : { enabled: false } }));
      }
      if (url.pathname === '/api/status') {
        res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
        return res.end(JSON.stringify({ ok: true, online: world.players.size }));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405); return res.end('Method not allowed');
      }
      let rel = decodeURIComponent(url.pathname);
      if (rel === '/') rel = '/index.html';
      const file = normalize(join(PUBLIC_DIR, rel));
      if (!file.startsWith(PUBLIC_DIR + sep)) { res.writeHead(403); return res.end('Forbidden'); }
      const info = await stat(file);
      if (info.isDirectory()) { res.writeHead(404); return res.end('Not found'); }
      const data = await readFile(file);
      res.writeHead(200, {
        'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-cache',
        'content-length': data.length
      });
      if (req.method === 'HEAD') return res.end();
      res.end(data);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

  wss.on('connection', (ws) => {
    let player = null;
    let authed = false;
    let attempts = 0;
    const send = (obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); };
    const fail = (msg) => send({ t: 'auth', ok: false, error: msg });

    ws.on('message', (buf) => {
      let msg;
      try { msg = JSON.parse(buf.toString()); } catch { return; }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;

      if (!authed) {
        if (msg.t === 'ping') return send({ t: 'pong', c: msg.c });
        if (msg.t === 'register' || msg.t === 'login') {
          if (++attempts > 12) { send({ t: 'auth', ok: false, error: 'Too many tries. Wait a minute.' }); return ws.close(); }
          const username = cleanUsername(msg.username);
          const password = String(msg.password || '');
          if (username.length < 3) return fail('Username needs at least 3 letters or numbers.');
          if (password.length < 4) return fail('Password needs at least 4 characters.');
          if (msg.t === 'register') {
            const r = store.createAccount(username, password);
            if (!r.ok) return fail(r.error);
            authed = true;
            player = world.attach({ accountId: r.accountId, username }, send, () => ws.close());
          } else {
            const account = store.verifyAccount(username, password);
            if (!account) return fail('Wrong username or password.');
            authed = true;
            player = world.attach(account, send, () => ws.close());
          }
          return;
        }
        return fail('Please log in first.');
      }
      if (!player || !player.hasChar) { world.handle(player, msg); return; }
      if (msg.t === 'createChar' && player.hasChar) return;
      world.handle(player, msg);
    });

    ws.on('close', () => { if (player) world.detach(player); });
    ws.on('error', () => { if (player) world.detach(player); });
  });

  const timer = setInterval(() => {
    try { world.tick(); } catch (e) { console.error('tick error', e); }
  }, 100);

  if (backup) { backup.attach(store); backup.start(); }

  const HOST = process.env.HOST || '0.0.0.0';
  server.listen(PORT, HOST, () => {
    console.log(`Emberglen server listening on http://${HOST}:${PORT}`);
    for (const list of Object.values(os.networkInterfaces())) {
      for (const net of list || []) {
        if (net.family === 'IPv4' && !net.internal) console.log(`  same Wi-Fi: http://${net.address}:${PORT}`);
      }
    }
  });

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);
    try { world.saveAll(); } catch { /* ignore */ }
    if (backup) backup.stop();
    const done = () => { try { store.close(); } catch { /* ignore */ } process.exit(0); };
    const finish = () => { server.close(done); setTimeout(done, 1500).unref(); };
    if (backup && backup.enabled()) {
      // Last chance to push the newest save before the process ends.
      Promise.race([backup.flush(), new Promise(r => setTimeout(r, 4000))]).then(finish, finish);
    } else finish();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return { server, world, store, backup };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().catch((e) => { console.error('failed to start:', e); process.exit(1); });
}
