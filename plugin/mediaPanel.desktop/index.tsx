/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import ErrorBoundary from "@components/ErrorBoundary";
import { classNameFactory } from "@utils/css";
import { copyWithToast, insertTextIntoChatInputBox } from "@utils/discord";
import { formatDuration } from "@utils/text";
import definePlugin from "@utils/types";
import { ContextMenuApi, lodash, Menu, ReactDOM, showToast, useEffect, useMemo, useRef, useState } from "@webpack/common";
import type { ComponentType, CSSProperties, MouseEvent, PointerEvent } from "react";

import { accentFrom } from "./accent";
import { nowPlayingText, npCommand, songLink } from "./commands";
import { startFeatures, stopFeatures } from "./features";
import { t } from "./i18n";
import { displayTitle, isSynced } from "./lyrics";
import { providerLabel } from "./providers";
import { settings } from "./settings";
import { getState, hasVolume, Native, positionOf, reloadLyrics, seek, send, setOffset, setVolume, startPolling, stopPolling, toggleShuffle, useMediaState } from "./store";

const cl = classNameFactory("vc-mediapanel-");
const SETTING_KEYS: ("language" | "layout" | "matchTheme" | "coverColor" | "spectrumBars" | "barCollapsed" | "animations" | "cleanTitles" | "showLyrics" | "lyricsSide" | "lyricsSize" | "seekSeconds" | "overlay" | "mini")[] = ["language", "layout", "matchTheme", "coverColor", "spectrumBars", "barCollapsed", "animations", "cleanTitles", "showLyrics", "lyricsSide", "lyricsSize", "seekSeconds", "overlay", "mini"];

interface ThemeLook {
    bg: string;
    image: string;
    border: string;
}

const isClear = (color: string) => color === "transparent" || /^rgba\(\d+, \d+, \d+, 0\)$/.test(color);

/**
 * The colors of the message box above the bar, so the bar matches whatever theme the user picked
 * (dark, light, a Nitro gradient theme or a custom CSS theme).
 */
function lookOf(el: Element): ThemeLook | null {
    const style = getComputedStyle(el);
    // Only gradients (Nitro themes) count; a picture here is usually an icon or pattern, and it would tile across the bar.
    const hasImage = style.backgroundImage.includes("gradient(") && !style.backgroundImage.includes("url(");
    if (isClear(style.backgroundColor) && !hasImage) return null;
    const border = parseFloat(style.borderTopWidth) > 0 && !isClear(style.borderTopColor) ? style.borderTopColor : "";
    return { bg: style.backgroundColor, image: hasImage ? style.backgroundImage : "none", border };
}

function readTheme(form: Element): ThemeLook | null {
    // The text box itself: walk up from the editor, so icons and patterns beside it are never read.
    for (let el = form.querySelector("[data-slate-editor='true'], [role='textbox']")?.parentElement; el && el !== form; el = el.parentElement) {
        const look = lookOf(el);
        if (look) return look;
    }
    const queue: Element[] = [...form.children];
    for (let seen = 0; queue.length && seen < 40; seen++) {
        const el = queue.shift();
        if (!el) break;
        const look = lookOf(el);
        if (look) return look;
        queue.push(...Array.from(el.children));
    }
    return null;
}

/** The message box of the open chat: the first visible form that holds Discord's text editor. */
function findChatForm(): HTMLFormElement | null {
    for (const editor of document.querySelectorAll<HTMLElement>("[data-slate-editor='true'], [role='textbox']")) {
        const form = editor.closest("form");
        if (form && form.getClientRects().length) return form;
    }
    return null;
}

const SIDE_GAP = 6;
const SIDE_WIDTH = 250;
const SIDE_MIN_HEIGHT = 150;
const SIDE_MAX_HEIGHT = 260;

interface SidePlace {
    host: Element;
    left: number;
    top: number;
    width: number;
    height: number;
    above?: boolean;
}

interface Dismissed {
    key: string;
    wasPaused: boolean;
}

// Kept outside the component so the player stays hidden when Discord remounts the account panel.
let dismissed: Dismissed | null = null;

const ABOVE_WIDTH = 380;
const ABOVE_MAX_HEIGHT = 380;

/** The message box form right above the bar, if the player is in the bar layout. */
const barForm = (root: HTMLElement) => root.closest(".vc-mediapanel-barhost")?.previousElementSibling ?? null;

function placeSide(root: HTMLElement, host: Element): SidePlace {
    const rect = root.getBoundingClientRect();
    const form = barForm(root);
    if (form) {
        // Bar layout: open above the message box, on the right where the chat is usually empty.
        const bottom = form.getBoundingClientRect().top - SIDE_GAP;
        const width = Math.round(Math.min(ABOVE_WIDTH, rect.width - 16));
        const height = Math.round(Math.max(120, Math.min(ABOVE_MAX_HEIGHT, bottom - 80)));
        return { host, left: Math.round(rect.right - width), top: Math.round(bottom - height), width, height, above: true };
    }
    const left = Math.round(rect.right + SIDE_GAP);
    const width = Math.max(180, Math.min(SIDE_WIDTH, window.innerWidth - left - 16));
    const height = Math.round(Math.min(window.innerHeight - 16, SIDE_MAX_HEIGHT, Math.max(rect.height, SIDE_MIN_HEIGHT)));
    const top = Math.round(Math.max(8, Math.min(rect.bottom - height, window.innerHeight - 8 - height)));
    return { host, left, top, width, height };
}

const APPS: [RegExp, string][] = [
    [/spotify/i, "Spotify"],
    [/youtube|ytm/i, "YouTube Music"],
    [/chrome/i, "Chrome"],
    [/msedge/i, "Edge"],
    [/firefox/i, "Firefox"],
    [/opera/i, "Opera"],
    [/brave/i, "Brave"],
    [/coccoc/i, "Cốc Cốc"],
];

