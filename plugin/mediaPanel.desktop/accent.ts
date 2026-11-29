/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const SIZE = 24;
const HUE_BUCKETS = 12;
const CACHE_LIMIT = 50;
const cache = new Map<string, string | null>();

function toHsl(r: number, g: number, b: number): [number, number, number] {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h: number;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h * 60, s, l];
}

/**
 * The most eye-catching color of an image, tuned to stay readable on Discord's dark background.
 * Black bars, white and grey are ignored; artwork with no real color gives null.
 */
function pickAccent(pixels: Uint8ClampedArray): string | null {
    const weight = new Array<number>(HUE_BUCKETS).fill(0);
    const sums = Array.from({ length: HUE_BUCKETS }, () => [0, 0, 0]);
    let total = 0;

    for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 128) continue;
        const [h, s, l] = toHsl(pixels[i], pixels[i + 1], pixels[i + 2]);
        if (s < 0.22 || l < 0.12 || l > 0.9) continue;
        // Favour saturated, mid-bright pixels over washed out or very dark ones.
        const w = s * (1 - Math.abs(l - 0.5) * 1.3);
        if (w <= 0) continue;
        const bucket = Math.floor(h / (360 / HUE_BUCKETS)) % HUE_BUCKETS;
        weight[bucket] += w;
        sums[bucket][0] += pixels[i] * w;
        sums[bucket][1] += pixels[i + 1] * w;
        sums[bucket][2] += pixels[i + 2] * w;
        total += w;
    }

    if (total < 3) return null;
    const best = weight.indexOf(Math.max(...weight));
    const [r, g, b] = sums[best].map(v => v / weight[best]);
    const [h, s, l] = toHsl(r, g, b);
    const sat = Math.max(0.5, Math.min(0.9, s));
    const light = Math.max(0.56, Math.min(0.7, l));
    return `hsl(${Math.round(h)} ${Math.round(sat * 100)}% ${Math.round(light * 100)}%)`;
}

/** Accent color for an album cover (data URL), or null to keep the default green. */
export function accentFrom(src: string): Promise<string | null> {
    if (cache.has(src)) return Promise.resolve(cache.get(src) ?? null);

    return new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
            let color: string | null = null;
            try {
                const canvas = document.createElement("canvas");
                canvas.width = canvas.height = SIZE;
                const ctx = canvas.getContext("2d", { willReadFrequently: true });
                if (ctx) {
                    ctx.drawImage(img, 0, 0, SIZE, SIZE);
                    color = pickAccent(ctx.getImageData(0, 0, SIZE, SIZE).data);
                }
            } catch {
                color = null;
            }
            const oldest = cache.keys().next();
            if (cache.size >= CACHE_LIMIT && !oldest.done) cache.delete(oldest.value);
            cache.set(src, color);
            resolve(color);
        };
        img.onerror = () => resolve(null);
        img.src = src;
    });
}
