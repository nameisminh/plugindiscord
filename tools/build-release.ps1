# Builds Equicord with the MediaPanel plugin and packs release\MediaPanel-Discord.zip,
# the file people download from GitHub Releases and install with CaiDat.bat.
#
# Needs Git, Node.js 22+ and pnpm on PATH. Usage:
#   powershell -ExecutionPolicy Bypass -File tools\build-release.ps1
#   powershell -ExecutionPolicy Bypass -File tools\build-release.ps1 -EquicordRef <branch, tag or commit>

param(
    # Where the Equicord source is cloned (reused on later runs).
    [string]$EquicordDir = (Join-Path (Split-Path $PSScriptRoot -Parent) ".build\Equicord"),
    # Equicord branch, tag or commit to build against.
    [string]$EquicordRef = "main"
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent

function Invoke-Step([string]$what, [scriptblock]$run) {
    Write-Host "==> $what" -ForegroundColor Cyan
    & $run
    if ($LASTEXITCODE) { throw "$what failed (exit code $LASTEXITCODE)." }
}

foreach ($tool in "git", "node", "pnpm") {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "'$tool' was not found. Install Git and Node.js 22+ (for example: winget install Git.Git OpenJS.NodeJS.LTS), then run: npm install -g pnpm"
    }
}

# 1. Equicord source
if (-not (Test-Path (Join-Path $EquicordDir "package.json"))) {
    Invoke-Step "Cloning Equicord" { git clone https://github.com/Equicord/Equicord.git $EquicordDir }
}
Push-Location $EquicordDir
try {
    Invoke-Step "Checking out Equicord $EquicordRef" { git fetch --depth 1 origin $EquicordRef; if (-not $LASTEXITCODE) { git checkout --force FETCH_HEAD } }
    Invoke-Step "Installing Equicord dependencies" { pnpm install --frozen-lockfile }

    # 2. Plugin goes in as a userplugin (".desktop" = desktop-only, so its native part is built too)
    $target = Join-Path $EquicordDir "src\userplugins\mediaPanel.desktop"
    if (Test-Path $target) { Remove-Item $target -Recurse -Force }
    New-Item -ItemType Directory -Force $target | Out-Null
    Copy-Item (Join-Path $root "plugin\mediaPanel.desktop\*") $target -Recurse -Force

    # 3. Build. The updater is turned off: it would replace this build with official Equicord and drop the plugin.
    Invoke-Step "Building Equicord with MediaPanel" { pnpm build --disable-updater }
    $hash = (git rev-parse --short HEAD).Trim()
} finally {
    Pop-Location
}

# 4. Package: installer + built Equicord + plugin source (GPL-3.0 asks for the source to travel with the build)
$release = Join-Path $root "release"
$stage = Join-Path $release "MediaPanel-Discord"
$zip = Join-Path $release "MediaPanel-Discord.zip"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
if (Test-Path $zip) { Remove-Item $zip -Force }
New-Item -ItemType Directory -Force (Join-Path $stage "equicord"), (Join-Path $stage "source\mediaPanel.desktop") | Out-Null

Copy-Item (Join-Path $root "installer\*") $stage -Recurse -Force
Get-ChildItem (Join-Path $EquicordDir "dist\desktop") -File |
    Where-Object { $_.Extension -ne ".map" } |
    Copy-Item -Destination (Join-Path $stage "equicord")
Copy-Item (Join-Path $root "plugin\mediaPanel.desktop\*") (Join-Path $stage "source\mediaPanel.desktop") -Recurse -Force
Copy-Item (Join-Path $root "LICENSE") $stage

if (-not (Test-Path (Join-Path $stage "equicord\patcher.js"))) { throw "The build did not produce dist\desktop\patcher.js." }

Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)
Remove-Item $stage -Recurse -Force

$size = [math]::Round((Get-Item $zip).Length / 1MB, 2)
Write-Host ""
Write-Host "Done: $zip ($size MB, Equicord $hash)" -ForegroundColor Green
Write-Host "Upload this file to a new GitHub Release so the README download link works."
