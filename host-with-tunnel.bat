@echo off
setlocal
cd /d "%~dp0"
title Emberglen launcher
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get it from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing server files...
  call npm install --no-audit --no-fund
)
echo Starting the game server in a new window...
start "Emberglen server" cmd /k "cd /d "%~dp0" && node server/server.js"
timeout /t 2 /nobreak >nul
where ngrok >nul 2>nul
if errorlevel 1 (
  echo.
  echo ngrok is not installed. See HOSTING-WINDOWS.md for the one-time setup.
  echo You can still use the local host.bat for same Wi-Fi play.
  pause
  exit /b 1
)
echo.
echo Starting the tunnel. Look for the "Forwarding" line with your https address below.
echo Friends use the web link https address, and wss://YOUR-ADDRESS/ws in the Android app.
echo Keep this window open while you play. Press Ctrl+C to stop the tunnel.
echo.
ngrok http 3000
pause
