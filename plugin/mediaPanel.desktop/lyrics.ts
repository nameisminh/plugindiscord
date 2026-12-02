/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** One timed word (or syllable) of a line; its text keeps the space after it. */
export interface LyricWord {
    time: number;
    text: string;
}

export interface LyricLine {
    time: number;
    /** The line, with "^" before a smaller second line (background vocals). */
    text: string;
    /** Set when the source times each word, for the karaoke highlight. */
    words?: LyricWord[];
}

export type ProviderKey = "unison-syllable" | "unison-word" | "unison-line" | "lrclib-line" | "local-line" | "unison-plain" | "lrclib-plain";
export type SyncKind = "syllable" | "word" | "line" | "plain";

/** Every lyrics source, in the default order: finest timing first, as Better Lyrics orders them. */
export const PROVIDERS: { key: ProviderKey; name: string; kind: SyncKind; }[] = [
    { key: "unison-syllable", name: "Unison", kind: "syllable" },
    { key: "unison-word", name: "Unison", kind: "word" },
    { key: "unison-line", name: "Unison", kind: "line" },
    { key: "lrclib-line", name: "LRCLib", kind: "line" },
    { key: "local-line", name: ".lrc", kind: "line" },
    { key: "unison-plain", name: "Unison", kind: "plain" },
    { key: "lrclib-plain", name: "LRCLib", kind: "plain" },
];

export interface ProviderSetting {
    key: ProviderKey;
    on: boolean;
}

export const DEFAULT_PROVIDERS: ProviderSetting[] = PROVIDERS.map(p => ({ key: p.key, on: true }));

/** The saved order, with sources added in a later version put in at their default place and unknown ones dropped. */
export function providerOrder(saved: unknown): ProviderSetting[] {
    const list = Array.isArray(saved)
        ? saved.filter((p): p is ProviderSetting => PROVIDERS.some(d => d.key === p?.key) && typeof p.on === "boolean")
        : [];
    const out = list.filter((p, i) => list.findIndex(o => o.key === p.key) === i);
    DEFAULT_PROVIDERS.forEach((p, i) => { if (!out.some(o => o.key === p.key)) out.splice(Math.min(i, out.length), 0, { ...p }); });
    return out;
}

export interface FoundLyrics {
    lines: LyricLine[];
    source: ProviderKey;
}

export interface UnisonResult {
    format: string;
    lyrics: string;
    syncType: string | null;
}

export interface LrcLibResult {
    duration: number;
    syncedLyrics: string | null;
    plainLyrics: string | null;
}

/** Searches LRCLIB; runs in Discord's main process because the page itself may not call lrclib.net. */
export type RemoteSearch = (params: Record<string, string>) => Promise<LrcLibResult[]>;

/** Asks Unison; runs in Discord's main process for the same reason as LRCLIB. */
export type UnisonSearch = (params: Record<string, string>) => Promise<UnisonResult | null>;

export const isSynced = (lyrics: LyricLine[] | null) => !!lyrics?.length && lyrics[0].time >= 0;

const cache = new Map<string, FoundLyrics | null>();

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

const WORD_STAMP = /<(\d+):(\d+(?:\.\d+)?)>/;

/** LRC, including the word-timed kind ("[00:12.30]<00:12.30>Hello <00:12.90>world"). */
export function parseLrc(lrc: string): LyricLine[] {
    const lines: LyricLine[] = [];
    for (const raw of lrc.split("\n")) {
        const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
        const body = raw.replace(/\[[^\]]*\]/g, "");
        let words: LyricWord[] | undefined;
        if (WORD_STAMP.test(body)) {
            // split() with groups gives [before, min, sec, text, min, sec, text, …]
            const parts = body.split(new RegExp(WORD_STAMP.source, "g"));
            words = [];
            for (let i = 1; i + 2 < parts.length; i += 3) {
                if (parts[i + 2]) words.push({ time: Number(parts[i]) * 60 + Number(parts[i + 1]), text: parts[i + 2] });
            }
            if (!words.length) words = undefined;
        }
        const text = (words ? words.map(w => w.text).join("") : body).trim();
        for (const [, m, s] of stamps) lines.push({ time: Number(m) * 60 + Number(s), text: text === "♪" ? "" : text, ...(words && { words }) });
    }
    return lines.sort((a, b) => a.time - b.time);
}

