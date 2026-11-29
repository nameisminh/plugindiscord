/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isSynced, LyricLine } from "./lyrics";
import { settings } from "./settings";
import { getState, Native, onPoll, subscribe } from "./store";

/* ---------- Cửa sổ karaoke ---------- */
// The karaoke window works out the current line by itself from the song's lines and a clock,
// so this side only sends something when the song, the lyrics or the play position really change.

let overlayOpen = false;
let sentLyrics: LyricLine[] | null | undefined;
let sentSong = "";
let sentClock = "";

function syncOverlay() {
    const { info, lyrics, offset } = getState();
    const want = settings.store.overlay && !!(info.active && info.title);

    if (want !== overlayOpen) {
        overlayOpen = want;
        sentLyrics = undefined;
        sentSong = "";
        sentClock = "";
        (want ? Native.overlayShow() : Native.overlayHide()).catch(() => null);
    }
    if (!want) return;

    const song = `${info.title}\u0000${info.artist ?? ""}`;
    if (lyrics !== sentLyrics || song !== sentSong) {
        sentLyrics = lyrics;
        sentSong = song;
        const lines = isSynced(lyrics) ? lyrics!.map(l => ({ time: l.time, text: l.text.split("^")[0] })) : null;
        Native.overlaySong(lines, info.title ?? "", info.artist ?? "").catch(() => null);
    }

    const position = info.position ?? 0;
    const at = info.updated && info.updated > 0 ? info.updated : 0;
    const playing = !!info.playing;
    const clock = `${position}|${at}|${playing}|${offset}`;
    if (clock !== sentClock) {
        sentClock = clock;
        Native.overlayClock(position, at, playing, offset).catch(() => null);
    }
}

/* ---------- Vòng đời ---------- */

let unsubscribe: (() => void)[] = [];

export function startFeatures() {
    // State changes cover songs, lyrics and seeks; the poll tick also catches the karaoke setting being switched.
    unsubscribe = [subscribe(syncOverlay), onPoll(syncOverlay)];
}

export function stopFeatures() {
    unsubscribe.forEach(u => u());
    unsubscribe = [];
    overlayOpen = false;
    Native.overlayHide().catch(() => null);
}
