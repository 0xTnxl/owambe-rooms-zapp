import { errorText, getLeaderboard, type LeaderboardView } from "../api";
import type { Ctx } from "../ctx";
import { h } from "../h";

/** How often an open leaderboard asks the server for fresh standings. */
const REFRESH_MS = 15_000;

export function leaderboard(ctx: Ctx): () => void {
    const body = h("div", { class: "stack" }, h("p", { class: "status" }, "Loading…"));
    let shown = false;

    const draw = (view: LeaderboardView) => {
        shown = true;
        const king = view.king;
        const crownTime = new Date(view.crownsAt).toLocaleString();
        const over = Date.parse(view.crownsAt) <= Date.now();
        const rows = view.standings.map((s) =>
        h("li", null,
            h("b", null, `${s.rank}. ${s.name}${s.player === ctx.me?.id ? " (you)" : ""}`),
            ` · ${s.wins} ${s.wins === 1 ? "win" : "wins"}`));
        const parts: HTMLElement[] = [
        king
            ? h("p", { class: "lede" }, `👑 ${king.name} · ${king.wins} ${king.wins === 1 ? "win" : "wins"}${king.crowned ? "" : " (leading)"}`)
            : h("p", { class: "lede" }, "No King yet. Win a round to take the crown."),
        ];
        if (rows.length) parts.push(h("ol", null, ...rows));
        parts.push(h("p", { class: "fine" }, `Most round wins takes the crown. ${over ? "Crowned" : "Crowns"} ${crownTime}.`));
        body.replaceChildren(...parts);
    };

    const ctl = new AbortController();
    const load = async () => {
        try {
            draw(await getLeaderboard(ctl.signal));
        } catch (e) {
            if ((e as Error).name === "AbortError") return;
            if (!shown) body.replaceChildren(h("p", { class: "status" }, errorText(e)));
        }
    };

    ctx.root.replaceChildren(
        h("section", { class: "screen home" },
            h("header", { class: "hero" },
                h("p", { class: "kicker" }, "Owambe Rooms"),
                h("h1", { class: "title" }, h("span", null, "The King of Owambe Rooms"))),
            body,
            h("div", { class: "stack" },
                h("button", { class: "pill ghost", onclick: () => ctx.go({ kind: "home" }) }, "Back"))),
    );

    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
        clearInterval(timer);
        ctl.abort();
    };
}