/** A TTML clock value: "1:02.5", "00:01:02.500", "62.5s" or "62500ms". */
function ttmlTime(value: string | null) {
    if (!value) return NaN;
    const v = value.trim();
    if (v.endsWith("ms")) return parseFloat(v) / 1000;
    if (v.endsWith("s")) return parseFloat(v);
    return v.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

/** Apple-style TTML (what Unison and Better Lyrics serve). Word-timed when the file says so or its lines have timed spans. */
export function parseTtml(xml: string): { lines: LyricLine[]; wordSynced: boolean; } | null {
    const doc = new DOMParser().parseFromString(xml, "text/xml");
    if (doc.getElementsByTagName("parsererror").length) return null;
    const lines: LyricLine[] = [];
    for (const p of Array.from(doc.getElementsByTagName("p"))) {
        const time = ttmlTime(p.getAttribute("begin"));
        if (!Number.isFinite(time)) continue;
        const words: LyricWord[] = [];
        let plain = "";
        let background = "";
        for (const node of Array.from(p.childNodes)) {
            if (node.nodeType === Node.TEXT_NODE) {
                // Spaces between spans split words; spans with nothing between them are syllables of one word.
                if (/\s/.test(node.textContent ?? "") && words.length && !words[words.length - 1].text.endsWith(" ")) words[words.length - 1].text += " ";
                plain += node.textContent ?? "";
                continue;
            }
            if (!(node instanceof Element)) continue;
            const role = node.getAttribute("ttm:role");
            if (role === "x-bg") { background += " " + (node.textContent ?? ""); continue; }
            if (role) continue; // translations and romanizations
            const begin = ttmlTime(node.getAttribute("begin"));
            if (Number.isFinite(begin) && node.textContent) words.push({ time: begin, text: node.textContent });
            plain += node.textContent ?? "";
        }
        const main = (words.length ? words.map(w => w.text).join("") : plain).replace(/\s+/g, " ").trim();
        const bg = background.replace(/\s+/g, " ").trim().replace(/^\((.*)\)$/, "$1");
        if (!main && !bg) continue;
        lines.push({ time, text: bg ? `${main}^(${bg})` : main, ...(words.length > 1 && { words }) });
    }
    const timing = doc.documentElement.getAttribute("itunes:timing");
    const wordSynced = timing ? timing.toLowerCase() === "word" : lines.some(l => l.words);
    if (!wordSynced) lines.forEach(l => delete l.words);
    return lines.length ? { lines: lines.sort((a, b) => a.time - b.time), wordSynced } : null;
}

const plainLines = (text: string): LyricLine[] => text.split("\n").map(line => ({ time: -1, text: line.trim() }));

/** Which of the Unison sources an answer is, and its lines. */
function fromUnison(r: UnisonResult): [ProviderKey, LyricLine[]] | null {
    const format = r.format || (r.lyrics.trimStart().startsWith("<") ? "ttml" : /\[\d+:\d+/.test(r.lyrics) ? "lrc" : "plain");
    if (format === "ttml") {
        const t = parseTtml(r.lyrics);
        return t && [t.wordSynced ? "unison-syllable" : "unison-line", t.lines];
    }
    if (format === "lrc") {
        const lines = parseLrc(r.lyrics);
        if (!lines.length) return null;
        const timed = lines.some(l => l.words);
        if (!timed) lines.forEach(l => delete l.words);
        return [timed || r.syncType === "richsync" ? "unison-word" : "unison-line", lines];
    }
    const lines = plainLines(r.lyrics);
    return lines.some(l => l.text) ? ["unison-plain", lines] : null;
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

export interface LyricsSources {
    lrclib: RemoteSearch;
    unison: UnisonSearch;
    local: LocalLyrics;
}

/** How many title/artist guesses Unison is asked: it matches exactly, so only the likeliest few are worth a request. */
const UNISON_TRIES = 3;

/** The song's lyrics from the first source in `order` that has them. */
export async function getLyrics(title: string, artist: string, duration: number, album: string, sources: LyricsSources, order: ProviderSetting[]): Promise<FoundLyrics | null> {
    const enabled = order.filter(p => p.on).map(p => p.key);
    const key = `${artist}\u0000${title}\u0000${enabled.join(",")}`;
    if (cache.has(key)) return cache.get(key) ?? null;

    const queries = buildQueries(title, artist);
    const tracks = [...new Set(queries.map(q => q.track_name).filter(Boolean))];
    const wants = (name: string) => enabled.some(k => k.startsWith(name));
    const found: Partial<Record<ProviderKey, LyricLine[]>> = {};
    let failed = false;
    const fail = () => { failed = true; return null; };

    const lrclib = async () => {
        const seen: LrcLibResult[] = [];
        const near = (r: LrcLibResult) => duration <= 0 || Math.abs(r.duration - duration) <= 30;
        for (const query of queries) {
            const results = await sources.lrclib(query).catch(() => fail() ?? []);
            seen.push(...results);
            const synced = results.filter(r => r.syncedLyrics && near(r));
            if (!synced.length) continue;
            const lines = parseLrc(closest(synced, duration).syncedLyrics ?? "");
            if (lines.length) found["lrclib-line"] = lines;
            break;
        }
        const plain = seen.filter(r => r.plainLyrics && near(r));
        if (plain.length) found["lrclib-plain"] = plainLines(closest(plain, duration).plainLyrics ?? "");
    };

    const unison = async () => {
        const pairs = queries.filter(q => q.track_name).slice(0, UNISON_TRIES);
        for (const q of pairs) {
            const params: Record<string, string> = { song: q.track_name, artist: q.artist_name, duration: String(Math.round(duration || 0)) };
            if (album) params.album = album;
            const r = await sources.unison(params).catch(fail);
            const hit = r && fromUnison(r);
            if (hit) { found[hit[0]] = hit[1]; return; }
        }
    };

    const local = async () => {
        const lrc = await sources.local(tracks, artist).catch(() => null);
        const lines = lrc ? parseLrc(lrc) : [];
        if (lines.length) found["local-line"] = lines;
    };

    await Promise.all([
        wants("lrclib") && lrclib(),
        wants("unison") && unison(),
        wants("local") && local()
    ]);

    const source = enabled.find(k => found[k]?.length);
    const result = source ? { lines: found[source]!, source } : null;
    // After a network error the next play asks again, unless the top source answered anyway.
    if (!failed || source === enabled[0]) {
        const oldest = cache.keys().next();
        if (cache.size >= CACHE_LIMIT && !oldest.done) cache.delete(oldest.value);
        cache.set(key, result);
    }
    return result;
}
