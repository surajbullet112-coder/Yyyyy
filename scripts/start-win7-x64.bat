@echo off
setlocal
cd /d "%~dp0.."

set "NODE_SKIP_PLATFORM_CHECK=1"

call node scripts\setup-storage.mjs
if errorlevel 1 exit /b 1

if /I "%~1"=="--dev" (
  echo [MastiBase] Starting MastiBase Dev Mode on http://localhost:3000 ...
  call npm run dev
  exit /b %errorlevel%
)

set "NODE_ENV=production"
if not exist "dist\index.html" (
  echo [MastiBase] Building frontend dist\ ...
  call npm run build
  if errorlevel 1 (
    echo [ERROR] Frontend build failed. Copy pre-built "dist\" from a Windows 10/11 or Linux machine.
    pause
    exit /b 1
  )
)

if not exist "dist-server\server.mjs" (
  call node scripts\build-server.mjs
)

if exist "dist-server\server.mjs" (
  echo [MastiBase] Starting MastiBase Win7 x64 Production Server on http://localhost:3000 ...
  node dist-server\server.mjs
) else (
  call npm run start:prod
)
