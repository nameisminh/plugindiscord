/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { classNameFactory } from "@utils/css";
import { useState } from "@webpack/common";

import { t, TextKey } from "./i18n";
import { DEFAULT_PROVIDERS, PROVIDERS, providerOrder, ProviderSetting, SyncKind } from "./lyrics";
import { settings } from "./settings";
import { reloadLyrics } from "./store";

const cl = classNameFactory("vc-mediapanel-prov-");

const KIND: Record<SyncKind, TextKey> = { syllable: "kindSyllable", word: "kindWord", line: "kindLine", plain: "kindPlain" };

export const providerLabel = (key: string) => {
    const p = PROVIDERS.find(p => p.key === key);
    if (!p) return "";
    return `${p.key === "local-line" ? t("providerLocal") : p.name} · ${t(KIND[p.kind])}`;
};

/** Settings list of lyrics sources: switch each on or off and move it up or down, like Better Lyrics' own list. */
export function ProviderList({ setValue }: { setValue(value: ProviderSetting[]): void; }) {
    const [list, setList] = useState(() => providerOrder(settings.store.lyricsProviders));
    const save = (next: ProviderSetting[]) => {
        setList(next);
        setValue(next);
        reloadLyrics();
    };
    const move = (i: number, by: number) => {
        const next = [...list];
        [next[i], next[i + by]] = [next[i + by], next[i]];
        save(next);
    };

    return (
        <div className={cl("root")}>
            <div className={cl("title")}>{t("setProviders")}</div>
            <div className={cl("desc")}>{t("setProvidersDesc")}</div>
            {list.map((p, i) => {
                const info = PROVIDERS.find(d => d.key === p.key)!;
                return (
                    <div key={p.key} className={cl("row", { off: !p.on })}>
                        <label className={cl("switch")}>
                            <input
                                type="checkbox"
                                checked={p.on}
                                onChange={() => save(list.map(o => o.key === p.key ? { ...o, on: !o.on } : o))}
                            />
                            <span className={cl("track")} />
                        </label>
                        <span className={cl("name")}>{info.key === "local-line" ? t("providerLocal") : info.name}</span>
                        <span className={cl("kind")}>{t(KIND[info.kind])}</span>
                        <span className={cl("spacer")} />
                        <button className={cl("move")} disabled={i === 0} aria-label={t("moveUp")} title={t("moveUp")} onClick={() => move(i, -1)}>↑</button>
                        <button className={cl("move")} disabled={i === list.length - 1} aria-label={t("moveDown")} title={t("moveDown")} onClick={() => move(i, 1)}>↓</button>
                    </div>
                );
            })}
            <button className={cl("reset")} onClick={() => save(DEFAULT_PROVIDERS.map(p => ({ ...p })))}>{t("providersReset")}</button>
        </div>
    );
}
