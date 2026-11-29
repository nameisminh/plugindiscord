/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ApplicationCommandInputType, sendBotMessage, VencordCommand } from "@api/Commands";

import { t } from "./i18n";
import { displayTitle } from "./lyrics";
import { settings } from "./settings";
import { getState, lookup, MediaInfo } from "./store";

/** The "now listening" line used by the share button and /np. */
export function nowPlayingText(info: MediaInfo, link?: string) {
    const title = settings.store.cleanTitles ? displayTitle(info.title ?? "", info.artist) : info.title;
    return `${t("listening")} **${title}**${info.artist ? ` — ${info.artist}` : ""}${link ? `\n${link}` : ""}`;
}

/** Link for the current song: song.link when iTunes knows it, otherwise a YouTube search. */
export async function songLink(info: MediaInfo) {
    const meta = await lookup(info);
    return meta.trackId
        ? `https://song.link/i/${meta.trackId}`
        : `https://www.youtube.com/results?search_query=${encodeURIComponent(`${info.title} ${info.artist ?? ""}`.trim())}`;
}

/** /np: sends the song you are listening to, with a link, to the current channel. */
export const npCommand: VencordCommand = {
    name: "np",
    get description() { return t("npDesc"); },
    inputType: ApplicationCommandInputType.BUILT_IN,
    async execute(_, ctx) {
        const { info } = getState();
        if (!info.active || !info.title) {
            sendBotMessage(ctx.channel.id, { content: t("npNothing") });
            return;
        }
        return { content: nowPlayingText(info, await songLink(info)) };
    }
};