const icon = (d: string) => () => (
    <svg className={cl("icon")} viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d={d} /></svg>
);
const PlayIcon = icon("M8 6.82v10.36c0 .79.87 1.27 1.54.84l8.14-5.18c.62-.39.62-1.29 0-1.69L9.54 5.98C8.87 5.55 8 6.03 8 6.82z");
const PauseIcon = icon("M8 19c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2s-2 .9-2 2v10c0 1.1.9 2 2 2zm6-12v10c0 1.1.9 2 2 2s2-.9 2-2V7c0-1.1-.9-2-2-2s-2 .9-2 2z");
const PrevIcon = icon("M7 6c.55 0 1 .45 1 1v10c0 .55-.45 1-1 1s-1-.45-1-1V7c0-.55.45-1 1-1zm3.66 6.82l5.77 4.07c.66.47 1.58-.01 1.58-.82V7.93c0-.81-.91-1.28-1.58-.82l-5.77 4.07c-.57.4-.57 1.24 0 1.64z");
const NextIcon = icon("M7.58 16.89l5.77-4.07c.56-.4.56-1.24 0-1.63L7.58 7.11C6.91 6.65 6 7.12 6 7.93v8.14c0 .81.91 1.28 1.58.82zM16 7v10c0 .55.45 1 1 1s1-.45 1-1V7c0-.55-.45-1-1-1s-1 .45-1 1z");
const VolumeIcon = icon("M3 10v4c0 .55.45 1 1 1h3l3.29 3.29c.63.63 1.71.18 1.71-.71V6.41c0-.89-1.08-1.34-1.71-.71L7 9H4c-.55 0-1 .45-1 1zm13.5 2c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 4.45v.2c0 .38.25.71.6.85C17.18 6.53 19 9.06 19 12s-1.82 5.47-4.4 6.5c-.36.14-.6.47-.6.85v.2c0 .63.63 1.07 1.21.85C18.6 19.11 21 15.84 21 12s-2.4-7.11-5.79-8.4c-.58-.23-1.21.22-1.21.85z");
const MutedIcon = icon("M3.63 3.63a.996.996 0 000 1.41L7.29 8.7 7 9H4c-.55 0-1 .45-1 1v4c0 .55.45 1 1 1h3l3.29 3.29c.63.63 1.71.18 1.71-.71v-4.17l4.18 4.18c-.49.37-1.02.68-1.6.91-.36.15-.58.53-.58.92 0 .72.73 1.18 1.39.91.8-.33 1.55-.77 2.22-1.31l1.34 1.34a.996.996 0 101.41-1.41L5.05 3.63c-.39-.39-1.02-.39-1.42 0zM19 12c0 .82-.15 1.61-.41 2.34l1.53 1.53c.56-1.17.88-2.48.88-3.87 0-3.83-2.4-7.11-5.78-8.4-.59-.23-1.22.23-1.22.86v.19c0 .38.25.71.61.85C17.18 6.54 19 9.06 19 12zm-8.71-6.29l-.17.17L12 7.76V6.41c0-.89-1.08-1.33-1.71-.7zM16.5 12A4.5 4.5 0 0014 7.97v1.79l2.48 2.48c.01-.08.02-.16.02-.24z");
const ChevronDown = icon("M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z");
const ChevronUp = icon("M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z");
const LyricsIcon = icon("M3 5h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm14-8h4v2h-2v8.5a2.5 2.5 0 11-2-2.45z");
const DockBottomIcon = icon("M3 5v14h18V5H3zm2 2h14v6H5V7zm0 8h14v2H5v-2z");
const MoreIcon = icon("M6 10a2 2 0 100 4 2 2 0 000-4zm6 0a2 2 0 100 4 2 2 0 000-4zm6 0a2 2 0 100 4 2 2 0 000-4z");
const CopyIcon = icon("M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z");
const CloseIcon = icon("M18.3 5.71a.996.996 0 00-1.41 0L12 10.59 7.11 5.7A.996.996 0 105.7 7.11L10.59 12 5.7 16.89a.996.996 0 101.41 1.41L12 13.41l4.89 4.89a.996.996 0 101.41-1.41L13.41 12l4.89-4.89c.38-.38.38-1.02 0-1.4z");

/** Four bouncing bars; they only move while the parent has the playing class. */
const Equalizer = () => (
    <span className={cl("eq")} aria-hidden="true"><i /><i /><i /><i /></span>
);

/** Album sleeve with a record that slides out and spins while music plays. */
function Disc({ thumb, small }: { thumb: string | null; small?: boolean; }) {
    return (
        <div className={cl("disc", { "disc-small": !!small })} aria-hidden="true">
            <div className={cl("vinyl-slot")}>
                <div className={cl("vinyl")}>
                    {thumb && <img className={cl("vinyl-label")} src={thumb} alt="" />}
                </div>
            </div>
            {!small && (thumb ? <img className={cl("sleeve")} src={thumb} alt="" /> : <div className={cl("sleeve")} />)}
            {!small && <span className={cl("notes")}><i>♪</i><i>♫</i><i>♪</i><i>♬</i></span>}
        </div>
    );
}

/** Puts "now listening" with a link into the message box; the user still decides whether to send it. */
async function shareToChat() {
    const { info } = getState();
    if (!info.title) return;
    const link = await songLink(info);
    insertTextIntoChatInputBox(`${nowPlayingText(info)} ${link} `);
}

function copyLyrics() {
    const { lyrics } = getState();
    if (!lyrics?.length) {
        showToast({ text: t("noLyricsToCopy") });
        return;
    }
    copyWithToast(lyrics.map(line => line.text.split("^")[0]).join("\n"), t("copiedLyrics"));
}

const TOGGLES = [
    ["animations", "setAnimations"], ["coverColor", "setCoverColor"], ["matchTheme", "setMatchTheme"],
    ["showLyrics", "setShowLyrics"], ["lyricsSide", "setLyricsSide"], ["lyricsAutoFit", "setLyricsAutoFit"],
    ["cleanTitles", "setCleanTitles"]
] as const;

