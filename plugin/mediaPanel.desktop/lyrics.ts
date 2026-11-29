/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export interface LyricLine {
    time: number;
    text: string;
}

export interface LrcLibResult {
    duration: number;
    syncedLyrics: string | null;
    plainLyrics: string | null;
}

/** Searches LRCLIB; runs in Discord's main process because the page itself may not call lrclib.net. */
export type RemoteSearch = (params: Record<string, string>) => Promise<LrcLibResult[]>;

export const isSynced = (lyrics: LyricLine[] | null) => !!lyrics?.length && lyrics[0].time >= 0;

const cache = new Map<string, LyricLine[] | null>();

const clean = (s: string) => s
    .replace(/\(.*?\)|\[.*?\]|【.*?】/g, "")
    .replace(/\b(official|music video|mv|lyrics?|lyric video|visualizer|audio|video|full experience)\b/gi, "")
    .replace(/["'“”‘’]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s:|–—-]+|[\s:|–—-]+$/g, "")
    .trim();

export function searchTerm(title: string, artist: string) {
    const main = title.split(/\s[|｜]\s/)[0];
    const term = clean(main).replace(/\s[-–—]\s/g, " ");
    return term.toLowerCase().includes(artist.toLowerCase()) ? term : `${term} ${artist}`.trim();
}

export function parseLrc(lrc: string): LyricLine[] {
    const lines: LyricLine[] = [];
    for (const raw of lrc.split("\n")) {
        const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
        const text = raw.replace(/\[[^\]]*\]/g, "").trim();
        for (const [, m, s] of stamps) lines.push({ time: Number(m) * 60 + Number(s), text: text === "♪" ? "" : text });
    }
    return lines.sort((a, b) => a.time - b.time);
}

const CACHE_LIMIT = 200;

const NOISE = /\b(official|music\s*video|m\/?v|lyrics?|lyric\s*video|visuali[sz]er|audio|video|full\s*experience|live\s*session|teaser|4k|hd)\b/i;
/** "Official Music Video" and friends written at the end of a title without brackets. */
const TRAILING_NOISE = /(?:\s*[-–—|]?\s*\b(?:official|music\s*video|m\/v|mv|lyrics?\s*video|lyrics?|visuali[sz]er|audio)\b)+\s*$/i;
/** A title wrapped in quotes from start to end, like 'để dành cho em'. */
const QUOTES = /^["'“”‘’「『](.+)["'“”‘’」』]$/;
/** Lowercase words without accents ("Đen Vâu" → "den vau"). "đ" has no accent mark to strip, so it is mapped by hand. */
const words = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const loose = (s: string) => words(s).replace(/ /g, "");

/** A short title for display: drops "| channel", "(Official MV)" style tags and a leading "Artist - ". */
export function displayTitle(title: string, artist = "") {
    const by = words(artist);
    // True when a piece of the title is just the artist's name (e.g. "SƠN TÙNG M-TP" for "Sơn Tùng M-TP Official").
    // Whole words are compared, so a short name like "Đen" never matches inside "Đi Về Nhà".
    const isArtist = (s: string) => {
        const x = words(s);
        if (!by || x.replace(/ /g, "").length < 2) return false;
        return loose(s) === loose(artist) || ` ${by} `.includes(` ${x} `) || ` ${x} `.includes(` ${by} `);
    };
    const isNoise = (s: string) => !loose(s.replace(new RegExp(NOISE.source, "gi"), ""));

    const segments = title.split(/\s[|｜]\s/).filter(s => !isNoise(s));
    let t = segments.length > 1 && isArtist(segments[0]) ? segments[1] : segments[0] ?? title;
    t = t.replace(/\s*[([【][^)\]】]*[)\]】]/g, m => NOISE.test(m) ? "" : m);
    t = t.replace(TRAILING_NOISE, "") || t;
    // Pieces like "Official Lyrics Video" between dashes are dropped wherever they sit, not only at the end.
    const parts = t.split(/\s[-–—]\s/).filter(p => !isNoise(p));
    if (parts.length === 1) t = parts[0];
    else if (parts.length === 2) {
        if (isArtist(parts[0])) t = parts[1];
        else if (isArtist(parts[1])) t = parts[0];
        else t = parts.join(" - ");
    } else if (parts.length >= 3) {
        // "Song - Artist - Extra": the song name comes first unless that piece is the artist.
        t = isArtist(parts[0]) ? parts[1] : parts[0];
    }
    t = t.replace(/\s+/g, " ").trim().replace(QUOTES, "$1").trim();
    return t || title;
}

