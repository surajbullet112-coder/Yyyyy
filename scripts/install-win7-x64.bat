@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0.."

rem Allow compatible Win7 backport / VxKex Node 20/22 binaries on Windows 7 (NT 6.1)
set "NODE_SKIP_PLATFORM_CHECK=1"

echo ========================================================================
echo   MastiBase Self-Hosted Backend - Windows 7 64-bit ^(x64^) Setup
echo ========================================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found in PATH!
  echo.
  echo IMPORTANT for Windows 7 SP1 64-bit ^(x64^):
  echo  - Install Windows 7 SP1 + KB2999226 ^(Universal CRT^) + KB3063858.
  echo  - Official native Win7 Node v13.14.0 CANNOT run MastiBase ^(needs Node 20+ Web APIs^).
  echo  - Use a Win7-compatible Node v20.19+ / v22.12+ x64 zip ^(via VxKex or Win7 backport^)
  echo    with NODE_SKIP_PLATFORM_CHECK=1.
  pause
  exit /b 1
)

for /f "delims=" %%A in ('node -p "process.arch"') do set "NODE_ARCH=%%A"
for /f "delims=" %%V in ('node -p "process.version"') do set "NODE_VER=%%V"
echo [INFO] Detected Node.js %NODE_VER% ^(%NODE_ARCH%^)

if /I not "%NODE_ARCH%"=="x64" (
  echo [WARN] Detected Node architecture "%NODE_ARCH%". For 32-bit Windows 7 use scripts\install-win7-x86.bat.
)

node -e "const [M,m]=process.version.slice(1).split('.').map(Number); if (M<20 || (M===20 && m<19)) process.exit(1);"
if errorlevel 1 (
  echo [ERROR] Node.js %NODE_VER% is too old for MastiBase ^(requires >= v20.19.0 or v22.12.0+^).
  pause
  exit /b 1
)

echo.
echo [1/4] Installing Node.js dependencies for 64-bit ^(x64^)...
call npm install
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
echo [3/4] Building Pure-JS Backend ^(dist-server\server.mjs^) & Frontend ^(dist\^)...
if not exist "dist-server\server.mjs" (
  call node scripts\build-server.mjs
)
if not exist "dist\index.html" (
  echo [INFO] Trying local Vite production build ^(requires Win7 x64 UCRT/VxKex for Rust addons^)...
  call npm run build
  if errorlevel 1 (
    echo [WARN] Vite native Rust build failed on this Windows 7 environment.
    echo        Safe workaround: Run "npm run build:all" on a Windows 10/11 or Linux PC
    echo        and copy the "dist\" and "dist-server\" folders to this PC.
  )
)

echo.
echo [4/4] Running Windows 7 Compatibility Diagnostic...
call node scripts\check-win7-compat.mjs

echo.
echo ========================================================================
echo   Windows 7 64-bit ^(x64^) Setup Summary
echo ========================================================================
echo   1. PostgreSQL for 64-bit Windows 7: Use PostgreSQL 14.x ^(x64 official Win7 matrix^)
echo      OR leave PGPASSWORD empty in .env to run in Local JSON Fallback mode.
echo   2. FFmpeg for 64-bit Windows 7: Use FFmpeg 7.0 ^(64-bit build, pre-Win10 target^)
echo      and set FFMPEG_PATH / FFPROBE_PATH in .env if not in system PATH.
echo   3. Apply PostgreSQL tables:
echo        npm run db:push   ^(or pure-JS fallback: npm run db:migrate:sql^)
echo   4. Start MastiBase Server:
echo        scripts\start-win7-x64.bat
echo ========================================================================
pause
