/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChildProcessWithoutNullStreams, spawn } from "child_process";
import { app, BrowserWindow, IpcMainInvokeEvent, screen, WebContents } from "electron";
import script from "file://media.ps1";
import { writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import "./windowBounds";

import { findLocalLyrics } from "./localLyrics";

const COMMANDS = ["info", "thumb", "toggle", "next", "prev", "shuffle"];
const ARG_COMMAND = /^(seek \d{1,6}|volume \d{1,3}|volapp [A-Za-z0-9._-]{1,64} \d{1,3})$/;
type Command = "info" | "thumb" | "toggle" | "next" | "prev" | "shuffle" | `seek ${number}` | `volume ${number}` | `volapp ${string} ${number}`;

/* ---------- PowerShell helper ---------- */

let proc: ChildProcessWithoutNullStreams | null = null;
let buffer = "";
let pending: ((line: string) => void)[] = [];
let startedAt = 0;
let failures = 0;
/** After PowerShell keeps dying right after start, wait this long before trying again instead of respawning every second. */
let retryAt = 0;

function failAll(reason: string) {
    const waiting = pending;
    pending = [];
    waiting.forEach(resolve => resolve(JSON.stringify({ error: reason })));
}

function onDead(child: ChildProcessWithoutNullStreams, reason: string) {
    if (proc !== child) return;
    proc = null;
    // A helper that lived a while is fine; one that dies within seconds is broken, so back off (2s, 4s … up to 60s).
    if (Date.now() - startedAt < 15_000) {
        failures++;
        retryAt = Date.now() + Math.min(60_000, 1000 * 2 ** failures);
    } else {
        failures = 0;
        retryAt = 0;
    }
    failAll(reason);
}

function getProc() {
    if (proc) return proc;
    if (Date.now() < retryAt) return null;

    const file = join(tmpdir(), "equicord-mediapanel.ps1");
    writeFileSync(file, "﻿" + script, "utf8");

    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file], { windowsHide: true });
    proc = child;
    buffer = "";
    startedAt = Date.now();

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
        buffer += chunk;
        let i: number;
        while ((i = buffer.indexOf("\n")) !== -1) {
            const line = buffer.slice(0, i).trim();
            buffer = buffer.slice(i + 1);
            if (line.startsWith("{")) {
                if (startedAt) failures = 0;
                pending.shift()?.(line);
            }
        }
    });
    child.stderr.resume();
    child.stdin.on("error", () => child.kill());
    child.on("error", () => onDead(child, "PowerShell could not start."));
    child.on("exit", () => onDead(child, "PowerShell exited."));
    return child;
}

export function run(_: IpcMainInvokeEvent, cmd: Command): Promise<Record<string, unknown>> {
    if (typeof cmd !== "string" || !(COMMANDS.includes(cmd) || ARG_COMMAND.test(cmd)))
        return Promise.resolve({ error: "Invalid command." });

    const child = getProc();
    if (!child) return Promise.resolve({ error: "PowerShell is not available right now." });

    return new Promise(resolve => {
        const timeout = setTimeout(() => child.kill(), 10_000);
        pending.push(line => {
            clearTimeout(timeout);
            try {
                resolve(JSON.parse(line));
            } catch {
                resolve({ error: "Bad response." });
            }
        });
        child.stdin.write(cmd + "\n");
    });
}

export function dispose() {
    proc?.kill();
    closeOverlay();
}

/* ---------- Lyrics and song lookups (run here, outside Discord's content security policy) ---------- */

export function localLyrics(_: IpcMainInvokeEvent, tracks: string[], artist: string): string | null {
    if (!Array.isArray(tracks) || tracks.length > 20 || typeof artist !== "string" || artist.length > 300) return null;
    const safe = tracks.filter(t => typeof t === "string" && t.length < 300);
    return findLocalLyrics(join(app.getPath("appData"), "Equicord", "lyrics"), safe, artist);
}

export interface LrcLibResult {
    duration: number;
    syncedLyrics: string | null;
    plainLyrics: string | null;
}

const LRCLIB_PARAMS = ["track_name", "artist_name", "q"];