function buildQueries(title: string, artist: string) {
    const queries: Record<string, string>[] = [];
    const add = (track: string, by: string) => {
        track = clean(track);
        by = clean(by);
        if (track && by && !queries.some(q => q.track_name === track && q.artist_name === by)) queries.push({ track_name: track, artist_name: by });
    };

    const pipe = title.split(/\s[|｜]\s/);
    // "Song - Artist - Official Lyrics Video - Themesong": tags between dashes are dropped, then the first two pieces
    // are tried both ways round, since channels write either "Song - Artist" or "Artist - Song".
    const parts = pipe[0].split(/\s[-–—]\s/).map(clean).filter(Boolean);
    if (parts.length >= 2) {
        add(parts[0], parts[1]);
        add(parts[1], parts[0]);
        if (parts.length >= 3) {
            add(parts.slice(1).join(" "), parts[0]);
            add(parts[0], parts.slice(1).join(" "));
        }
    }
    add(pipe[0], artist);
    if (pipe.length >= 2) add(pipe[0], pipe[1]);
    add(title, artist);
    if (parts.length >= 2) queries.push({ q: `${parts[0]} ${parts[1]}` });
    queries.push({ q: clean(`${parts[0] ?? pipe[0]} ${artist}`) });
    return queries;
}

const closest = (results: LrcLibResult[], duration: number) =>
    results.reduce((a, b) => Math.abs(a.duration - duration) <= Math.abs(b.duration - duration) ? a : b);

export type LocalLyrics = (tracks: string[], artist: string) => Promise<string | null>;

export async function getLyrics(title: string, artist: string, duration: number, search: RemoteSearch, local: LocalLyrics): Promise<LyricLine[] | null> {
    const key = `${artist}\u0000${title}`;
    if (cache.has(key)) return cache.get(key) ?? null;

    const queries = buildQueries(title, artist);
    const seen: LrcLibResult[] = [];
    let lyrics: LyricLine[] | null = null;
    let failed = false;

    for (const query of queries) {
        const results = await search(query).catch(() => {
            failed = true;
            return [] as LrcLibResult[];
        });
        seen.push(...results);
        const synced = results.filter(r => r.syncedLyrics && (duration <= 0 || Math.abs(r.duration - duration) <= 30));
        if (!synced.length) continue;
        lyrics = parseLrc(closest(synced, duration).syncedLyrics ?? "");
        break;
    }

    if (!lyrics?.length) {
        const tracks = [...new Set(queries.map(q => q.track_name).filter(Boolean))];
        const lrc = await local(tracks, artist).catch(() => null);
        if (lrc) lyrics = parseLrc(lrc);
    }

    if (!lyrics?.length) {
        const plain = seen.filter(r => r.plainLyrics && (duration <= 0 || Math.abs(r.duration - duration) <= 30));
        const text = plain.length ? closest(plain, duration).plainLyrics : null;
        lyrics = text ? text.split("\n").map(line => ({ time: -1, text: line.trim() })) : null;
    }

    const result = lyrics?.length ? lyrics : null;
    // Only remember a miss when LRCLIB really answered; after a network error the next play tries again.
    if (result || !failed) {
        const oldest = cache.keys().next();
        if (cache.size >= CACHE_LIMIT && !oldest.done) cache.delete(oldest.value);
        cache.set(key, result);
    }
    return result;
}
