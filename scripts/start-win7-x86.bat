@echo off
setlocal
cd /d "%~dp0.."

set "NODE_SKIP_PLATFORM_CHECK=1"
set "NODE_ENV=production"

call node scripts\setup-storage.mjs
if errorlevel 1 exit /b 1

if not exist "dist\index.html" (
  echo [ERROR] Pre-built frontend "dist\index.html" is missing!
  echo         On 32-bit Windows 7, build "dist\" and "dist-server\" on a 64-bit machine
  echo         using "npm run build:all" and copy those folders here.
  pause
  exit /b 1
)

if exist "dist-server\server.mjs" (
  echo [MastiBase] Starting Pure-JS Backend ^(Win7 x86 compatible^) on http://localhost:3000 ...
  node dist-server\server.mjs
) else (
  echo [WARN] dist-server\server.mjs not found; falling back to tsx ^(needs @esbuild/win32-ia32^)...
  call npm run start:prod
)