/** Searches LRCLIB. Throws when LRCLIB can't be reached, so a network hiccup is not remembered as "no lyrics". */
export async function searchLyrics(_: IpcMainInvokeEvent, params: Record<string, string>): Promise<LrcLibResult[]> {
    if (!params || typeof params !== "object") return [];
    const query: Record<string, string> = {};
    for (const key of LRCLIB_PARAMS) {
        const value = params[key];
        if (typeof value === "string" && value.length <= 300) query[key] = value;
    }
    if (!Object.keys(query).length) return [];

    const res = await fetch("https://lrclib.net/api/search?" + new URLSearchParams(query), {
        signal: AbortSignal.timeout(10_000),
        headers: { "User-Agent": "MediaPanel (Equicord plugin)" }
    });
    if (res.status >= 500 || res.status === 429) throw new Error(`LRCLIB ${res.status}`);
    if (!res.ok) return [];
    const data = await res.json() as unknown;
    if (!Array.isArray(data)) return [];
    return data.slice(0, 20).map((r: Partial<LrcLibResult>) => ({
        duration: Number(r?.duration) || 0,
        syncedLyrics: typeof r?.syncedLyrics === "string" ? r.syncedLyrics : null,
        plainLyrics: typeof r?.plainLyrics === "string" ? r.plainLyrics : null
    }));
}

export interface UnisonResult {
    /** "ttml", "lrc" or "plain". */
    format: string;
    lyrics: string;
    /** "richsync" when an LRC has each word timed. */
    syncType: string | null;
}

const UNISON_PARAMS = ["song", "artist", "duration", "album"];

/**
 * Asks Unison, the community lyrics service Better Lyrics uses, by song and artist (it matches both exactly).
 * Null when it has nothing; throws when it can't be reached, so a hiccup is not remembered as "no lyrics".
 */
export async function searchUnison(_: IpcMainInvokeEvent, params: Record<string, string>): Promise<UnisonResult | null> {
    if (!params || typeof params !== "object") return null;
    const query: Record<string, string> = { v: "" };
    for (const key of UNISON_PARAMS) {
        const value = params[key];
        if (typeof value === "string" && value.length <= 300) query[key] = value;
    }
    if (!query.song || !query.artist) return null;

    const res = await fetch("https://unison.betterlyrics.org/lyrics?" + new URLSearchParams(query), {
        signal: AbortSignal.timeout(10_000),
        headers: { "User-Agent": "MediaPanel (Equicord plugin)" }
    });
    if (res.status >= 500 || res.status === 429) throw new Error(`Unison ${res.status}`);
    if (!res.ok) return null;
    const body = await res.json() as { data?: { format?: unknown; lyrics?: unknown; syncType?: unknown; }; };
    const data = body?.data;
    if (typeof data?.lyrics !== "string" || !data.lyrics.trim()) return null;
    return {
        format: typeof data.format === "string" ? data.format : "",
        lyrics: data.lyrics,
        syncType: typeof data.syncType === "string" ? data.syncType : null
    };
}

export interface TrackLookup {
    artwork: string | null;
    trackId: number | null;
    url: string | null;
}

export async function lookupTrack(_: IpcMainInvokeEvent, term: string): Promise<TrackLookup> {
    const empty = { artwork: null, trackId: null, url: null };
    if (typeof term !== "string" || !term.trim() || term.length > 300) return empty;

    try {
        const url = "https://itunes.apple.com/search?" + new URLSearchParams({ term, entity: "song", limit: "1" });
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return empty;
        const data = await res.json() as { results?: { trackId?: number; artworkUrl100?: string; trackViewUrl?: string; }[]; };
        const hit = data.results?.[0];
        if (!hit) return empty;
        return {
            artwork: hit.artworkUrl100?.replace(/100x100bb/, "600x600bb") ?? null,
            trackId: hit.trackId ?? null,
            url: hit.trackViewUrl ?? null
        };
    } catch {
        return empty;
    }
}

/* ---------- Karaoke window ---------- */

