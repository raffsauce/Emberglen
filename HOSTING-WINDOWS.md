# Host Emberglen on your Windows PC

Your saves stay on your PC in `data\emberglen.db`. Copy that file to back it up.
The server must run on the PC while friends play. Keep the PC awake (no sleep).

## What you need on the PC (one time)

1. **Node.js 22 or newer** — download the LTS installer from https://nodejs.org and install with default options.
2. **ngrok** (free account, gives one fixed address that does not change between runs):
   - Install: open PowerShell and run `winget install ngrok -s msstore` (or download from https://ngrok.com/download).
   - Create a free account at https://dashboard.ngrok.com and open "Your Authtoken".
   - Copy the token and run once: `ngrok config add-authtoken <your token>`.
   - Your fixed address is on the ngrok dashboard under Domains, like `your-name.ngrok-free.dev`.
   - Free limits: 1 GB traffic and 20,000 web requests per month. The game sends small text messages, so this is plenty for a few friends. WebSocket (the game connection) works with no warning page.

## Every time you want to play

1. Double-click **`host-with-tunnel.bat`** in this folder.
   - The first window runs the game server.
   - The second window runs ngrok and prints the public address.
2. Windows Firewall may ask once: click **Allow** for Node.js on private networks.
3. Tell friends:
   - Web: open `https://<your-name>.ngrok-free.dev/` in a browser. If ngrok shows a warning page, click **Visit Site** once.
   - Android app: in the "Server address" box enter `wss://<your-name>.ngrok-free.dev/ws` and tap Save.
4. Keep both windows open while you play. Close them to stop the game. Saves are already written to `data\emberglen.db`.

## Same Wi-Fi only (no tunnel)

Double-click **`host.bat`**. It prints your local address like `http://192.168.1.20:3000`.
Friends on your Wi-Fi use `http://192.168.1.20:3000` (or `ws://192.168.1.20:3000/ws` in the app).

## Without an ngrok account: Cloudflare quick tunnel

Install cloudflared (`winget install --id Cloudflare.cloudflared`), then run `cloudflared tunnel --url http://localhost:3000` next to the server.
It prints an `https://something.trycloudflare.com` address. It needs no account, but the address changes every time you start it, so friends must re-enter it.

## Test it

1. On the PC, open `http://localhost:3000` and make an account.
2. On your phone, turn Wi-Fi off (use mobile data), set the server address, and log in.
3. Ask one friend to join. You should both see each other in town.

## Problems

- **"Could not reach the server"**: check both windows are still open, and that the address starts with `wss://` and ends with `/ws` in the app.
- **ngrok says "endpoint offline"**: the ngrok window was closed. Start `host-with-tunnel.bat` again; the address stays the same.
- **Characters missing after moving the game folder**: copy `data\emberglen.db` along with the folder.