const SLIDERS = [["lyricsSize", "setLyricsSize", 80, 150], ["spectrumBars", "setSpectrum", 0, 40]] as const;

/**
 * The one "⋯" menu: everything that is not play / pause / next lives here (seeking, shuffle, sharing,
 * karaoke, the quick settings and hiding the player), so the bar itself stays small.
 */
function MoreMenu({ onHide }: { onHide: () => void; }) {
    const store = settings.use();
    const { info } = useMediaState();
    const { overlay, layout, language, seekSeconds } = store;
    const canSeek = !!info.canSeek;
    const seekBy = (delta: number) => seek(positionOf(getState().info) + delta);
    return (
        <Menu.Menu navId="vc-mediapanel-more" aria-label={t("more")} onClose={ContextMenuApi.closeContextMenu}>
            <Menu.MenuItem id="vc-mediapanel-rewind" label={t("rewind", { n: seekSeconds })} disabled={!canSeek} action={() => seekBy(-seekSeconds)} />
            <Menu.MenuItem id="vc-mediapanel-forward" label={t("forward", { n: seekSeconds })} disabled={!canSeek} action={() => seekBy(seekSeconds)} />
            <Menu.MenuCheckboxItem
                id="vc-mediapanel-shuffle"
                label={info.canShuffle ? t("shuffle") : t("shuffleNo")}
                checked={!!info.shuffle && !!info.canShuffle}
                disabled={!info.canShuffle}
                action={toggleShuffle}
            />
            <Menu.MenuSeparator />
            <Menu.MenuItem id="vc-mediapanel-share" label={t("share")} action={shareToChat} />
            <Menu.MenuItem id="vc-mediapanel-copy" label={t("copyLyrics")} action={copyLyrics} />
            <Menu.MenuSeparator />
            <Menu.MenuCheckboxItem
                id="vc-mediapanel-karaoke"
                label={t("karaoke")}
                checked={!!overlay}
                action={() => { settings.store.overlay = !overlay; }}
            />
            <Menu.MenuItem id="vc-mediapanel-quick" label={t("quickSettings")}>
                {TOGGLES.map(([key, label]) => (
                    <Menu.MenuCheckboxItem
                        key={key}
                        id={`vc-mediapanel-quick-${key}`}
                        label={t(label)}
                        checked={!!store[key]}
                        action={() => { settings.store[key] = !store[key]; }}
                    />
                ))}
                <Menu.MenuSeparator />
                {SLIDERS.map(([key, label, min, max]) => (
                    <Menu.MenuControlItem
                        key={key}
                        id={`vc-mediapanel-quick-${key}`}
                        label={t(label)}
                        control={(props, ref) => (
                            <Menu.MenuSliderControl
                                ref={ref}
                                {...props}
                                minValue={min}
                                maxValue={max}
                                value={store[key]}
                                onChange={(v: number) => { settings.store[key] = Math.round(v); }}
                            />
                        )}
                    />
                ))}
            </Menu.MenuItem>
            <Menu.MenuItem
                id="vc-mediapanel-layout"
                label={layout === "bar" ? t("toPanel") : t("toBar")}
                action={() => { settings.store.layout = layout === "bar" ? "panel" : "bar"; }}
            />
            <Menu.MenuItem id="vc-mediapanel-language" label={t("languageMenu")}>
                <Menu.MenuCheckboxItem id="vc-mediapanel-lang-vi" label="Tiếng Việt" checked={language !== "en"} action={() => { settings.store.language = "vi"; }} />
                <Menu.MenuCheckboxItem id="vc-mediapanel-lang-en" label="English" checked={language === "en"} action={() => { settings.store.language = "en"; }} />
            </Menu.MenuItem>
            <Menu.MenuItem id="vc-mediapanel-reload" label={t("reloadDiscord")} action={() => location.reload()} />
            <Menu.MenuSeparator />
            <Menu.MenuItem id="vc-mediapanel-hide" label={info.playing ? t("hideUntilNext") : t("hideUntilPlay")} color="danger" action={onHide} />
        </Menu.Menu>
    );
}

const openMoreMenu = (e: MouseEvent<HTMLButtonElement>, onHide: () => void) =>
    ContextMenuApi.openContextMenu(e, () => <MoreMenu onHide={onHide} />);

/**
 * Volume as a single button: clicking it pops up the slider above the bar (scrolling on the button also works).
 * The pop-up is drawn on the page itself because the bar clips anything that sticks out of it.
 */
