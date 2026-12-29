# Emberglen 0.1.0

A small online 2D fantasy role-playing game for Android and the web, made for playing with a few friends (about 4 to 10 people). Every name, line of text, piece of art and the whole world are new.

This is the fresh 0.1.0 start: one client, one version.

- **Client:** one Godot 4.8 game in `godot/`, exported two ways: the website at the main address (WebAssembly in the browser) and the Android app. No HTML game page, no classic JavaScript client.
- **Server:** Node.js with WebSockets (`ws`) and SQLite (`node:sqlite`).
- **Art:** pixel-art sprites and pixel world tiles (hero sprites for every class, armor, hair style and weapon, six monsters, trees, willows, bushes, flowers, lanterns, rocks, buildings, fountain, water and dungeon tiles), plus character portraits and title art, all made for this project. Effects and light are drawn in code.
- **Style and motion:** the world look and the character motion follow the Aetherwild Pixel Edition: vivid yellow-green grass, warm sandstone brick paths, blossom beds under trees, flowering vines on buildings, lantern glow and fireflies; heroes use a cut-out walk (legs step under a bobbing, leaning body) and idle breathing.

## What is in 0.1.0

- Accounts (username + password) and one character per account, saved on the server automatically.
- Four classes: Warrior, Mage, Thief, Priest. Three skills each, unlocked at levels 1, 5 and 10.
- Character look: pick the gender (Boy or Girl), the hair style (Short, Bob, Long, Ponytail, Twin tails, Spiky) and the hair color (Chestnut, Black, Blonde, Copper, Silver, Midnight blue, Moss green, Rose pink).
- Shared world: Emberglen Town (safe, 6 NPCs), Glowmoss Wilds (slimes, imps, moss wolves) and the Hollow Deep dungeon (cinder bats, bone wardens, the Hollow King boss). New players start just south of the fountain.
- 7 quests: one main story chain that leads to the dungeon, plus side quests (talk, defeat, collect, visit).
- Loot, gold, potions, equipment, shops, storage, level ups, a bag, quest log and a help screen.
- Tap another player to see their character sheet (stats, health, gear). Trade items and gold with them; both sides press Ready. Shopkeepers buy spare gear at 40% of the price.
- Party (up to 8), shared experience for nearby party members, party health bars, world chat and party chat.
- Touch controls: virtual stick, attack, skills and potion buttons. Keyboard also works on desktop (WASD, 1-3, Space, J, E, C/Enter, B, Q, H, Esc).
- Hold Attack (or Space / J) to keep swinging: each swing uses the class attack cooldown on both client and server, so every swing the client shows is a real attack.
- Sound: original music loop per map and sound effects for clicks, attacks, hits, crits, skills, healing, potions, loot, level ups, death, portaling, quests and chat. Sound can be turned off in Help.
- New characters start at full health and mana, with their class starter weapon (Novice Blade, Apprentice Staff, Twin Daggers or Novice Crook).

## Run locally

```bash
npm install
npm start          # serves http://localhost:3000 and the WebSocket at /ws
npm test           # server unit tests (node --test)
```

Open `http://localhost:3000` in a browser (use a phone-sized window or your phone on the same network).

Environment variables:

| Name | Default | Use |
| --- | --- | --- |
| `PORT` | `3000` | HTTP + WebSocket port |
| `HOST` | all interfaces | Bind address |
| `DATABASE_PATH` | `data/emberglen.db` | SQLite file |
| `DATA_DIR` | - | Folder for `emberglen.db` |
| `SAVE_BACKUP_REPO` | _(off)_ | GitHub repo for save backups, for example `raffsauce/emberglen-saves` (private) |
| `SAVE_BACKUP_TOKEN` | _(off)_ | GitHub token with read/write access to that repo |
| `SAVE_BACKUP_KEY` | _(off)_ | Passphrase that encrypts the backup file; keep it safe |
| `SAVE_BACKUP_INTERVAL_MS` | `15000` | How often a changed save is pushed |

On a host with no permanent disk (for example Render without a disk), the database is lost when the service restarts. Attach a Render disk mounted at `/var/data` and set `DATA_DIR=/var/data` to keep accounts and characters.

## Tests

```bash
npm test           # server unit tests (node --test)
```

Godot client checks (need the Godot 4.8 binary and a running server):

```bash
# headless end-to-end test against a local server on port 3100
DATABASE_PATH=/tmp/gt.db PORT=3100 node server/server.js &
godot --headless --path godot -s res://tests/smoke.gd -- --server=ws://127.0.0.1:3100/ws
# headless draw probe: runs every map and effect drawing branch
godot --headless --path godot -s res://tests/draw_probe.gd
```

## One client, two builds: Android app and website

