# Removes the Equicord loader from Discord desktop and puts Discord's own app back.
$ErrorActionPreference = "Stop"

$flavors = "Discord", "DiscordPTB", "DiscordCanary"
$target = Join-Path $env:APPDATA "MediaPanelEquicord"

Write-Host "Dang tat Discord..."
Get-Process -Name $flavors -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

$restored = @()
foreach ($flavor in $flavors) {
    $root = Join-Path $env:LOCALAPPDATA $flavor
    if (-not (Test-Path $root)) { continue }
    foreach ($app in Get-ChildItem $root -Directory -Filter "app-*") {
        $resources = Join-Path $app.FullName "resources"
        $asar = Join-Path $resources "app.asar"
        $original = Join-Path $resources "_app.asar"
        if ((Test-Path $asar -PathType Container) -and (Test-Path $original -PathType Leaf)) {
            Remove-Item $asar -Recurse -Force
            Rename-Item $original "app.asar"
            Write-Host "Da go khoi $flavor ($($app.Name))" -ForegroundColor Green
            if ($restored -notcontains $flavor) { $restored += $flavor }
        }
    }
}

if (Test-Path $target) { Remove-Item $target -Recurse -Force }

foreach ($flavor in $restored) {
    Start-Process (Join-Path $env:LOCALAPPDATA "$flavor\Update.exe") -ArgumentList "--processStart", "$flavor.exe"
}

Write-Host ""
if ($restored.Count) {
    Write-Host "XONG! Discord da tro ve ban goc." -ForegroundColor Green
} else {
    Write-Host "Khong thay ban cai nao can go." -ForegroundColor Yellow
}
Write-Host "Cai dat cua Equicord van con trong %APPDATA%\Equicord, xoa thu muc do neu khong can nua."