function VolumeButton({ volume, enabled, style, onChange, onMute }: {
    volume: number;
    enabled: boolean;
    style: CSSProperties;
    onChange: (value: number, final?: boolean) => void;
    onMute: () => void;
}) {
    const [open, setOpen] = useState(false);
    const [spot, setSpot] = useState<{ left: number; bottom: number; } | null>(null);
    const button = useRef<HTMLButtonElement>(null);
    const popup = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const place = () => {
            const r = button.current?.getBoundingClientRect();
            if (r) setSpot({ left: Math.round(r.left + r.width / 2), bottom: Math.round(window.innerHeight - r.top + 8) });
        };
        const outside = (e: Event) => {
            const target = e.target as Node;
            if (!button.current?.contains(target) && !popup.current?.contains(target)) setOpen(false);
        };
        const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
        place();
        document.addEventListener("pointerdown", outside, true);
        document.addEventListener("keydown", escape);
        window.addEventListener("resize", place);
        return () => {
            document.removeEventListener("pointerdown", outside, true);
            document.removeEventListener("keydown", escape);
            window.removeEventListener("resize", place);
        };
    }, [open]);

    useEffect(() => { if (!enabled) setOpen(false); }, [enabled]);

    const wheel = (e: { deltaY: number; }) => onChange(Math.min(100, Math.max(0, volume + (e.deltaY < 0 ? 5 : -5))), true);

    return (
        <>
            <button
                ref={button}
                className={cl("button", "small", "hide", { on: open })}
                disabled={!enabled}
                aria-label={t("volume")}
                aria-expanded={open}
                title={enabled ? t("volumeValue", { n: volume }) : t("volume")}
                onClick={() => setOpen(o => !o)}
                onWheel={enabled ? wheel : undefined}
            >
                {volume ? <VolumeIcon /> : <MutedIcon />}
            </button>
            {open && spot && ReactDOM.createPortal(
                <div ref={popup} className={cl("volume-pop")} style={{ ...style, left: spot.left, bottom: spot.bottom }} onWheel={wheel}>
                    <button className={cl("button", "small")} aria-label={volume ? t("mute") : t("unmute")} title={volume ? t("mute") : t("unmute")} onClick={onMute}>
                        {volume ? <VolumeIcon /> : <MutedIcon />}
                    </button>
                    <input
                        className={cl("slider")}
                        type="range"
                        min={0}
                        max={100}
                        value={volume}
                        style={{ "--vc-mediapanel-vol": `${volume}%` } as CSSProperties}
                        aria-label={t("volume")}
                        autoFocus
                        onChange={e => onChange(Number(e.currentTarget.value))}
                        onPointerUp={e => onChange(Number(e.currentTarget.value), true)}
                        onKeyUp={e => onChange(Number(e.currentTarget.value), true)}
                    />
                    <span className={cl("vol-text")}>{volume}</span>
                </div>,
                document.body
            )}
        </>
    );
}

/** Smallest size a long line may shrink to before it starts scrolling instead. */
const MIN_FIT_SCALE = 0.7;

/**
 * One line of text. A line that is too long first shrinks to fit (down to MIN_FIT_SCALE),
 * and only scrolls back and forth if it is still too wide after that.
 */
function Marquee({ text }: { text: string; }) {
    const { lyricsAutoFit } = settings.use(["lyricsAutoFit"]);
    const outer = useRef<HTMLSpanElement>(null);
    const inner = useRef<HTMLSpanElement>(null);
    const scaleRef = useRef(1);
    const [fit, setFit] = useState({ scale: 1, shift: 0 });

    useEffect(() => {
        const box = outer.current;
        const content = inner.current;
        if (!box || !content) return;
        const measure = () => {
            const available = box.clientWidth;
            // Text width is proportional to font size, so the full-size width can be derived from the current one.
            const natural = content.scrollWidth / scaleRef.current;
            if (!available || !natural) return;
            const scale = Math.min(1, Math.max(lyricsAutoFit ? MIN_FIT_SCALE : 1, available / natural));
            const shift = Math.max(0, Math.ceil(natural * scale - available));
            scaleRef.current = scale;
            setFit(prev => prev.scale === scale && prev.shift === shift ? prev : { scale, shift });
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(box);
        return () => observer.disconnect();
    }, [text, lyricsAutoFit]);

    const scrolling = fit.shift > 4;
    const style: CSSProperties = { fontSize: fit.scale < 1 ? `${fit.scale}em` : undefined };
    if (scrolling) {
        (style as Record<string, string>)["--vc-mediapanel-shift"] = `-${fit.shift}px`;
        (style as Record<string, string>)["--vc-mediapanel-marquee"] = `${Math.max(4, fit.shift / 25 + 3)}s`;
    }

    return (
        <span className={cl("marquee", { "marquee-on": scrolling })} ref={outer}>
            <span className={cl("marquee-text")} ref={inner} style={style}>{text}</span>
        </span>
    );
}

/** Timings for the bars along the bottom of the bar, fixed so they don't change between renders. */
const SPECTRUM = Array.from({ length: 40 }, (_, i) => ({
    animationDuration: `${(0.55 + ((i * 37) % 11) / 14).toFixed(2)}s`,
    animationDelay: `-${(((i * 53) % 17) / 10).toFixed(1)}s`
}));

/** Soft music bars along the bottom edge of the bar; they move only while music plays. */
const Spectrum = ({ count }: { count: number; }) => (
    <div className={cl("spectrum")} aria-hidden="true">
        {SPECTRUM.slice(0, count).map((style, i) => <i key={i} style={style} />)}
    </div>
);

const ratioOf = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
};

