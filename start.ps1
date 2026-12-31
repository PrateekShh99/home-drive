# SpaceDock — Start Script (Windows)
# Builds frontend (if missing) and launches the Rust server on http://127.0.0.1:7420

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$distIndex = Join-Path $root 'frontend\dist\index.html'

if (-not (Test-Path $distIndex)) {
  Write-Host 'Building frontend...' -ForegroundColor Cyan
  Push-Location (Join-Path $root 'frontend')
  npm run build
  Pop-Location
}

$cargo = Join-Path $env:USERPROFILE '.cargo\bin\cargo.exe'
if (-not (Test-Path $cargo)) { $cargo = 'cargo' }

$env:HOMEDRIVE_DIST = Join-Path $root 'frontend\dist'
$env:HOMEDRIVE_DATA = Join-Path $root '.spacedock'

Push-Location (Join-Path $root 'backend')
$releaseBin = Join-Path $root 'backend\target\release\spacedock-server.exe'
if (Test-Path $releaseBin) {
  & $releaseBin
} else {
  Write-Host 'Building & running Rust backend (release mode)...' -ForegroundColor Cyan
  $rustup = Join-Path $env:USERPROFILE '.cargo\bin\rustup.exe'
  $hasGnu = (Test-Path $rustup) -and ((& $rustup toolchain list) -match 'stable-x86_64-pc-windows-gnu')
  if ($hasGnu) {
    $winlibs = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Filter 'BrechtSanders.WinLibs*' -Directory -ErrorAction SilentlyContinue |
      ForEach-Object { Get-ChildItem $_.FullName -Filter 'mingw64' -Directory -Recurse -ErrorAction SilentlyContinue } |
      Select-Object -First 1
    if ($winlibs) { $env:Path = "$(Join-Path $winlibs.FullName 'bin');$env:Path" }
    & $cargo +stable-x86_64-pc-windows-gnu build --release
    & $releaseBin
  } else {
    & $cargo run --release
  }
}
Pop-Location
