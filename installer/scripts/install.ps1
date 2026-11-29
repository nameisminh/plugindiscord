# Installs the prebuilt Equicord (with the MediaPanel plugin) into Discord desktop on Windows.
# Messages are written without Vietnamese accents so they show correctly in every console.
$ErrorActionPreference = "Stop"

$flavors = "Discord", "DiscordPTB", "DiscordCanary"
$source = Join-Path (Split-Path $PSScriptRoot -Parent) "equicord"
$target = Join-Path $env:APPDATA "MediaPanelEquicord"

if (-not (Test-Path (Join-Path $source "patcher.js"))) {
    Write-Host "LOI: Khong tim thay thu muc 'equicord'. Hay giai nen het file zip roi chay lai." -ForegroundColor Red
    exit 1
}

$installed = @($flavors | Where-Object { Test-Path (Join-Path $env:LOCALAPPDATA "$_\Update.exe") })
if (-not $installed.Count) {
    Write-Host "LOI: Khong tim thay Discord ban cai dat tren may tinh (Discord / PTB / Canary)." -ForegroundColor Red
    exit 1
}

Write-Host "Dang tat Discord..."
Get-Process -Name $flavors -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

Write-Host "Dang chep Equicord vao $target"
New-Item -ItemType Directory -Force $target | Out-Null
Copy-Item (Join-Path $source "*") $target -Recurse -Force

$patcher = Join-Path $target "patcher.js"
$index = "require(" + ($patcher | ConvertTo-Json) + ");"
$package = '{"name":"discord","main":"index.js"}'
$utf8 = New-Object Text.UTF8Encoding $false
$done = @()

foreach ($flavor in $installed) {
    $root = Join-Path $env:LOCALAPPDATA $flavor
    $app = Get-ChildItem $root -Directory -Filter "app-*" |
        Sort-Object { try { [version]$_.Name.Substring(4) } catch { [version]"0.0" } } -Descending |
        Select-Object -First 1
    if (-not $app) { continue }

    $resources = Join-Path $app.FullName "resources"
    $asar = Join-Path $resources "app.asar"
    $original = Join-Path $resources "_app.asar"

    if (Test-Path $asar -PathType Leaf) {
        if (Test-Path $original) {
            # Both files exist: a leftover from an older mod or an update. Discord's real app is the bigger one; the other is kept as a .old backup.
            if (-not (Test-Path $original -PathType Leaf)) {
                Write-Host "Bo qua $flavor`: _app.asar khong phai file, khong dam sua." -ForegroundColor Yellow
                continue
            }
            if ((Get-Item $original).Length -gt (Get-Item $asar).Length) {
                # The small app.asar is the loader of an Equicord/Vencord installed with the official installer.
                Move-Item $asar "$asar.old" -Force
                Write-Host "Chuyen tu ban Equicord/Vencord dang cai sang ban nay (loader cu luu thanh app.asar.old)." -ForegroundColor Yellow
            } else {
                Move-Item $original "$original.old" -Force
                Rename-Item $asar "_app.asar"
                Write-Host "Da don file Discord cu con sot lai (luu thanh .old)." -ForegroundColor Yellow
            }
            New-Item -ItemType Directory $asar | Out-Null
        } else {
            # Keep Discord's own app as _app.asar and put a small folder in its place that loads Equicord.
            Rename-Item $asar "_app.asar"
            New-Item -ItemType Directory $asar | Out-Null
        }
    } elseif (-not (Test-Path $original)) {
        Write-Host "Bo qua $flavor`: khong thay app.asar." -ForegroundColor Yellow
        continue
    } elseif (-not (Test-Path $asar)) {
        New-Item -ItemType Directory $asar | Out-Null
    }

    # Already modded (Vencord/Equicord) installs are switched over to this build.
    [IO.File]::WriteAllText((Join-Path $asar "index.js"), $index, $utf8)
    [IO.File]::WriteAllText((Join-Path $asar "package.json"), $package, $utf8)
    $done += $flavor
    Write-Host "Da cai vao $flavor ($($app.Name))" -ForegroundColor Green
}

if (-not $done.Count) {
    Write-Host "LOI: Khong cai duoc vao ban Discord nao." -ForegroundColor Red
    exit 1
}

foreach ($flavor in $done) {
    Start-Process (Join-Path $env:LOCALAPPDATA "$flavor\Update.exe") -ArgumentList "--processStart", "$flavor.exe"
}

Write-Host ""
Write-Host "XONG! Discord dang mo lai. Mo mot kenh chat va bat nhac (Spotify / YouTube) de thay thanh nhac." -ForegroundColor Green
Write-Host "Cai dat plugin: User Settings > Equicord > Plugins > MediaPanel."
