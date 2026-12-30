# Emberglen

A small online 2D fantasy RPG to play with friends. One shared world, one version: a web build and an Android app, both made with Godot 4.8.

## The story

Emberglen is a quiet town at the edge of the Glowmoss Wilds. Old folk say the Hollow King sleeps under the ruins to the east, waiting for his crown of bone to be whole again. This season the moss has gone dark, and the road is no longer safe.

You arrive as a new adventurer with a starter weapon and a name to make. Talk to Elder Maribel at the town hall, help the townsfolk, and follow the east road into the wilds. The Hollow Deep is dark, and the Hollow King waits at the bottom of it.

## Play now

- **Phone:** download the APK from the [v0.1.0 release](https://github.com/raffsauce/Emberglen/releases/tag/v0.1.0), open it on the phone, and allow install from this source when Android asks. Android 7 or newer is needed.
- **Browser, on your own computer:**

  ```bash
  npm install
  npm start
  ```

  This needs Node.js 22.5 or newer. Then open <http://localhost:3000>. Friends on the same network can join at `http://<your-computer-ip>:3000`.

## How to play

1. Make an account (username and password), then make one hero: class (Warrior, Mage, Thief or Priest), gender, hair style, hair color and name.
2. Move with the round stick at the bottom left. On a keyboard, use WASD or the arrow keys.
3. Fight with the red **Attack** button, or Space / J. Hold it to keep swinging. Press 1, 2 or 3 for your skills; the second and third skill unlock at level 5 and level 10.
4. Talk to people with the orange **Talk** button (it shows the name of a nearby person), or press E. A yellow **!** over a head means a new quest. A green **?** means a quest is ready to hand in.
5. Use the **Health** and **Mana** buttons when you are low. Restock potions and gear from the shopkeepers in town.
6. Follow the brick road east through the gate to the Glowmoss Wilds. Slimes, imps and moss wolves give loot and levels. The portal in the wilds leads down to the Hollow Deep and the Hollow King.
7. Play together: open **Party** to invite other players (up to 8), open **Chat** to talk, and tap another player to see their hero and trade with them.
8. Characters save on the server by themselves.

Top buttons: **Bag** (B), **Quests** (Q), **Party**, **Skills**, **Help** (H), **Chat** (C or Enter). **Esc** closes a window.

## For developers

- `public/shared/data.json` holds all game data: classes, skills, items, monsters, NPCs, quests and maps.
- `server/` is the Node.js game server (WebSocket + SQLite). `npm test` runs the server tests. Settings come from environment variables: `PORT`, `HOST`, `DATABASE_PATH` or `DATA_DIR`, and the optional `SAVE_BACKUP_*` set.
- `godot/` is the client. `godot/build-web.sh` writes the browser build into `public/`. `godot/build-apk.sh <file.apk>` builds the Android app.
- Hero frames (idle, walk, attack, cast) and weapons are drawn by `tools/hero_art.mjs` with the pixel-art rig in `tools/rig/` (32x64 frames on the world pixel grid, 3-tone shading, hand-placed pixel faces and hair, 1px dark outline). It writes `godot/assets/px/heroes/` and `godot/px_anim.gd`. Run `node tools/hero_art.mjs` to rebuild them.

```
public/    browser build (index.*) and shared game data (shared/)
server/    game server and its tests
godot/     Godot 4.8 client, sprites, build scripts, tests
tools/     art scripts (hero frames and weapons, world restyle)
```
