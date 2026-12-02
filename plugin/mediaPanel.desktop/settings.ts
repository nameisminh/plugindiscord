/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

import { localized, option } from "./i18n";
import { DEFAULT_PROVIDERS } from "./lyrics";
import { ProviderList } from "./providers";

export const settings = definePluginSettings({
    language: localized({
        type: OptionType.SELECT,
        description: "",
        options: [
            { label: "Tiếng Việt", value: "vi", default: true },
            { label: "English", value: "en" }
        ]
    }, "setLanguage", "setLanguageDesc"),
    layout: localized({
        type: OptionType.SELECT,
        description: "",
        options: [option("setLayoutBar", "bar", true), option("setLayoutPanel", "panel")]
    }, "setLayout", "setLayoutDesc"),
    barCollapsed: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: false
    }, "setBarCollapsed", "setBarCollapsedDesc"),
    cleanTitles: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: true
    }, "setCleanTitles", "setCleanTitlesDesc"),
    matchTheme: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: true
    }, "setMatchTheme", "setMatchThemeDesc"),
    coverColor: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: true
    }, "setCoverColor", "setCoverColorDesc"),
    animations: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: true
    }, "setAnimations", "setAnimationsDesc"),
    spectrumBars: localized({
        type: OptionType.SLIDER,
        description: "",
        markers: [0, 3, 5, 10, 20, 40],
        stickToMarkers: false,
        default: 5
    }, "setSpectrum", "setSpectrumDesc"),
    mini: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: false
    }, "setMini", "setMiniDesc"),
    showLyrics: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: true
    }, "setShowLyrics", "setShowLyricsDesc"),
    lyricsProviders: {
        type: OptionType.COMPONENT,
        default: DEFAULT_PROVIDERS,
        component: ProviderList
    },
    lyricsSide: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: false
    }, "setLyricsSide", "setLyricsSideDesc"),
    lyricsSize: localized({
        type: OptionType.SLIDER,
        description: "",
        markers: [80, 100, 120, 150],
        stickToMarkers: false,
        default: 100
    }, "setLyricsSize", "setLyricsSizeDesc"),
    lyricsAutoFit: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: true
    }, "setLyricsAutoFit", "setLyricsAutoFitDesc"),
    seekSeconds: localized({
        type: OptionType.SLIDER,
        description: "",
        markers: [5, 10, 15, 30],
        default: 10
    }, "setSeekSeconds", "setSeekSecondsDesc"),
    overlay: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: false
    }, "setOverlay", "setOverlayDesc"),
    rememberWindow: localized({
        type: OptionType.BOOLEAN,
        description: "",
        default: true
    }, "setRememberWindow", "setRememberWindowDesc")
});
