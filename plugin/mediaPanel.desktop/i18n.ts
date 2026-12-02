/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Settings } from "@api/Settings";

export type Lang = "vi" | "en";

const vi = {
    // Player
    lyricsSearching: "Đang tìm lời bài hát…",
    lyricsNotFound: "Không tìm thấy lời bài hát",
    lyricsPlainOnly: "Bài này chỉ có lời không chạy theo nhạc",
    lyricsPlainClick: "Lời bài hát (không chạy theo nhạc) · bấm để xem",
    hidePlayer: "Ẩn trình phát",
    hideUntilNext: "Ẩn trình phát (hiện lại khi sang bài khác)",
    hideUntilPlay: "Ẩn trình phát (hiện lại khi bạn phát nhạc)",
    sideShow: "Hiện khung lời bên cạnh",
    sideHide: "Tắt khung lời bên cạnh",
    sideClick: "Bấm để hiện khung lời bên cạnh",
    lyricsOpen: "Mở khung lời bài hát",
    lyricsClose: "Đóng khung lời bài hát",
    play: "Phát",
    pause: "Tạm dừng",
    next: "Bài sau",
    prev: "Bài trước",
    nextYoutube: "Video này không có bài sau: tua tới cuối để YouTube tự chuyển video",
    prevYoutube: "Video này không có bài trước: quay về đầu video",
    rewind: "Lùi {n}s",
    forward: "Tới {n}s",
    replayLine: "Bấm để hát lại câu này",
    mute: "Tắt tiếng",
    unmute: "Bật tiếng",
    volume: "Âm lượng",
    volumeValue: "Âm lượng {n}",
    karaoke: "Cửa sổ lời karaoke",
    share: "Chèn bài đang nghe vào ô nhắn tin (chưa gửi)",
    toPanel: "Chuyển trình phát về khung bên trái",
    toBar: "Chuyển trình phát xuống dưới ô nhắn tin",
    expandBar: "Mở rộng thanh nhạc",
    collapseBar: "Thu thanh nhạc xuống một dòng",
    expand: "Mở rộng",
    showFull: "Hiện đầy đủ",
    minimize: "Thu nhỏ trình phát",
    collapse: "Thu gọn",
    more: "Thêm",
    offsetHint: "Lời bị lệch so với nhạc? Chỉnh ở đây, plugin nhớ cho từng bài",
    offsetLater: "Lời hiện trễ hơn 0,5s",
    offsetEarlier: "Lời hiện sớm hơn 0,5s",
    offsetReset: "Bấm để đặt lại về 0",
    offsetLabel: "Độ lệch lời",

    copyLyrics: "Chép lời bài hát",
    copiedLyrics: "Đã chép lời bài hát.",
    noLyricsToCopy: "Bài này chưa có lời để chép.",
    reloadDiscord: "Tải lại Discord (nhận bản plugin mới)",
    quickSettings: "Tuỳ chỉnh nhanh",
    languageMenu: "Ngôn ngữ / Language",
    shuffle: "Trộn bài",
    shuffleNo: "Trộn bài (trình phát này không hỗ trợ)",
    listening: "🎧 Đang nghe",
    npDesc: "Gửi bài bạn đang nghe (kèm link) vào kênh",
    npNothing: "Bạn chưa phát bài nào.",

    // Settings
    setLanguage: "Ngôn ngữ / Language",
    setLanguageDesc: "Ngôn ngữ của plugin. Đóng rồi mở lại trang cài đặt để thấy chữ mới.",
    setLayout: "Kiểu hiển thị",
    setLayoutDesc: "Nơi đặt trình phát. Thanh nằm dưới ô nhắn tin và đẩy ô nhắn tin lên; ở chỗ không có ô nhắn tin thì trình phát về khung bên trái.",
    setLayoutBar: "Thanh dưới ô nhắn tin",
    setLayoutPanel: "Khung bên trái, trên khung tài khoản",
    setBarCollapsed: "Thu gọn thanh nhạc",
    setBarCollapsedDesc: "Thu thanh dưới ô nhắn tin thành một dòng mỏng. Cũng đổi được bằng nút mũi tên trên thanh.",
    setCleanTitles: "Tên bài gọn",
    setCleanTitlesDesc: "Ẩn các chữ như \"(Official MV)\", \"(Lyrics video)\", \"| tên kênh\" và tên ca sĩ đứng trước tên bài.",
    setMatchTheme: "Theo giao diện Discord",
    setMatchThemeDesc: "Thanh nhạc lấy màu nền và viền giống ô nhắn tin, nên tự đổi theo theme bạn chọn (tối, sáng, theme màu Nitro, theme tự cài). Tắt thì dùng màu riêng của plugin.",
    setCoverColor: "Màu theo ảnh bìa",
    setCoverColorDesc: "Trình phát đổi màu theo màu nổi bật của ảnh bìa bài đang phát. Tắt thì dùng màu xanh mặc định.",
    setAnimations: "Hiệu ứng",
    setAnimationsDesc: "Đĩa than quay, sóng nhạc, nốt nhạc bay, vòng nhịp quanh nút phát và ánh sáng chạy trên thanh tiến độ khi đang phát nhạc.",
    setSpectrum: "Số vạch sóng nhạc",
    setSpectrumDesc: "Số vạch sóng nhạc ở mép dưới thanh nhạc. Kéo về 0 để tắt.",
    setMini: "Trình phát một dòng (khung bên trái)",
    setMiniDesc: "Dùng trình phát nhỏ một dòng ở khung bên trái. Cũng đổi được bằng nút mũi tên trên trình phát.",
    setShowLyrics: "Lời bài hát",
    setShowLyricsDesc: "Hiện lời bài hát chạy theo nhạc (lấy từ Unison, LRCLib hoặc tệp .lrc trên máy).",
    setProviders: "Nguồn lời bài hát",
    setProvidersDesc: "Thử theo thứ tự này, nguồn đầu tiên có lời sẽ được dùng. Tắt một nguồn để bỏ qua nó. Lời theo từng âm tiết / từng từ sẽ sáng dần theo nhạc.",
    providerLocal: "Tệp .lrc trên máy",
    kindSyllable: "theo âm tiết",
    kindWord: "theo từ",
    kindLine: "theo câu",
    kindPlain: "không chạy",
    moveUp: "Đưa lên",
    moveDown: "Đưa xuống",
    providersReset: "Về thứ tự mặc định",
    lyricsFrom: "Lời: {name}",
    setLyricsSide: "Khung lời bên cạnh",
    setLyricsSideDesc: "Hiện lời bài hát trong một khung nhỏ cạnh trình phát. Cũng bật/tắt được bằng nút lời bài hát.",
    setLyricsSize: "Cỡ chữ lời bài hát (%)",
    setLyricsSizeDesc: "Phóng to hoặc thu nhỏ chữ lời trên thanh nhạc và trong khung lời. 100 là cỡ mặc định.",
    setLyricsAutoFit: "Tự co chữ cho vừa",
    setLyricsAutoFitDesc: "Câu lời quá dài sẽ tự thu nhỏ chữ để đọc hết. Nếu vẫn không vừa thì câu mới trượt qua lại.",
    setSeekSeconds: "Số giây tua",
    setSeekSecondsDesc: "Số giây nút tua lùi / tua tới nhảy qua.",
    setOverlay: "Cửa sổ karaoke",
    setOverlayDesc: "Hiện một cửa sổ lời bài hát nổi trên mọi ứng dụng khác. Kéo để di chuyển.",
    setRememberWindow: "Nhớ kích thước cửa sổ Discord",
    setRememberWindowDesc: "Mở Discord lại đúng kích thước và vị trí lần trước, kể cả khi Discord bị tắt đột ngột hoặc vừa cập nhật."
};

