/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { PluginNative } from "@utils/types";
import { lodash, useEffect, useState } from "@webpack/common";

import { getLyrics, LyricLine, ProviderKey, providerOrder, searchTerm } from "./lyrics";
import type { TrackLookup } from "./native";
import { settings } from "./settings";

export const Native = VencordNative.pluginHelpers.MediaPanel as PluginNative<typeof import("./native")>;

export interface MediaInfo {
    active?: boolean;
    app?: string;
    title?: string;
    artist?: string;
    album?: string;
    playing?: boolean;
    canSeek?: boolean;
    canNext?: boolean;
    canPrev?: boolean;
    shuffle?: boolean;
    canShuffle?: boolean;
    volume?: number | null;
    position?: number;
    duration?: number;
    updated?: number;
}

export interface MediaState {
    info: MediaInfo;
    thumb: string | null;
    lyrics: LyricLine[] | null;
    /** Where the lyrics came from. */
    lyricsSource: ProviderKey | null;
    lyricsLoading: boolean;
    /** Seconds the lyrics are shifted for this song; positive shows lines earlier. */
    offset: number;
}

let state: MediaState = { info: {}, thumb: null, lyrics: null, lyricsSource: null, lyricsLoading: false, offset: 0 };
const OFFSETS_KEY = "MediaPanel_lyricOffsets";
const LOOKUP_LIMIT = 200;
const songKey = (info: MediaInfo) => `${info.artist ?? ""}\u0000${info.title ?? ""}`;
const listeners = new Set<() => void>();
const pollListeners = new Set<() => void>();
const volumeApps = new Set<string>();
const lookups = new Map<string, Promise<TrackLookup>>();
let busy = false;
let refreshAgain = false;
let misses = 0;
let seekLock = 0;
let playLock = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let polling = false;
let trackKey = "";
let trackTimers: ReturnType<typeof setTimeout>[] = [];

export const getState = () => state;
export const keyOf = (info: MediaInfo) => `${info.app}\u0000${info.artist}\u0000${info.title}`;

function set(patch: Partial<MediaState>) {
    state = { ...state, ...patch };
    listeners.forEach(l => l());
}

export function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function onPoll(listener: () => void) {
    pollListeners.add(listener);
    return () => { pollListeners.delete(listener); };
}

export function useMediaState() {
    const [, force] = useState(0);
    useEffect(() => subscribe(() => force(n => n + 1)), []);
    return state;
}

export function positionOf(info: MediaInfo) {
    const duration = info.duration ?? 0;
    const elapsed = (info.position ?? 0) + (info.playing && info.updated && info.updated > 0 ? (Date.now() - info.updated) / 1000 : 0);
    return Math.min(duration || Infinity, Math.max(0, elapsed));
}

export const hasVolume = (info: MediaInfo) => info.volume != null || volumeApps.has(info.app ?? "");

export function lookup(info: MediaInfo) {
    const key = keyOf(info);
    let p = lookups.get(key);
    if (!p) {
        p = Native.lookupTrack(searchTerm(info.title ?? "", info.artist ?? "")).catch(() => ({ artwork: null, trackId: null, url: null }));
        const oldest = lookups.keys().next();
        if (lookups.size >= LOOKUP_LIMIT && !oldest.done) lookups.delete(oldest.value);
        lookups.set(key, p);
    }
    return p;
}

function onTrackChange(info: MediaInfo) {
    trackTimers.forEach(clearTimeout);
    trackTimers = [];
    const loading = !!(info.active && info.title && settings.store.showLyrics);
    set({ lyrics: null, lyricsSource: null, lyricsLoading: loading, offset: 0 });
    if (!info.active || !info.title) return;

    const key = keyOf(info);
    const song = songKey(info);
    DataStore.get<Record<string, number>>(OFFSETS_KEY).then(all => {
        if (trackKey === key && all?.[song]) set({ offset: all[song] });
    }, lodash.noop);
    const loadThumb = (last: boolean) => Native.run("thumb").then(r => {
        if (trackKey !== key) return;
        if (typeof r.thumb === "string") set({ thumb: r.thumb });
        else if (last) set({ thumb: null });
    }, lodash.noop);
    loadThumb(false);
    trackTimers.push(setTimeout(() => loadThumb(true), 2000));

    if (settings.store.showLyrics)
        getLyrics(info.title, info.artist ?? "", info.duration ?? 0, info.album ?? "", {
            lrclib: params => Native.searchLyrics(params),
            unison: params => Native.searchUnison(params),
            local: (tracks, artist) => Native.localLyrics(tracks, artist)
        }, providerOrder(settings.store.lyricsProviders))
            .then(
                found => { if (trackKey === key) set({ lyrics: found?.lines ?? null, lyricsSource: found?.source ?? null, lyricsLoading: false }); },
                () => { if (trackKey === key) set({ lyricsLoading: false }); }
            );
}

