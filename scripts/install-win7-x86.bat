@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0.."

rem Allow compatible Win7 backport / VxKex Node 20/22 binaries on Windows 7 (NT 6.1)
set "NODE_SKIP_PLATFORM_CHECK=1"

echo ========================================================================
echo   MastiBase Self-Hosted Backend - Windows 7 32-bit ^(x86^) Setup
echo ========================================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found in PATH!
  echo.
  echo IMPORTANT for Windows 7 32-bit ^(x86^):
  echo  - Official native Win7 Node v13.14.0 CANNOT run MastiBase ^(needs Node 20+ Web APIs^).
  echo  - Node v22 LTS is the last line with win-x86 zip builds.
  echo  - Standard Node 20/22 .zip requires a Win7 backport build OR VxKex + NODE_SKIP_PLATFORM_CHECK=1.
  echo  - See README.md Section "Windows 7 32-bit ^(x86^) Setup" for exact steps.
  pause
  exit /b 1
)

for /f "delims=" %%A in ('node -p "process.arch"') do set "NODE_ARCH=%%A"
for /f "delims=" %%V in ('node -p "process.version"') do set "NODE_VER=%%V"
echo [INFO] Detected Node.js %NODE_VER% ^(%NODE_ARCH%^)

if /I not "%NODE_ARCH%"=="ia32" (
  echo [WARN] Current Node.js architecture is "%NODE_ARCH%", not 32-bit ^(ia32^).
  echo        If this PC is 64-bit, use scripts\install-win7-x64.bat instead.
)

node -e "const [M,m]=process.version.slice(1).split('.').map(Number); if (M<20 || (M===20 && m<19)) process.exit(1);"
if errorlevel 1 (
  echo [ERROR] Node.js %NODE_VER% is too old for MastiBase ^(requires >= v20.19.0 or v22.12.0+^).
  echo         Node v13.14.0 lacks Web Fetch Request/Response, Readable.toWeb, and @noble/hashes support.
  pause
  exit /b 1
)

echo.
echo [1/4] Installing Node.js dependencies for 32-bit ^(ia32^)...
echo       ^(Note: rolldown, @tailwindcss/oxide, lightningcss, typescript@7 lack win32-ia32^)
echo       ^(binaries and are automatically skipped as optional packages.^)
call npm install --ignore-scripts
if errorlevel 1 (
  echo [ERROR] npm install failed.
  pause
  exit /b 1
)

echo.
echo [2/4] Creating .env and local video storage folders...
call node scripts\setup-storage.mjs
if errorlevel 1 (
  echo [ERROR] Storage setup failed.
  pause
  exit /b 1
)

echo.
echo [3/4] Checking pre-built Production Bundles ^(required on 32-bit x86^)...
if not exist "dist\index.html" (
  echo [WARN] "dist\index.html" not found!
  echo        Because Vite/Tailwind v4/LightningCSS do not ship 32-bit Windows binaries,
  echo        run "npm run build:all" on a 64-bit PC or GitHub Actions and copy "dist\"
  echo        and "dist-server\" into this folder before running scripts\start-win7-x86.bat.
) else (
  echo [OK] Frontend bundle dist\index.html found.
)

if not exist "dist-server\server.mjs" (
  echo [INFO] Attempting to build dist-server\server.mjs using @esbuild/win32-ia32...
  call node scripts\build-server.mjs
  if errorlevel 1 (
    echo [WARN] Could not build dist-server\server.mjs locally on this machine.
    echo        Copy "dist-server\server.mjs" from a 64-bit build machine ^(npm run build:server^).
  )
) else (
  echo [OK] Pure-JS backend bundle dist-server\server.mjs found.
)

echo.
echo [4/4] Running Windows 7 Compatibility Diagnostic...
call node scripts\check-win7-compat.mjs

echo.
echo ========================================================================
echo   Windows 7 32-bit ^(x86^) Setup Summary
echo ========================================================================
echo   1. PostgreSQL for 32-bit Windows 7: Use PostgreSQL 10.23 ^(x86 EDB installer^),
echo      OR leave PGPASSWORD empty in .env to run in Local JSON Fallback mode.
echo   2. FFmpeg for 32-bit Windows 7: Use FFmpeg 4.3.1 ^(win32 static build^) and set
echo      FFMPEG_PATH / FFPROBE_PATH in .env if not in system PATH.
echo   3. Apply PostgreSQL tables without drizzle-kit:
echo        npm run db:migrate:sql
echo   4. Start MastiBase Server ^(Production Pure-JS Mode^):
echo        scripts\start-win7-x86.bat
echo ========================================================================
pause