function MediaPlayer() {
    const { layout, matchTheme, coverColor, spectrumBars, barCollapsed, animations, cleanTitles, showLyrics, lyricsSide, lyricsSize, overlay, mini } = settings.use(SETTING_KEYS);
    const { info, thumb, lyrics, lyricsSource, lyricsLoading, offset } = useMediaState();
    const shownTitle = cleanTitles ? displayTitle(info.title ?? "", info.artist) : info.title;
    const [accent, setAccent] = useState<string | null>(null);
    useEffect(() => {
        if (!coverColor || !thumb) {
            setAccent(null);
            return;
        }
        let live = true;
        accentFrom(thumb).then(color => { if (live) setAccent(color); });
        return () => { live = false; };
    }, [thumb, coverColor]);
    const accentStyle = { ...(accent && { "--vc-mediapanel-accent": accent }), "--vc-mediapanel-lyric-scale": lyricsSize / 100 } as CSSProperties;
    const [expanded, setExpanded] = useState(false);
    const barMode = layout === "bar";
    const [barHost, setBarHost] = useState<HTMLElement | null>(null);

    // Bar layout: keep a host element at the bottom of the open chat, under the message box.
    useEffect(() => {
        if (!barMode) return;
        const host = document.createElement("div");
        host.className = "vc-mediapanel-barhost";
        let frame = 0;
        let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
        // The host must sit right after the message box form, so it pushes the box up.
        const placed = () => host.isConnected && host.previousElementSibling?.tagName === "FORM";
        const attach = () => {
            frame = 0;
            if (!placed()) {
                const form = findChatForm();
                if (form) form.after(host);
                else host.remove();
            }
            if (host.isConnected) {
                clearTimeout(fallbackTimer);
                fallbackTimer = undefined;
                setBarHost(host);
            } else if (!fallbackTimer) {
                // Switching channels briefly removes the message box; only fall back to the side panel if it stays gone.
                fallbackTimer = setTimeout(() => {
                    fallbackTimer = undefined;
                    if (!host.isConnected) setBarHost(null);
                }, 1200);
            }
        };
        attach();
        const observer = new MutationObserver(() => {
            if (!frame && !placed()) frame = requestAnimationFrame(attach);
        });
        observer.observe(document.body, { childList: true, subtree: true });
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
            clearTimeout(fallbackTimer);
            host.remove();
            setBarHost(null);
        };
    }, [barMode]);
    const inBar = barMode && !!barHost;

    // Follow the user's theme: copy the message box colors and read them again whenever the theme changes.
    const [look, setLook] = useState<ThemeLook | null>(null);
    useEffect(() => {
        if (!matchTheme || !barHost) {
            setLook(null);
            return;
        }
        let frame = 0;
        const read = () => {
            frame = 0;
            const form = barHost.previousElementSibling;
            if (!form) return;
            const next = readTheme(form);
            setLook(old => old && next && old.bg === next.bg && old.image === next.image && old.border === next.border ? old : next);
        };
        const schedule = () => { if (!frame) frame = requestAnimationFrame(read); };
        read();
        const observer = new MutationObserver(schedule);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
        observer.observe(document.body, { attributes: true, attributeFilter: ["class", "style"] });
        // Custom themes and Discord's own theme switch can also swap stylesheets in <head>.
        observer.observe(document.head, { childList: true });
        const timer = setInterval(schedule, 10_000);
        return () => {
            observer.disconnect();
            clearInterval(timer);
            cancelAnimationFrame(frame);
        };
    }, [barHost, matchTheme]);
    const stripStyle = {
        ...accentStyle,
        ...(look && {
            "--vc-mediapanel-bg": look.bg,
            "--vc-mediapanel-bg-image": look.image,
            ...(look.border && { "--vc-mediapanel-border": look.border })
        })
    } as CSSProperties;

    const rootRef = useRef<HTMLDivElement>(null);
    const [side, setSide] = useState<SidePlace | null>(null);
    const [, setDismissTick] = useState(0);
    const trackKey = `${info.app}|${info.title}|${info.artist}`;
    // Hidden until another song comes on, or until a song closed while paused starts playing again.
    const isDismissed = !!dismissed && dismissed.key === trackKey && !(dismissed.wasPaused && info.playing);
    const visible = !!(info.active && info.title) && !isDismissed;
    const dismiss = () => {
        dismissed = { key: trackKey, wasPaused: !info.playing };
        setExpanded(false);
        setDismissTick(n => n + 1);
    };
    const sideOn = visible && showLyrics && lyricsSide;
    const toggleSide = () => { settings.store.lyricsSide = !lyricsSide; };

    useEffect(() => {
        const root = rootRef.current;
        if (!sideOn || !root) {
            setSide(null);
            return;
        }
        // Render inside Discord's main layer so settings and modals still cover the panel.
        const host = root.closest("[class*='layer_']") ?? document.body;
        const place = () => setSide(old => {
            const next = placeSide(root, host);
            return old && old.host === next.host && old.left === next.left && old.top === next.top && old.width === next.width && old.height === next.height && old.above === next.above ? old : next;
        });
        place();
        const observer = new ResizeObserver(place);
        observer.observe(root);
        // In the bar layout the message box grows while typing long messages; follow it.
        const form = barForm(root);
        if (form) observer.observe(form);
        window.addEventListener("resize", place);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", place);
        };
    }, [sideOn, mini, expanded, barHost]);
    const [drag, setDrag] = useState<number | null>(null);
    const [volDraft, setVolDraft] = useState<number | null>(null);
    const lastVolume = useRef(50);
    const volTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const lyricsBox = useRef<HTMLDivElement>(null);
    const sendVolume = useMemo(() => lodash.throttle((v: number) => setVolume(v), 80), []);

    useEffect(() => () => {
        clearTimeout(volTimer.current);
        sendVolume.cancel();
    }, []);
    const lyricsSetting = useRef(showLyrics);
    useEffect(() => {
        if (lyricsSetting.current === showLyrics) return;
        lyricsSetting.current = showLyrics;
        reloadLyrics();
    }, [showLyrics]);

    const [, tick] = useState(0);
    const lyricsSynced = isSynced(lyrics);
    const wordTimed = !!lyrics?.some(l => l.words);
    useEffect(() => {
        if (!info.playing) return;
        // Word-timed lyrics light up word by word, so they need a quicker tick than whole lines.
        const ms = !lyricsSynced || !showLyrics ? 1000 : wordTimed ? 100 : 250;
        const id = setInterval(() => { if (!document.hidden) tick(n => n + 1); }, ms);
        return () => clearInterval(id);
    }, [info.playing, lyricsSynced, wordTimed, showLyrics]);

    const duration = info.duration ?? 0;
    const position = drag !== null ? drag * duration : positionOf(info);

    const synced = lyricsSynced;
    let current = -1;
    const lyricTime = position + 0.3 + offset;
    if (lyrics && synced) for (let i = 0; i < lyrics.length && lyrics[i].time <= lyricTime; i++) current = i;

    useEffect(() => {
        const box = lyricsBox.current;
        const line = box?.children[current];
        if (box && line instanceof HTMLElement) box.scrollTo({ top: line.offsetTop - box.clientHeight / 2 + line.clientHeight / 2, behavior: "smooth" });
    }, [current, expanded, side]);

    if (!visible) return null;

    const percent = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;

    const barHandlers = info.canSeek && duration > 0 ? {
        onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag(ratioOf(e));
        },
        onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
            if (drag !== null) setDrag(ratioOf(e));
        },
        onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
            if (drag === null) return;
            seek(ratioOf(e) * duration);
            setDrag(null);
        },
        onPointerCancel: () => setDrag(null)
    } : {};
    const volume = volDraft ?? info.volume ?? 0;
    const changeVolume = (v: number, final = false) => {
        setVolDraft(v);
        sendVolume(v);
        clearTimeout(volTimer.current);
        if (final) {
            sendVolume.flush();
            volTimer.current = setTimeout(() => setVolDraft(null), 1000);
        }
    };
    const toggleMute = () => {
        if (volume > 0) {
            lastVolume.current = volume;
            changeVolume(0, true);
        } else changeVolume(lastVolume.current, true);
    };
    const app = APPS.find(([re]) => re.test(info.app ?? ""))?.[1] ?? info.app?.replace(/\.exe$/i, "");
    const currentLine = lyrics?.[current]?.text.split("^")[0];
    const canVolume = hasVolume(info);
    const setMini = (value: boolean) => { settings.store.mini = value; };
    const lyricsList = (
        <div className={cl("lyrics")} ref={lyricsBox}>
            {!lyrics && <div className={cl("lyrics-empty")}>{lyricsLoading ? t("lyricsSearching") : t("lyricsNotFound")}</div>}
            {lyrics?.map((line, i) => (
                <div
                    key={`${line.time}-${i}`}
                    className={cl("line", { active: i === current, past: i < current, seekable: !!info.canSeek && synced, plain: !synced })}
                    onClick={info.canSeek && synced ? () => seek(line.time) : undefined}
                >
                    {i === current && line.words
                        ? line.words.map((w, j) => <span key={j} className={cl("word", { sung: w.time <= lyricTime })}>{w.text}</span>)
                        : line.text.split("^")[0] || "♪"}
                    {line.text.includes("^") && <div className={cl("sub")}>{line.text.split("^")[1]}</div>}
                </div>
            ))}
            {lyrics && lyricsSource && <div className={cl("lyrics-source")}>{t("lyricsFrom", { name: providerLabel(lyricsSource) })}</div>}
        </div>
    );
    const closeTitle = info.playing ? t("hideUntilNext") : t("hideUntilPlay");
    const sideButton = showLyrics && (
        <button
            className={cl("button", "small", "hide", { on: lyricsSide })}
            aria-label={lyricsSide ? t("sideHide") : t("sideShow")}
            title={lyricsSide ? t("sideHide") : t("sideShow")}
            onClick={toggleSide}
        ><LyricsIcon /></button>
    );
    const copyButton = showLyrics && (
        <button className={cl("button", "small", "hide", "action")} aria-label={t("copyLyrics")} title={t("copyLyrics")} onClick={copyLyrics}><CopyIcon /></button>
    );
    // Seeking, shuffle, sharing, karaoke, quick settings and hiding all live in this one menu.
    const moreButton = (
        <button
            className={cl("button", "small", "hide", { on: overlay })}
            aria-label={t("more")}
            title={t("more")}
            onClick={e => openMoreMenu(e, dismiss)}
        ><MoreIcon /></button>
    );
    const volumeButton = (
        <VolumeButton volume={volume} enabled={canVolume} style={accentStyle} onChange={changeVolume} onMute={toggleMute} />
    );
    const nextTitle = info.canNext === false && info.canSeek ? t("nextYoutube") : t("next");
    const prevTitle = info.canPrev === false && info.canSeek ? t("prevYoutube") : t("prev");

    const sidePanel = side && ReactDOM.createPortal(
        <div className={cl("side", { above: !!side.above })} style={{ ...accentStyle, left: side.left, top: side.top, width: side.width, height: side.height }}>
            <div className={cl("side-head")}>
                <div className={cl("side-title")} title={`${info.title} · ${info.artist ?? ""}`}>{shownTitle}</div>
                {copyButton}
                {synced && (
                    <div className={cl("offset")} title={t("offsetHint")}>
                        <button className={cl("offset-step")} aria-label={t("offsetLater")} title={t("offsetLater")} onClick={() => setOffset(offset - 0.5)}>−</button>
                        <button
                            className={cl("offset-value", { "offset-set": offset !== 0 })}
                            aria-label={t("offsetReset")}
                            title={offset ? t("offsetReset") : t("offsetLabel")}
                            onClick={() => setOffset(0)}
                        >{offset > 0 ? "+" : ""}{offset.toFixed(1)}s</button>
                        <button className={cl("offset-step")} aria-label={t("offsetEarlier")} title={t("offsetEarlier")} onClick={() => setOffset(offset + 0.5)}>+</button>
                    </div>
                )}
                <button className={cl("button", "small", "hide", "close")} aria-label={t("lyricsClose")} title={t("lyricsClose")} onClick={toggleSide}><CloseIcon /></button>
            </div>
            {lyricsList}
        </div>,
        side.host
    );

    const timeText = duration > 0 ? `${formatDuration(position * 1000)} / ${formatDuration(duration * 1000)}` : "--:--";
    const setLayout = (value: "bar" | "panel") => { settings.store.layout = value; };

    if (inBar) {
        const nextLine = synced ? lyrics?.[current + 1]?.text.split("^")[0] : undefined;
        const nowTime = lyrics?.[current]?.time;
        let hint = "";
        if (showLyrics && !synced) hint = lyricsLoading ? t("lyricsSearching") : lyrics ? t("lyricsPlainOnly") : "";
        const setCollapsed = (value: boolean) => { settings.store.barCollapsed = value; };

        if (barCollapsed) return ReactDOM.createPortal(
            <div className={cl("strip", "strip-collapsed", { anim: animations, playing: !!info.playing, themed: !!look })} style={stripStyle} ref={rootRef}>
                <div className={cl("strip-progress", { seekable: !!info.canSeek && duration > 0, dragging: drag !== null })} title={timeText} {...barHandlers}>
                    <div key={info.title} className={cl("strip-fill")} style={{ transform: `translateX(${percent - 100}%)`, "--vc-mediapanel-p": percent } as CSSProperties} />
                </div>
                <div className={cl("strip-row")}>
                    {animations
                        ? <Disc thumb={thumb} small />
                        : thumb ? <img className={cl("strip-cover")} src={thumb} alt="" /> : <div className={cl("strip-cover")} />}
                    <div className={cl("strip-line")} title={`${info.title} · ${info.artist ?? ""}`}>
                        <span className={cl("strip-line-title")}>{shownTitle}</span>
                        {info.artist ? <span className={cl("strip-line-artist")}> · {info.artist}</span> : null}
                    </div>
                    <div className={cl("strip-lyrics")} onDoubleClick={showLyrics ? toggleSide : undefined}>
                        <div key={current} className={cl("strip-now")}>
                            {animations && <Equalizer />}
                            {showLyrics && (synced ? <Marquee text={currentLine || "♪"} /> : <span className={cl("strip-hint")}>{hint || t("lyricsNotFound")}</span>)}
                        </div>
                    </div>
                    <div className={cl("strip-controls")}>
                        <button className={cl("button")} aria-label={t("prev")} title={prevTitle} onClick={() => send("prev")}><PrevIcon /></button>
                        <button className={cl("button")} aria-label={info.playing ? t("pause") : t("play")} title={info.playing ? t("pause") : t("play")} onClick={() => send("toggle")}>
                            {info.playing ? <PauseIcon /> : <PlayIcon />}
                        </button>
                        <button className={cl("button")} aria-label={t("next")} title={nextTitle} onClick={() => send("next")}><NextIcon /></button>
                    </div>
                    <div className={cl("tools")}>
                        {moreButton}
                        <button className={cl("button", "hide")} aria-label={t("expandBar")} title={t("expandBar")} onClick={() => setCollapsed(false)}><ChevronUp /></button>
                    </div>
                </div>
                {sidePanel}
            </div>,
            barHost
        );

        return ReactDOM.createPortal(
            <div className={cl("strip", { anim: animations, playing: !!info.playing, themed: !!look })} style={stripStyle} ref={rootRef}>
                <div className={cl("strip-progress", { seekable: !!info.canSeek && duration > 0, dragging: drag !== null })} title={timeText} {...barHandlers}>
                    <div key={info.title} className={cl("strip-fill")} style={{ transform: `translateX(${percent - 100}%)`, "--vc-mediapanel-p": percent } as CSSProperties} />
                </div>
                {animations && spectrumBars >= 1 && <Spectrum count={Math.round(spectrumBars)} />}
                <div className={cl("strip-row")}>
                    {animations
                        ? <Disc thumb={thumb} />
                        : thumb ? <img className={cl("strip-cover")} src={thumb} alt="" /> : <div className={cl("strip-cover")} />}
                    <div key={info.title} className={cl("strip-text")}>
                        <div className={cl("strip-title")} title={info.title}>{shownTitle}</div>
                        <div className={cl("artist")} title={`${app ?? ""} · ${info.artist ?? ""}`}>
                            {animations && <Equalizer />}
                            <span className={cl("app")}>{app}</span>{info.artist ? ` · ${info.artist}` : ""}
                        </div>
                    </div>
                    <div className={cl("strip-controls")}>
                        <button className={cl("button")} aria-label={t("prev")} title={prevTitle} onClick={() => send("prev")}><PrevIcon /></button>
                        <button className={cl("button", "play")} aria-label={info.playing ? t("pause") : t("play")} onClick={() => send("toggle")}>
                            {info.playing ? <PauseIcon /> : <PlayIcon />}
                        </button>
                        <button className={cl("button")} aria-label={t("next")} title={nextTitle} onClick={() => send("next")}><NextIcon /></button>
                    </div>
                    <div className={cl("strip-lyrics")} onDoubleClick={showLyrics ? toggleSide : undefined}>
                        {showLyrics && synced
                            ? <>
                                <div
                                    key={current}
                                    className={cl("strip-now", { seekable: !!info.canSeek })}
                                    title={info.canSeek && nowTime !== undefined ? t("replayLine") : undefined}
                                    onClick={info.canSeek && nowTime !== undefined ? () => seek(nowTime) : undefined}
                                ><Marquee text={currentLine || "♪"} /></div>
                                <div className={cl("strip-next")}><Marquee text={nextLine ?? ""} /></div>
                            </>
                            : <div className={cl("strip-next")}>{hint}</div>}
                    </div>
                    <span className={cl("strip-time")}>{timeText}</span>
                    <div className={cl("tools")}>
                        {showLyrics && (
                            <button
                                className={cl("button", "small", "hide", { on: lyricsSide })}
                                aria-label={lyricsSide ? t("lyricsClose") : t("lyricsOpen")}
                                title={lyricsSide ? t("lyricsClose") : t("lyricsOpen")}
                                onClick={toggleSide}
                            ><LyricsIcon /></button>
                        )}
                        {volumeButton}
                        {moreButton}
                        <button className={cl("button", "small", "hide")} aria-label={t("collapseBar")} title={t("collapseBar")} onClick={() => setCollapsed(true)}><ChevronDown /></button>
                    </div>
                </div>
                {sidePanel}
            </div>,
            barHost
        );
    }

    if (mini && !expanded) return (
        <div className={cl("root", "mini", { anim: animations, playing: !!info.playing })} style={accentStyle} ref={rootRef}>
            <div className={cl("info")}>
                {thumb
                    ? <img className={cl("cover", "cover-mini")} src={thumb} alt="" title={t("expand")} onClick={() => setExpanded(true)} />
                    : <div className={cl("cover", "cover-mini")} onClick={() => setExpanded(true)} />}
                <div className={cl("text")}>
                    <div className={cl("title")} title={info.title}>{shownTitle}</div>
                    <div className={cl("artist")} title={info.artist}>
                        {(showLyrics && synced && currentLine) || info.artist || " "}
                    </div>
                </div>
                <button className={cl("button", "small")} aria-label={info.playing ? t("pause") : t("play")} onClick={() => send("toggle")}>
                    {info.playing ? <PauseIcon /> : <PlayIcon />}
                </button>
                <button className={cl("button", "small")} aria-label={t("next")} title={nextTitle} onClick={() => send("next")}><NextIcon /></button>
                {sideButton}
                <button className={cl("button", "small")} aria-label={t("showFull")} title={t("showFull")} onClick={() => setMini(false)}><ChevronUp /></button>
                <button className={cl("button", "small", "close")} aria-label={t("hidePlayer")} title={closeTitle} onClick={dismiss}><CloseIcon /></button>
            </div>
            <div className={cl("mini-bar")}>
                <div key={info.title} className={cl("fill")} style={{ transform: `translateX(${percent - 100}%)` }} />
            </div>
            {sidePanel}
        </div>
    );

    return (
        <div className={cl("root", { expanded, anim: animations, playing: !!info.playing })} style={accentStyle} ref={rootRef}>
            {expanded && (thumb
                ? <img className={cl("big-cover")} src={thumb} alt="" onClick={() => setExpanded(false)} />
                : <div className={cl("big-cover")} onClick={() => setExpanded(false)} />)}
            <div className={cl("info")}>
                {!expanded && (thumb
                    ? <img className={cl("cover")} src={thumb} alt="" title={t("expand")} onClick={() => setExpanded(true)} />
                    : <div className={cl("cover")} onClick={() => setExpanded(true)} />)}
                <div className={cl("text")}>
                    <div className={cl("title")} title={info.title}>{shownTitle}</div>
                    <div className={cl("artist")} title={`${app ?? ""} · ${info.artist ?? ""}`}>{animations && <Equalizer />}<span className={cl("app")}>{app}</span>{info.artist ? " · " : ""}{info.artist || " "}</div>                </div>
                {!expanded && (
                    <div className={cl("tools")}>
                        {sideButton}
                        {!barMode && <button className={cl("button", "small", "hide")} aria-label={t("toBar")} title={t("toBar")} onClick={() => setLayout("bar")}><DockBottomIcon /></button>}
                        <button className={cl("button", "small", "hide")} aria-label={t("minimize")} title={t("minimize")} onClick={() => setMini(true)}><ChevronDown /></button>
                        {moreButton}
                    </div>
                )}
                {expanded && (
                    <div className={cl("tools")}>
                        {sideButton}
                        {moreButton}
                        <button className={cl("button", "collapse")} aria-label={t("collapse")} onClick={() => setExpanded(false)}>✕</button>
                    </div>
                )}
            </div>
            <div className={cl("progress")}>
                <span>{duration > 0 ? formatDuration(position * 1000) : "--:--"}</span>
                <div className={cl("bar", { seekable: !!info.canSeek && duration > 0, dragging: drag !== null })} {...barHandlers}>
                    <div className={cl("track")}>
                        <div key={info.title} className={cl("fill")} style={{ transform: `translateX(${percent - 100}%)` }} />
                    </div>
                    {info.canSeek && duration > 0 && <div className={cl("knob")} style={{ left: `${(position / duration) * 100}%` }} />}
                </div>
                <span>{duration > 0 ? formatDuration(duration * 1000) : "--:--"}</span>
            </div>
            <div className={cl("controls")}>
                <button className={cl("button")} aria-label={t("prev")} title={prevTitle} onClick={() => send("prev")}><PrevIcon /></button>
                <button className={cl("button", "play")} aria-label={info.playing ? t("pause") : t("play")} onClick={() => send("toggle")}>
                    {info.playing ? <PauseIcon /> : <PlayIcon />}
                </button>
                <button className={cl("button")} aria-label={t("next")} title={nextTitle} onClick={() => send("next")}><NextIcon /></button>
                {volumeButton}
            </div>
            {showLyrics && (expanded
                ? !sideOn && lyricsList
                : !sideOn && <div className={cl("lyric-now")} title={t("sideClick")} onClick={toggleSide}>{!lyrics ? "" : synced ? currentLine || "♪" : t("lyricsPlainClick")}</div>
            )}
            {sidePanel}
        </div>
    );
}