export type TextKey = keyof typeof vi;

const en: Record<TextKey, string> = {
    lyricsSearching: "Looking for lyrics…",
    lyricsNotFound: "No lyrics found",
    lyricsPlainOnly: "Only unsynced lyrics for this song",
    lyricsPlainClick: "Lyrics (not synced) · click to view",
    hidePlayer: "Hide player",
    hideUntilNext: "Hide player (comes back on the next song)",
    hideUntilPlay: "Hide player (comes back when you play music)",
    sideShow: "Show lyrics beside the player",
    sideHide: "Hide the lyrics panel",
    sideClick: "Click to show the lyrics panel",
    lyricsOpen: "Open lyrics",
    lyricsClose: "Close lyrics",
    play: "Play",
    pause: "Pause",
    next: "Next",
    prev: "Previous",
    nextYoutube: "No next track here: skips to the end so YouTube plays the next video",
    prevYoutube: "No previous track here: goes back to the start",
    rewind: "Back {n}s",
    forward: "Forward {n}s",
    replayLine: "Click to replay this line",
    mute: "Mute",
    unmute: "Unmute",
    volume: "Volume",
    volumeValue: "Volume {n}",
    karaoke: "Karaoke lyrics window",
    share: "Put the current song in the message box (not sent)",
    toPanel: "Move the player to the left panel",
    toBar: "Move the player under the message box",
    expandBar: "Expand the bar",
    collapseBar: "Shrink the bar to one line",
    expand: "Expand",
    showFull: "Show the full player",
    minimize: "Shrink the player",
    collapse: "Collapse",
    more: "More",
    offsetHint: "Lyrics out of sync? Adjust them here, remembered for each song",
    offsetLater: "Show lyrics 0.5s later",
    offsetEarlier: "Show lyrics 0.5s earlier",
    offsetReset: "Click to reset to 0",
    offsetLabel: "Lyrics offset",

    copyLyrics: "Copy the lyrics",
    copiedLyrics: "Lyrics copied.",
    noLyricsToCopy: "No lyrics to copy for this song.",
    reloadDiscord: "Reload Discord (loads the new plugin build)",
    quickSettings: "Quick settings",
    languageMenu: "Language / Ngôn ngữ",
    shuffle: "Shuffle",
    shuffleNo: "Shuffle (not supported by this player)",
    listening: "🎧 Listening to",
    npDesc: "Send the song you are listening to (with a link) to the channel",
    npNothing: "Nothing is playing right now.",

    setLanguage: "Language / Ngôn ngữ",
    setLanguageDesc: "Language of the plugin. Close and reopen the settings page to see the new text.",
    setLayout: "Layout",
    setLayoutDesc: "Where the player goes. The bar sits under the message box and pushes it up; channels without a message box fall back to the left panel.",
    setLayoutBar: "Bar under the message box",
    setLayoutPanel: "Left panel, above your account",
    setBarCollapsed: "Collapsed bar",
    setBarCollapsedDesc: "Shrink the bar under the message box to one thin line. You can also switch it with the arrow button on the bar.",
    setCleanTitles: "Short song names",
    setCleanTitlesDesc: "Hide tags like \"(Official MV)\", \"(Lyrics video)\", \"| channel\" and the artist in front of the title.",
    setMatchTheme: "Follow Discord theme",
    setMatchThemeDesc: "The bar copies the background and border of the message box, so it changes with your theme (dark, light, Nitro color themes, custom themes). Off uses the plugin's own colors.",
    setCoverColor: "Color from album art",
    setCoverColorDesc: "The player takes the main color of the current album art. Off keeps the default green.",
    setAnimations: "Animations",
    setAnimationsDesc: "A spinning record, equalizer bars, floating notes, a pulse around the play button and a shine on the progress line while music plays.",
    setSpectrum: "Music bars",
    setSpectrumDesc: "How many music bars sit along the bottom of the bar. Set 0 to turn them off.",
    setMini: "One line player (left panel)",
    setMiniDesc: "Use the small one line player in the left panel. You can also switch with the arrow button on the player.",
    setShowLyrics: "Lyrics",
    setShowLyricsDesc: "Show synced lyrics (from Unison, LRCLib or .lrc files on this PC).",
    setProviders: "Lyrics sources",
    setProvidersDesc: "Tried in this order; the first source with lyrics is used. Turn one off to skip it. Syllable and word timed lyrics light up as they are sung.",
    providerLocal: "Local .lrc files",
    kindSyllable: "syllable",
    kindWord: "word",
    kindLine: "line",
    kindPlain: "plain",
    moveUp: "Move up",
    moveDown: "Move down",
    providersReset: "Reset to default order",
    lyricsFrom: "Lyrics: {name}",
    setLyricsSide: "Lyrics panel",
    setLyricsSideDesc: "Show the lyrics in a small panel beside the player. You can also switch it with the lyrics button.",
    setLyricsSize: "Lyrics text size (%)",
    setLyricsSizeDesc: "Make the lyrics bigger or smaller on the bar and in the lyrics panel. 100 is the default size.",
    setLyricsAutoFit: "Shrink long lines to fit",
    setLyricsAutoFitDesc: "A line that is too long shrinks so you can read all of it. If it still does not fit, it scrolls back and forth.",
    setSeekSeconds: "Seek seconds",
    setSeekSecondsDesc: "How many seconds the rewind and forward buttons skip.",
    setOverlay: "Karaoke window",
    setOverlayDesc: "Show a floating lyrics window that stays on top of other apps. Drag it to move it.",
    setRememberWindow: "Remember Discord's window size",
    setRememberWindowDesc: "Open Discord at the same size and place as last time, even after a crash, a forced quit or an update."
};

