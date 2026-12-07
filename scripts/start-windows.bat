@echo off
setlocal
cd /d "%~dp0.."

call node scripts\setup-storage.mjs

if /I "%~1"=="--prod" (
  echo [MastiBase] Building frontend and starting production server...
  call npm run build
  if errorlevel 1 exit /b 1
  call npm run start:prod
) else (
  echo [MastiBase] Starting MastiBase Self-Hosted server on http://localhost:3000 ...
  call npm run dev
)