export function reloadLyrics() {
    trackKey = "";
}

export function refresh() {
    if (busy) {
        refreshAgain = true;
        return;
    }
    busy = true;
    Native.run("info")
        .then(r => {
            if ("error" in r) return;
            const next = r as MediaInfo;
            if (!next.active || !next.title) {
                if (++misses < 3) return;
            } else misses = 0;
            if (next.app && next.volume != null) volumeApps.add(next.app);

            const prev = state.info;
            let info = next;
            const sameTrack = prev.title === next.title && prev.app === next.app;
            if (Date.now() < seekLock && sameTrack)
                info = { ...info, position: prev.position, updated: prev.updated };
            if (Date.now() < playLock && sameTrack && next.playing !== prev.playing)
                info = { ...info, playing: prev.playing, position: prev.position, updated: prev.updated };
            if (next.volume == null && prev.app === next.app)
                info = { ...info, volume: prev.volume };

            const key = next.active && next.title ? keyOf(next) : "";
            const changed = key !== trackKey;
            trackKey = key;
            if (JSON.stringify(info) !== JSON.stringify(prev)) set({ info });
            if (changed) onTrackChange(info);
        }, lodash.noop)
        .finally(() => {
            busy = false;
            pollListeners.forEach(l => l());
            if (refreshAgain) {
                refreshAgain = false;
                refresh();
            }
        });
}

function loop() {
    refresh();
    // While the karaoke window is open the song is watched closely even with Discord hidden, so song changes show up quickly.
    timer = setTimeout(loop, document.hidden && !settings.store.overlay ? 3000 : 1000);
}

export function startPolling() {
    if (polling) return;
    polling = true;
    loop();
}

export function stopPolling() {
    polling = false;
    clearTimeout(timer);
    timer = undefined;
    trackTimers.forEach(clearTimeout);
    trackTimers = [];
}

export function send(cmd: "toggle" | "next" | "prev") {
    const { info } = state;
    // YouTube only exposes next/previous inside playlists, so jump to the end (autoplay takes over) or the start instead
    if (cmd === "next" && info.canNext === false && info.canSeek && info.duration) {
        seek(info.duration);
        return Promise.resolve();
    }
    if (cmd === "prev" && info.canPrev === false && info.canSeek) {
        seek(0);
        return Promise.resolve();
    }
    if (cmd === "toggle") {
        // Flip the button right away, the real state from Windows catches up a moment later
        playLock = Date.now() + 1500;
        set({ info: { ...info, playing: !info.playing, position: positionOf(info), updated: Date.now() } });
    } else {
        playLock = 0;
        seekLock = 0;
        set({ info: { ...info, position: 0, updated: Date.now() } });
    }
    return Native.run(cmd).then(() => {
        refresh();
        if (cmd !== "toggle") [300, 800, 1500].forEach(ms => trackTimers.push(setTimeout(refresh, ms)));
    }, lodash.noop);
}

export function toggleShuffle() {
    set({ info: { ...state.info, shuffle: !state.info.shuffle } });
    Native.run("shuffle").then(() => [300, 1000].forEach(ms => trackTimers.push(setTimeout(refresh, ms))), lodash.noop);
}

export function seek(seconds: number) {
    const duration = state.info.duration ?? 0;
    const target = Math.round(Math.max(0, duration ? Math.min(duration - 1, seconds) : seconds));
    seekLock = Date.now() + 1500;
    set({ info: { ...state.info, position: target, updated: Date.now() } });
    Native.run(`seek ${target}`).then(r => {
        if (r.ok === false) seekLock = 0;
        refresh();
    }, lodash.noop);
}

export function setVolume(volume: number) {
    return Native.run(`volume ${Math.round(Math.min(100, Math.max(0, volume)))}`).catch(lodash.noop);
}

export function setAppVolume(app: string, volume: number) {
    const name = (app.split("!").pop() ?? "").replace(/\.exe$/i, "");
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(name)) return Promise.resolve();
    return Native.run(`volapp ${name} ${Math.round(Math.min(100, Math.max(0, volume)))}`).catch(lodash.noop);
}

/** Shift the lyrics of the current song and remember it for next time. Pass 0 to reset. */
export function setOffset(seconds: number) {
    const offset = Math.round(Math.max(-30, Math.min(30, seconds)) * 10) / 10;
    const song = songKey(state.info);
    set({ offset });
    DataStore.update<Record<string, number>>(OFFSETS_KEY, all => {
        const next = { ...all };
        if (offset) next[song] = offset;
        else delete next[song];
        return next;
    }).catch(lodash.noop);
}
