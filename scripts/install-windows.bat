@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0.."

echo ========================================================
echo   MastiBase Self-Hosted Backend - Windows Setup
echo ========================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found! Please install Node.js LTS ^(20+^) from https://nodejs.org/
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm not found! Please reinstall Node.js LTS.
  pause
  exit /b 1
)

echo [1/3] Installing Node.js dependencies...
call npm install
if errorlevel 1 (
  echo [ERROR] npm install failed.
  pause
  exit /b 1
)

echo.
echo [2/3] Creating .env and local video storage folders...
call node scripts\setup-storage.mjs
if errorlevel 1 (
  echo [ERROR] Storage setup failed.
  pause
  exit /b 1
)

echo.
echo [3/3] Setup Complete!
echo.
echo Next Steps on Your Windows PC:
echo   1. Open ".env" in Notepad/VS Code and set your PostgreSQL password ^(PGPASSWORD^).
echo      ^(Or leave PGPASSWORD empty if you want to run using local JSON storage first.^)
echo   2. Create PostgreSQL database "mastibase" and run:  npm run db:push
echo   3. Start server anytime by running:  scripts\start-windows.bat
echo.
pause
