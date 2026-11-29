/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Remembers the size and place of Discord's main window.
// Discord only saves it when the window is closed normally, so after a crash, a forced quit or an update
// it opens at the default size again. This saves it every time the window is moved or resized instead.

import { RendererSettings } from "@main/settings";
import { app, BrowserWindow, Rectangle, screen } from "electron";
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";

interface Saved {
    bounds: Rectangle;
    maximized: boolean;
}

const file = () => join(app.getPath("appData"), "Equicord", "mediapanel-window.json");
const enabled = () => {
    const s = RendererSettings.store.plugins?.MediaPanel;
    return !!s?.enabled && s.rememberWindow !== false;
};

function load(): Saved | null {
    try {
        const data = JSON.parse(readFileSync(file(), "utf8")) as Saved;
        const b = data?.bounds;
        if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite) || b.width < 200 || b.height < 150) return null;
        return { bounds: b, maximized: !!data.maximized };
    } catch {
        return null;
    }
}

/** True when enough of the window would be on some screen to grab it (screens can change between runs). */
function onScreen(b: Rectangle) {
    return screen.getAllDisplays().some(({ workArea: w }) => {
        const width = Math.min(b.x + b.width, w.x + w.width) - Math.max(b.x, w.x);
        const height = Math.min(b.y + b.height, w.y + w.height) - Math.max(b.y, w.y);
        return width >= 120 && height >= 60;
    });
}

function save(win: BrowserWindow) {
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen() || !enabled()) return;
    const data: Saved = { bounds: win.getNormalBounds(), maximized: win.isMaximized() };
    try {
        writeFileSync(file(), JSON.stringify(data));
    } catch { }
}

const tracked = new WeakSet<BrowserWindow>();

function track(win: BrowserWindow) {
    if (tracked.has(win)) return;
    tracked.add(win);

    // Only move a window the user hasn't seen yet; jumping a visible window around would be confusing.
    const saved = enabled() && !win.isVisible() ? load() : null;
    // While restoring, Discord still centers the window itself; those moves must not be saved over the real place.
    let restoring = false;
    if (saved && onScreen(saved.bounds)) {
        restoring = true;
        const apply = () => { if (!win.isDestroyed()) win.setBounds(saved.bounds); };
        apply();
        // Discord centers the window after creating it, so put it back once more when it appears.
        win.once("ready-to-show", apply);
        win.once("show", () => {
            apply();
            // Maximizing a hidden window would show it early, so it waits until Discord shows it.
            if (saved.maximized && !win.isDestroyed()) win.maximize();
            setTimeout(() => { restoring = false; }, 1500);
        });
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
        if (restoring) return;
        clearTimeout(timer);
        timer = setTimeout(() => save(win), 500);
    };
    for (const event of ["resize", "move", "maximize", "unmaximize"] as const) win.on(event as "resize", later);
    win.on("close", () => {
        clearTimeout(timer);
        if (!restoring) save(win);
    });
}

// Same test Equicord uses for the main window; popouts, the splash screen and the karaoke window have other titles.
const isMain = (win: BrowserWindow) => !win.isDestroyed() && win.getTitle() === "Discord" && win.isResizable();

app.on("browser-window-created", (_, win) => { if (isMain(win)) track(win); });
// In case this file loads after Discord already made its window.
app.whenReady().then(() => BrowserWindow.getAllWindows().filter(isMain).forEach(track));