// The window keeps its own clock: it gets the whole song once and works out the current line itself,
// so it stays in time even while Discord is minimized and its own timers are slowed down.
const OVERLAY_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:transparent;overflow:hidden;font-family:"Be Vietnam Pro","Segoe UI",sans-serif;user-select:none}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;-webkit-app-region:drag;cursor:move}
#a,#b{max-width:96%;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 2px 6px #000,0 0 2px #000}
#a{font-size:30px;font-weight:700;color:#fff}
#b{font-size:18px;font-weight:500;color:rgba(255,255,255,.6);margin-top:6px}
</style></head><body><div id="a"></div><div id="b"></div><script>
var A=document.getElementById("a"),B=document.getElementById("b");
var lines=null,title="",artist="",clock={p:0,at:0,playing:false,offset:0},last="";
function now(){return clock.p+(clock.playing&&clock.at>0?(Date.now()-clock.at)/1000:0)+0.3+clock.offset;}
function draw(){
  var a,b;
  if(!lines){a=title;b=artist;}
  else{
    var p=now(),i=-1;
    while(i+1<lines.length&&lines[i+1].time<=p)i++;
    var at=function(n){return n<lines.length?(lines[n].text||"\\u266A"):"";};
    a=i<0?"\\u266A":at(i);b=at(i+1);
  }
  var sig=a+"\\u0000"+b;
  if(sig===last)return;
  last=sig;A.textContent=a;B.textContent=b;
}
window.setSong=function(l,t,r){lines=l&&l.length?l:null;title=t;artist=r;last="";draw();};
window.setClock=function(p,at,playing,offset){clock={p:p,at:at,playing:playing,offset:offset};draw();};
setInterval(draw,100);
</script></body></html>`;

interface OverlayLine {
    time: number;
    text: string;
}

let overlay: BrowserWindow | null = null;
/** True once the overlay page has run its script; isLoading() is still true inside did-finish-load, so it can't be used. */
let overlayReady = false;
let song: [OverlayLine[] | null, string, string] = [null, "", ""];
let clock: [number, number, boolean, number] = [0, 0, false, 0];
/** Discord's window, kept running at full speed while the karaoke window is open. */
let owner: { contents: WebContents; throttled: boolean; } | null = null;

function push(code: string) {
    if (!overlay || overlay.isDestroyed() || !overlayReady) return;
    overlay.webContents.executeJavaScript(code).catch(() => null);
}

const pushSong = () => push(`window.setSong(${JSON.stringify(song[0])}, ${JSON.stringify(song[1])}, ${JSON.stringify(song[2])})`);
const pushClock = () => push(`window.setClock(${clock.map(v => JSON.stringify(v)).join(",")})`);

function closeOverlay() {
    overlay?.destroy();
    overlay = null;
    overlayReady = false;
    if (owner && !owner.contents.isDestroyed()) owner.contents.setBackgroundThrottling(owner.throttled);
    owner = null;
}

export function overlayShow(e: IpcMainInvokeEvent) {
    if (overlay && !overlay.isDestroyed()) return;

    // Chromium slows timers in hidden windows; keep Discord awake so song changes and seeks reach the overlay quickly.
    if (!owner) {
        owner = { contents: e.sender, throttled: e.sender.getBackgroundThrottling?.() ?? true };
        e.sender.setBackgroundThrottling(false);
    }

    const { workArea } = screen.getPrimaryDisplay();
    const width = Math.min(900, workArea.width - 40);
    overlay = new BrowserWindow({
        width,
        height: 110,
        x: Math.round(workArea.x + (workArea.width - width) / 2),
        y: workArea.y + workArea.height - 150,
        frame: false,
        transparent: true,
        resizable: false,
        skipTaskbar: true,
        hasShadow: false,
        focusable: false,
        show: false,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
    });
    overlay.setAlwaysOnTop(true, "screen-saver");
    overlayReady = false;
    const win = overlay;
    win.webContents.on("did-finish-load", () => {
        if (overlay !== win) return;
        overlayReady = true;
        pushSong();
        pushClock();
    });
    win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(OVERLAY_HTML));
    win.once("ready-to-show", () => { if (!win.isDestroyed()) win.showInactive(); });
    win.on("closed", () => {
        if (overlay !== win) return;
        overlay = null;
        overlayReady = false;
    });
}

export function overlayHide() {
    closeOverlay();
}

/** The song shown in the karaoke window: synced lines, or null to show the title and artist. */
export function overlaySong(_: IpcMainInvokeEvent, lines: OverlayLine[] | null, title: string, artist: string) {
    if (typeof title !== "string" || typeof artist !== "string") return;
    const safe = Array.isArray(lines)
        ? lines.slice(0, 1000)
            .filter(l => l && typeof l.time === "number" && Number.isFinite(l.time) && typeof l.text === "string")
            .map(l => ({ time: l.time, text: l.text.slice(0, 300) }))
        : null;
    song = [safe?.length ? safe : null, title.slice(0, 300), artist.slice(0, 300)];
    pushSong();
}

/** Where the song is: `position` seconds at time `at` (ms since epoch), plus the user's lyric offset. */
export function overlayClock(_: IpcMainInvokeEvent, position: number, at: number, playing: boolean, offset: number) {
    if (![position, at, offset].every(v => typeof v === "number" && Number.isFinite(v)) || typeof playing !== "boolean") return;
    clock = [position, at, playing, offset];
    pushClock();
}
