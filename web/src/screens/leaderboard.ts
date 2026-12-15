import { errorText, getLeaderboard, type LeaderboardPeriod, type LeaderboardStanding, type LeaderboardView } from "../api";
import type { Ctx } from "../ctx";
import { avatar, h } from "../h";
import { loadParty } from "../lazy";
import { hasDressed, myLookCode } from "../outfit";

/** How often an open leaderboard asks the server for fresh standings. */
const REFRESH_MS = 15_000;

const TABS: { period: LeaderboardPeriod; label: string }[] = [
  { period: "week", label: "This week" },
  { period: "last", label: "Last week" },
  { period: "all", label: "All time" },
];

const winsText = (n: number) => `${n} ${n === 1 ? "win" : "wins"}`;

/** Character pictures drawn this visit, by outfit code, so a refresh never redraws them. */
const pictures = new Map<string, string>();

/** True when the phone asks apps to save data: then no 3D characters are drawn. */
const saveData = () =>
  Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);

function picture(url: string): HTMLImageElement {
  const img = document.createElement("img");
  img.className = "lb-pic";
  img.alt = "";
  img.src = url;
  return img;
}

/** A photo or initial that a character picture can replace once it has been drawn. */
interface Slot {
  el: HTMLElement;
  look: string;
}

export function leaderboard(ctx: Ctx): () => void {
  const me = ctx.me!;
  let period: LeaderboardPeriod = "week";
  let ctl = new AbortController();
  // True once real standings are on screen for this tab, so a failed refresh keeps them.
  let shown = false;
  // Places on the board where a character picture can still replace a photo or initial.
  let slots: Slot[] = [];

  const loading = () => h("p", { class: "status" }, "Loading…");
  const body = h("div", { class: "lb-body" }, loading());

  // A drawn character if we already have one, else the player's photo or initial right away.
  const face = (who: { id: string; name: string; avatar: string | null }, look: string | null): HTMLElement => {
    const drawn = look ? pictures.get(look) : undefined;
    if (drawn) return picture(drawn);
    const el = avatar(who, 44);
    if (look) slots.push({ el, look });
    return el;
  };

  // One row of the list. The crown goes before #1 only, and only the top ranks show a 3D character.
  const row = (s: LeaderboardStanding, avatars: number) =>
    h("li", { class: `lb-row${s.rank === 1 ? " king" : ""}${s.player === me.id ? " me" : ""}` },
      h("span", { class: "lb-rk" }, s.rank === 1 ? `👑 ${s.rank}` : String(s.rank)),
      face({ id: s.player, name: s.name, avatar: s.avatar }, s.rank <= avatars ? s.look : null),
      h("span", { class: "lb-who" }, h("b", null, s.player === me.id ? `You · ${s.name}` : s.name), h("small", null, s.title)),
      h("span", { class: "lb-w" }, winsText(s.wins)));

  // The gold card: where you stand, shown first. It uses your own outfit if you have dressed up.
  const mine = (you: LeaderboardStanding | null) =>
    h("div", { class: "lb-mine" },
      face(me, you?.look ?? (hasDressed() ? myLookCode() : null)),
      h("div", { class: "lb-who" },
        h("small", { class: "lb-lbl" }, "Your place"),
        h("b", null, you ? you.title : "Not on the board yet"),
        h("small", null, you ? winsText(you.wins) : "Win a round to join in")),
      you ? h("span", { class: "lb-big" }, `#${you.rank}`) : null);

  // Draws character pictures one at a time, after the board is already showing.
  const upgrade = async (todo: Slot[]) => {
    if (!todo.length || saveData()) return;
    try {
      const party = await loadParty();
      if (!party.webglOk()) return;
      for (const s of todo) {
        // One picture per turn, so the page stays smooth.
        await new Promise((resolve) => setTimeout(resolve, 0));
        // The board was redrawn or the screen closed: stop.
        if (!s.el.isConnected) return;
        let url = pictures.get(s.look);
        if (!url) {
          url = party.portrait(s.look) ?? undefined;
          if (url) pictures.set(s.look, url);
        }
        if (url) s.el.replaceWith(picture(url));
      }
    } catch {
      // Keep the photos: a character picture is only a bonus.
    }
  };

  const draw = (v: LeaderboardView) => {
    shown = true;
    slots = [];
    const parts: HTMLElement[] = [mine(v.you)];
    if (v.standings.length) parts.push(h("ol", { class: "lb-list" }, ...v.standings.map((s) => row(s, v.avatars))));
    else parts.push(h("p", { class: "status" }, v.period === "all" ? "No wins yet. Win a round to take the crown." : "No wins in this week yet."));
    const note = v.crownsAt
      ? `Most round wins takes the crown. ${Date.parse(v.crownsAt) <= Date.now() ? "Crowned" : "Crowns"} ${new Date(v.crownsAt).toLocaleString()}.`
      : "Every win since Owambe Rooms began.";
    parts.push(h("p", { class: "fine" }, note));
    body.replaceChildren(...parts);
    void upgrade(slots);
  };

  const load = async () => {
    ctl.abort();
    ctl = new AbortController();
    const asked = period;
    try {
      const v = await getLeaderboard(asked, ctl.signal);
      // Ignore an answer for a tab the player has already left.
      if (asked === period) draw(v);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      if (!shown) body.replaceChildren(h("p", { class: "status" }, errorText(e)));
    }
  };

  const tabs = TABS.map((t) => h("button", { class: "lb-tab", type: "button", onclick: () => pick(t.period) }, t.label));
  const markTabs = () => tabs.forEach((el, i) => el.classList.toggle("on", TABS[i]!.period === period));

  const pick = (p: LeaderboardPeriod) => {
    if (p === period) return;
    period = p;
    shown = false;
    markTabs();
    body.replaceChildren(loading());
    void load();
  };

  ctx.root.replaceChildren(
    h("section", { class: "screen home" },
      h("header", { class: "hero" },
        h("p", { class: "kicker" }, "Owambe Rooms"),
        h("h1", { class: "title" }, h("span", null, "Leaderboard")),
        h("p", { class: "lede" }, "Win rounds. Wear the crown.")),
      h("div", { class: "lb-tabs" }, ...tabs),
      body,
      h("div", { class: "stack" },
        h("button", { class: "pill ghost", onclick: () => ctx.go({ kind: "home" }) }, "Back"))),
  );
  markTabs();
  void load();
  const timer = setInterval(() => void load(), REFRESH_MS);
  return () => {
    clearInterval(timer);
    ctl.abort();
  };
}