const STRINGS: Record<Lang, Record<TextKey, string>> = { vi, en };

/** Current plugin language; falls back to Vietnamese before the settings are loaded. */
export function lang(): Lang {
    try {
        return Settings.plugins.MediaPanel?.language === "en" ? "en" : "vi";
    } catch {
        return "vi";
    }
}

/** Translated text for `key`, with `{name}` placeholders filled from `vars`. */
export function t(key: TextKey, vars?: Record<string, string | number>) {
    const text = STRINGS[lang()][key] ?? vi[key];
    return vars ? text.replace(/\{(\w+)\}/g, (m, name) => name in vars ? String(vars[name]) : m) : text;
}

/** Makes a setting's name and description follow the chosen language (they are read each time the page renders). */
export function localized<T extends object>(def: T, name: TextKey, description: TextKey): T {
    return Object.defineProperties(def, {
        displayName: { get: () => t(name), enumerable: true, configurable: true },
        description: { get: () => t(description), enumerable: true, configurable: true }
    });
}

/** A select option whose label follows the chosen language. */
export function option<V>(label: TextKey, value: V, isDefault = false) {
    return Object.defineProperty({ value, default: isDefault } as { label: string; value: V; default: boolean; }, "label", {
        get: () => t(label), enumerable: true, configurable: true
    });
}