const WrappedPlayer = ErrorBoundary.wrap(MediaPlayer, { noop: true });

export default definePlugin({
    name: "MediaPanel",
    description: "Shows whatever Windows is playing (Spotify, YouTube in the browser, and more) under the message box with controls, synced lyrics and a karaoke window.",
    authors: [{ name: "minh", id: 0n }],
    tags: ["Media"],
    enabledByDefault: true,
    settings,
    patches: [
        {
            find: "#{intl::USER_PROFILE_ACCOUNT_POPOUT_BUTTON_A11Y_LABEL}",
            replacement: {
                match: /(?<=\i\.jsxs?\)\()(\i|Vencord\.Plugins\.plugins\["MusicControls"\]\.PanelWrapper),\{(?=[^}]*?userTag:\i,occluded:)/,
                replace: "$self.PanelWrapper,{MediaPanelOriginal:$1,"
            }
        }
    ],

    commands: [npCommand],

    PanelWrapper({ MediaPanelOriginal, ...props }: { MediaPanelOriginal: ComponentType<Record<string, unknown>>; [key: string]: unknown; }) {
        return (
            <>
                <WrappedPlayer />
                <MediaPanelOriginal {...props} />
            </>
        );
    },

    start() {
        startPolling();
        startFeatures();
    },

    stop() {
        stopFeatures();
        stopPolling();
        Native.dispose();
    }
});
