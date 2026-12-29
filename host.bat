@echo off
setlocal
cd /d "%~dp0"
title Emberglen server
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
echo.
echo Your local addresses, friends on the same Wi-Fi can use them:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4 Address"') do echo   http://%%a:3000
echo   WebSocket for the app: ws://YOUR-IP:3000/ws
echo.
echo Press Ctrl+C to stop the game server.
node server/server.js
pause
