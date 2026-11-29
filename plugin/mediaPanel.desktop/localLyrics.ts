/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { existsSync, readdirSync, readFileSync } from "fs";
import { basename, join, resolve } from "path";

interface LocalEntry {
    title: string;
    artist: string;
    file: string;
}

let cached: { dir: string; at: number; entries: LocalEntry[]; } | null = null;

export const norm = (s: string) => s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function buildIndex(dir: string): LocalEntry[] {
    if (!existsSync(dir)) return [];
    const files = new Set(readdirSync(dir).filter(f => f.toLowerCase().endsWith(".lrc")));
    const entries: LocalEntry[] = [];

    const tracksFile = join(dir, "tracks.js");
    if (existsSync(tracksFile)) {
        for (const [obj] of readFileSync(tracksFile, "utf8").matchAll(/\{[^{}]*\}/g)) {
            const field = (name: string) => obj.match(new RegExp(`\\b${name}:'((?:[^'\\\\]|\\\\.)*)'`))?.[1].replace(/\\'/g, "'");
            const title = field("t");
            const audio = field("src");
            const lrc = basename(field("lrc") ?? audio?.replace(/\.[^.]+$/, ".lrc") ?? "");
            if (title && files.has(lrc)) entries.push({ title: norm(title), artist: norm(field("a") ?? ""), file: lrc });
        }
    }

    for (const file of files)
        if (!entries.some(e => e.file === file)) entries.push({ title: norm(file.replace(/\.lrc$/i, "")), artist: "", file });

    return entries;
}

export function findLocalLyrics(dir: string, tracks: string[], artist: string): string | null {
    if (!cached || cached.dir !== dir || Date.now() - cached.at > 60_000) cached = { dir, at: Date.now(), entries: buildIndex(dir) };

    const wanted = tracks.map(norm).filter(t => t.length >= 2);
    const by = norm(artist).split(" ").filter(w => w.length >= 2);
    let best: LocalEntry | null = null;
    let bestScore = 0;

    for (const entry of cached.entries) {
        let score = 0;
        for (const t of wanted) {
            if (entry.title === t) score = Math.max(score, 3);
            else if (t.length >= 4 && ` ${entry.title} `.includes(` ${t} `)) score = Math.max(score, 1);
        }
        if (score && by.some(w => ` ${entry.artist || entry.title} `.includes(` ${w} `))) score++;
        if (score > bestScore) {
            best = entry;
            bestScore = score;
        }
    }

    if (!best || bestScore < 2) return null;
    const path = resolve(dir, best.file);
    if (!path.startsWith(resolve(dir))) return null;
    try {
        return readFileSync(path, "utf8");
    } catch {
        return null;
    }
}