The game client is ONE Godot 4.8 project in `godot/`. It draws the world, characters, effects, HUD and panels with Godot's 2D engine and connects to the WebSocket server. It is built two ways:

- **Website (the main site, `/`)**: the Godot web export (WebAssembly). Files: `public/index.html`, `index.js`, `index.wasm`, `index.pck` and the small `index.*` support files. Rebuild with `godot/build-web.sh`.
- **Android app**: the Godot Android export (debug-signed APK). Rebuild with `godot/build-apk.sh <output.apk>`.

**Game data lives in ONE file: `public/shared/data.json`.** Classes, skills, items, monsters, NPCs, quests and maps are all there. The server reads it (`public/shared/data.js` is only a small loader plus rule helpers). The Godot project never keeps its own copy: `godot/build-web.sh` and `godot/build-apk.sh` copy the JSON to `godot/shared/data.json` (ignored by git) before each build, and the test scripts do the same. Change stats, prices, quests or maps in `public/shared/data.json` only.

**Server rules** (movement, combat, loot, accounts, saves, trading) live in `server/world.js`.

### Update checklist

| What you changed | What to rebuild / push |
| --- | --- |
| `public/shared/data.json` (items, monsters, quests, maps) | server tests, then rebuild web (`godot/build-web.sh`) and Android (`godot/build-apk.sh`), push |
| `godot/` scripts, sprites, UI | rebuild web and Android, push; attach the new APK to the GitHub release |
| `server/` rules | run `npm test`, push (Render redeploys and the web build is served from the same repo) |

Pushing to `main` updates the website automatically when Render serves `public/` and starts the server. The Android APK is not auto-updated: upload it to the GitHub release and players install it.

### Build the web version and the Android app

Build needs: the Godot 4.8 editor binary (set `GODOT_BIN` or pass it on the path), the Godot 4.8 export templates (`web_nothreads_release.zip`, `web_nothreads_debug.zip`, Android parts) in `~/.local/share/godot/export_templates/4.8.stable`, JDK 21 and the Android SDK (platform android-36, build-tools 36.1.0, `ANDROID_HOME`).

```bash
GODOT_BIN=/path/to/godot godot/build-web.sh            # writes public/index.* (the website)
GODOT_BIN=/path/to/godot godot/build-apk.sh build/emberglen-godot-0.1.0.apk
npm test                                               # server unit tests (read the shared JSON)
```

The website connects to the server that served the page (`ws://` or `wss://` + same host + `/ws`); the Android app connects to `wss://emberglen.onrender.com/ws` by default, and the address can be changed on the login screen under "Server address".

The Android preset exports arm64-v8a with a debug key. Edit `godot/export_presets.cfg` to change the package name, version or signing.

## Save backups on GitHub

The live database is always SQLite. When the three `SAVE_BACKUP_*` variables are set, the server also does this:

- **On boot:** downloads the encrypted snapshot from the backup repo and writes it to the database path before the game starts.
- **While running:** about every 10 seconds, if anything was saved, it uploads a new encrypted snapshot (`save.enc`, AES-256-GCM with `SAVE_BACKUP_KEY`) and updates `characters.md`, a short table of character names with class, level and map.
- **On shutdown:** pushes one last snapshot before the process exits.

If GitHub is unreachable, the game keeps saving to the local disk file and retries the backup on the next tick.

## Deploy on Render

1. Push this repo to GitHub.
2. In Render: **New -> Web Service** and pick the repo. Settings: build command `npm install`, start command `npm start`.
3. For a database that survives restarts, add a Render Disk with mount path `/var/data` and set the env var `DATA_DIR=/var/data`.
4. Render sets `PORT` and gives HTTPS. Players enter `wss://<your-service>.onrender.com/ws` as the server address in the app. On the web version the address is filled in for you.

A push to `main` can also start a GitHub Actions workflow (`.github/workflows/deploy.yml`) that asks Render to deploy the service. It needs the repository secret `RENDER_API_KEY` and the Render service id in the workflow file.

## Install on a phone

The APK is attached to the GitHub release. Open the release link on the phone, download the APK, allow the browser to install apps from this source, and install. Android 7 or newer is needed.

## Project layout

```
public/            website: Godot web export at the root (index.html, index.js, index.wasm, index.pck)
public/shared/     THE game data: data.json (+ data.js loader/helpers used by the server)
godot/             Godot 4.8 client for Android and web (main.gd, world_view.gd, data.gd, net.gd, tests/, build-apk.sh, build-web.sh)
server/            server.js (HTTP + WebSocket), world.js (game logic), db.js (SQLite), backup.js
server/test/       unit tests for the world logic
tools/             art helper scripts (restyle_world.mjs: palette and blossom pass on the world sprites)
```
