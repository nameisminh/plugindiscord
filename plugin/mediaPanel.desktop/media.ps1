$ErrorActionPreference = "Stop"
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -Namespace MediaPanel -Name Keys -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace MediaPanel {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator { int _0(); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device); }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionManager2 { int _0(); int _1(); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e); }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, out IAudioSessionControl2 s); }

    [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionControl2 { int _0(); int _1(); int _2(); int _3(); int _4(); int _5(); int _6(); int _7(); int _8(); int _9(); int _10(); [PreserveSig] int GetProcessId(out uint pid); }

    [ComImport, Guid("1C158861-B533-4B30-B1CF-E853E51C59B8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IChannelAudioVolume {
        [PreserveSig] int GetChannelCount(out uint count);
        [PreserveSig] int SetChannelVolume(uint index, float level, ref Guid ctx);
        [PreserveSig] int GetChannelVolume(uint index, out float level);
    }

    public static class Audio {
        static List<IChannelAudioVolume> Find(string name) {
            var list = new List<IChannelAudioVolume>();
            // No speakers or headphones (unplugged, Bluetooth gone): there is simply no volume to read.
            IMMDevice device;
            if (((IMMDeviceEnumerator)new MMDeviceEnumerator()).GetDefaultAudioEndpoint(0, 1, out device) < 0|| device == null) return list;
            var iid = typeof(IAudioSessionManager2).GUID;
            object o;
            if (device.Activate(ref iid, 23, IntPtr.Zero, out o) < 0|| o == null) return list;
            IAudioSessionEnumerator sessions;
            if (((IAudioSessionManager2)o).GetSessionEnumerator(out sessions) < 0|| sessions == null) return list;
            int count;
            if (sessions.GetCount(out count) != 0) return list;
            for (int i = 0; i < count; i++) {
                IAudioSessionControl2 ctl;
                if (sessions.GetSession(i, out ctl) < 0|| ctl == null) continue;
                uint pid;
                if (ctl.GetProcessId(out pid) < 0|| pid == 0) continue;
                try {
                    using (var p = Process.GetProcessById((int)pid))
                        if (string.Equals(p.ProcessName, name, StringComparison.OrdinalIgnoreCase))
                            list.Add((IChannelAudioVolume)ctl);
                } catch (ArgumentException) {
                } catch (InvalidOperationException) { }
            }
            return list;
        }

        public static int Get(string name) {
            foreach (var v in Find(name)) {
                float level;
                v.GetChannelVolume(0, out level);
                return (int)Math.Round(level * 100);
            }
            return -1;
        }

        public static void Set(string name, int percent) {
            var ctx = Guid.Empty;
            float level = Math.Max(0, Math.Min(100, percent)) / 100f;
            foreach (var v in Find(name)) {
                uint count;
                v.GetChannelCount(out count);
                for (uint c = 0; c < count; c++) v.SetChannelVolume(c, level, ref ctx);
            }
        }
    }
}
"@

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1

function Wait-Op($op, [type]$type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
    if (-not $task.Wait(3000)) { throw "Media request timed out." }
    $task.Result
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asStream = [System.IO.WindowsRuntimeStreamExtensions].GetMethod("AsStreamForRead", [type[]]@([Windows.Storage.Streams.IInputStream]))
$T = "Windows.Media.Control.GlobalSystemMediaTransportControlsSession"
$manager = Wait-Op ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([type]"${T}Manager")

# Which players count: music apps always; web browsers only for YouTube and music sites.
$musicApps = "spotify|applemusic|itunes|deezer|tidal|amazonmusic|amazon\.music|youtube-?music|ytm|foobar2000|aimp|musicbee|winamp|soundcloud|zingmp3|nhaccuatui"
# Firefox reports a hash instead of its name.
$browsers = "edge|chrome|firefox|308046B0AF4A39CB|opera|brave|vivaldi|coc"
# Social and video sites that are not music. Matched only where a site puts its own name, so a YouTube song
# called "TikTok Remix" still shows.
$social = "tiktok|facebook|instagram|threads|twitter|reddit|twitch|messenger|zalo|discord|netflix|bilibili"
$socialTitle = "(^|[\s|·•–—-])($social)(\.com)?\s*$"
# A bare site name or web address in place of the artist ("www.facebook.com"), but not names like "Mr.Siro".
$socialArtist = "^(www\.)?($social)(\.com)?$|^([\w-]+\.)+(com|net|org|vn|tv|me|io|gg)$"

<#
  YouTube, YouTube Music, Spotify web, SoundCloud, Zing MP3 and other music sites tell the browser the song and the
  artist (channel). Facebook, TikTok and most other pages don't: the browser then reports only the page title with
  no artist. So in a browser a session counts only when it has an artist and does not look like a social site.
#>
function Test-Session($x) {
    if (-not $x) { return $false }
    $app = $x.SourceAppUserModelId
    if ($app -match $musicApps) { return $true }
    if ($app -notmatch $browsers) { return $false }
    try {
        $p = Wait-Op ($x.TryGetMediaPropertiesAsync()) ([type]"${T}MediaProperties")
    } catch { return $false }
    $artist = "$($p.Artist)".Trim()
    $title = "$($p.Title)".Trim()
    return $artist -and $artist -notmatch $socialArtist -and $title -notmatch $socialTitle
}

function Get-Session {
    $isPlaying = { param($x) "$($x.GetPlaybackInfo().PlaybackStatus)" -eq "Playing" }
    $current = $manager.GetCurrentSession()
    if (-not (Test-Session $current)) { $current = $null }
    if ($current -and (& $isPlaying $current)) { return $current }
    $sessions = @($manager.GetSessions() | Where-Object { Test-Session $_ })
    $playing = $sessions | Where-Object { & $isPlaying $_ } | Select-Object -First 1
    if ($playing) { $playing } elseif ($current) { $current } else { $sessions | Select-Object -First 1 }
}

$script:vol = -1
$script:volProc = ""
$script:volAt = [datetime]::MinValue

function Get-AppProcess($s) {
    ($s.SourceAppUserModelId -split "!")[-1] -replace "\.exe$", ""
}

function Get-Info {
    $s = Get-Session
    if (-not $s) { return @{ active = $false } }
    $p = Wait-Op ($s.TryGetMediaPropertiesAsync()) ([type]"${T}MediaProperties")
    $tl = $s.GetTimelineProperties()
    $pb = $s.GetPlaybackInfo()
    $proc = Get-AppProcess $s
    if ($proc -ne $script:volProc -or ((Get-Date) - $script:volAt).TotalSeconds -ge 2) {
        # Volume is a nice extra; a failure here must never hide the song itself.
        try { $script:vol = [MediaPanel.Audio]::Get($proc) } catch { $script:vol = -1 }
        $script:volProc = $proc
        $script:volAt = Get-Date
    }
    $vol = $script:vol
    $updated = $tl.LastUpdatedTime.ToUnixTimeMilliseconds()
    [ordered]@{
        volume   = if ($vol -ge 0) { $vol } else { $null }
        active   = $true
        app      = $s.SourceAppUserModelId
        title    = $p.Title
        artist   = $p.Artist -replace " - Topic$", ""
        album    = $p.AlbumTitle
        playing  = "$($pb.PlaybackStatus)" -eq "Playing"
        canSeek  = [bool]$pb.Controls.IsPlaybackPositionEnabled
        canNext  = [bool]$pb.Controls.IsNextEnabled
        canPrev  = [bool]$pb.Controls.IsPreviousEnabled
        shuffle  = [bool]$pb.IsShuffleActive
        canShuffle = [bool]$pb.Controls.IsShuffleEnabled
        # Keep fractions of a second: whole seconds put the lyrics up to half a second off.
        position = [Math]::Round([Math]::Max(0, $tl.Position.TotalSeconds), 2)
        duration = [Math]::Max(0, [int]$tl.EndTime.TotalSeconds)
        updated  = if ($updated -gt 0) { $updated } else { 0 }
    }
}

function Get-Thumb {
    $s = Get-Session
    if (-not $s) { return @{ thumb = $null } }
    $p = Wait-Op ($s.TryGetMediaPropertiesAsync()) ([type]"${T}MediaProperties")
    if (-not $p.Thumbnail) { return @{ thumb = $null } }
    $stream = Wait-Op ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $net = $asStream.Invoke($null, @($stream))
    $mem = New-Object IO.MemoryStream
    $net.CopyTo($mem)
    $net.Dispose()
    $bytes = $mem.ToArray()
    $type = if ($bytes.Length -gt 1 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8) { "image/jpeg" } else { "image/png" }
    @{ thumb = "data:$type;base64," + [Convert]::ToBase64String($bytes) }
}

function Send-Key([byte]$vk) {
    [MediaPanel.Keys]::keybd_event($vk, 0, 0, [UIntPtr]::Zero)
    [MediaPanel.Keys]::keybd_event($vk, 0, 2, [UIntPtr]::Zero)
}

function Invoke-Seek([int]$seconds) {
    $s = Get-Session
    if (-not $s) { return @{ ok = $false } }
    @{ ok = Wait-Op ($s.TryChangePlaybackPositionAsync([long]$seconds * 10000000)) ([bool]) }
}

function Invoke-Control($cmd) {
    $s = Get-Session
    if (-not $s) {
        if ($cmd -eq "shuffle") { return @{ ok = $false } }
        Send-Key (@{ toggle = 0xB3; next = 0xB0; prev = 0xB1 }[$cmd])
        return @{ ok = $true }
    }
    $op = switch ($cmd) { "toggle" { $s.TryTogglePlayPauseAsync() } "next" { $s.TrySkipNextAsync() } "prev" { $s.TrySkipPreviousAsync() } "shuffle" { $s.TryChangeShuffleActiveAsync(-not [bool]$s.GetPlaybackInfo().IsShuffleActive) } }
    @{ ok = Wait-Op $op ([bool]) }
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
    if (-not $line.Trim()) { continue }
    try {
        $result = switch ($line.Trim()) {
            "info" { Get-Info }
            "thumb" { Get-Thumb }
            { $_ -in "toggle", "next", "prev", "shuffle" } { Invoke-Control $_ }
            { $_ -match '^seek \d{1,6}$' } { Invoke-Seek ([int]($_ -split " ")[1]) }
            { $_ -match '^volume \d{1,3}$' } { $s = Get-Session; if ($s) { [MediaPanel.Audio]::Set((Get-AppProcess $s), [int]($_ -split " ")[1]); $script:volAt = [datetime]::MinValue }; @{ ok = $true } }
            { $_ -match '^volapp [A-Za-z0-9._-]{1,64} \d{1,3}$' } { $parts = $_ -split " "; [MediaPanel.Audio]::Set($parts[1], [int]$parts[2]); $script:volAt = [datetime]::MinValue; @{ ok = $true } }
            default { @{ error = "unknown" } }
        }
    } catch {
        $result = @{ error = $_.Exception.Message }
    }
    [Console]::Out.WriteLine(($result | ConvertTo-Json -Compress))
    [Console]::Out.Flush()
}
