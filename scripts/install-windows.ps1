$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  MastiBase Self-Hosted Backend - Windows PowerShell Setup" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "[ERROR] Node.js not found. Install Node.js 20+ from https://nodejs.org/" -ForegroundColor Red
  exit 1
}

Write-Host "[1/4] Checking Node.js version: $(node -v)" -ForegroundColor Green

Write-Host "[2/4] Installing npm dependencies..." -ForegroundColor Yellow
npm install
if ($LASTEXITCODE -ne 0) {
  Write-Host "[ERROR] npm install failed." -ForegroundColor Red
  exit 1
}

Write-Host "[3/4] Initializing local video storage folders and .env..." -ForegroundColor Yellow
node scripts/setup-storage.mjs
if ($LASTEXITCODE -ne 0) {
  Write-Host "[ERROR] setup-storage.mjs failed." -ForegroundColor Red
  exit 1
}

Write-Host "[4/4] Checking optional FFmpeg for multi-quality HLS encoding..." -ForegroundColor Yellow
if (Get-Command ffmpeg -ErrorAction SilentlyContinue) {
  Write-Host "FFmpeg detected: OK" -ForegroundColor Green
} else {
  Write-Host "FFmpeg not installed yet. Optional install command: winget install Gyan.FFmpeg" -ForegroundColor DarkYellow
}

Write-Host ""
Write-Host "Setup complete!" -ForegroundColor Green
Write-Host "  1. Edit .env and enter your PostgreSQL credentials (PGHOST, PGUSER, PGPASSWORD, PGDATABASE)."
Write-Host "  2. Run 'npm run db:push' to create PostgreSQL tables."
Write-Host "  3. Start server with 'npm run dev' or '.\scripts\start-windows.bat'."
