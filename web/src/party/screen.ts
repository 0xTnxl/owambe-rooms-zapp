import { formatPlayNaira as naira, type GameEvent, ITEMS, type ItemId, type PublicRound, type PublicSeat, REACTIONS } from "@owambe/engine";
import { audio } from "../audio/audio";
import { type Cue, music } from "../audio/music";
import * as sfx from "../audio/sfx";
import { api, errorText, type LobbyView } from "../api";
import type { Ctx } from "../ctx";
import type { Game } from "../game";
import { first, h, paint, sheet, toast } from "../h";
import { addFriend, chatWith, personMenu, postToFeed, shareResult } from "../social";
import { inZend } from "../zend";
import { Party } from "./party";
import { getStage, type View } from "./stage";

const secs = (ms: number) => Math.max(0, Math.ceil(ms / 1000));
const clock = (ms: number) => {
  const s = secs(ms);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const notReal = () => h("p", { class: "p-notreal" }, "₦ here is play money. It's not real.");
const SHORT: Record<ItemId, string> = { jollof: "Jollof", chain: "Chain", danfo: "Danfo", gen: "Gen", gwagon: "G-Wagon", duplex: "Duplex", yacht: "Yacht", jet: "Jet" };
const COACH_KEY = "owambe.coached";

interface Tick {
  id: number;
  at: number;
  text: string;
  mine: boolean;
}

/**
 * The round as a party. The scene is drawn by `Party`; this screen owns the controls on top of it:
 * the clock and where you stand, who you're spraying, gifts, the MC's auctions, a ticker of what
 * just happened, voting and the results.
 */
export function partyScreen(ctx: Ctx, game: Game): () => void {
  const me = game.me;
  const party = new Party(() => music.beat());
  party.gameNow = () => game.now();
  const stage = getStage();

  const root = h("section", { class: "party" });
  const tagLayer = h("div", { class: "p-tags" });
  const popLayer = h("div", { class: "p-pops", "aria-hidden": "true" });
  const hud = h("div", { class: "p-hud" });
  root.append(tagLayer, popLayer, hud);
  ctx.root.replaceChildren(root);
  document.body.classList.add("in-party");

  const tags = new Map<string, { el: HTMLButtonElement; name: HTMLElement; bag: HTMLElement; text: string }>();
  const floats = new Map<string, { el: HTMLElement; at: number }>();
  let ticks: Tick[] = [];
  let tickN = 0;
  const lastSprayNote = new Map<string, number>();
  let combo = { n: 0, at: 0 };
  let mySprays = 0;
  let myVote: string | null = null;
  let lastSecond = -1;
  let resultsShownAt = 0;
  let destroyed = false;
  let lastPhase = "";
  let reactOpen = false;
  let coached = localStorage.getItem(COACH_KEY) === "1";
  /** Online only: whose reactions this device hides, friend adds in flight, and the feed card. */
  const muted = new Set<string>();
  const friend: Record<string, "adding" | "done"> = {};
  let friendsOff = false;
  let posted = false;
  const isHuman = (id: string) => !game.practice && id !== me.id && game.state.humans.includes(id);

  const round = () => game.state.round;
  const seat = (id: string | null) => (id ? round()?.seats.find((s) => s.id === id) : undefined);
  const name = (id: string) => (id === me.id ? "You" : first(seat(id)?.name ?? "Someone"));
  const dot = (id: string) => h("i", { class: "p-dot", style: { background: party.colour(id) } });

  // ── Music follows the game ─────────────────────────────────────────────

  function cueFor(r: PublicRound | null): Cue {
    if (!r) return "lobby";
    if (r.phase === "ready") return "party";
    if (r.phase === "playing") return r.playEnd - game.now() <= 10_000 ? "countdown" : "party";
    if (r.phase === "voting") return "vote";
    return "results";
  }

  // ── Tags over heads: tap one to pick that person ──────────────────────

  function ensureTag(s: PublicSeat) {
    let t = tags.get(s.id);
    if (!t) {
      const nameEl = h("b", null);
      const bagEl = h("span", null);
      const el = h("button", { class: "p-tag", type: "button" }, nameEl, bagEl);
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.addEventListener("click", () => {
        audio.unlock();
        const r = round();
        if (!r || s.id === me.id) return;
        if (r.phase === "voting") void castVote(s.id);
        else if (r.phase === "playing") setTarget(party.target === s.id ? null : s.id);
      });
      tagLayer.append(el);
      t = { el, name: nameEl, bag: bagEl, text: "" };
      tags.set(s.id, t);
    }
    const r = round()!;
    const label = s.id === me.id ? "You" : first(s.name);
    const picked = (r.phase === "playing" && party.target === s.id) || (r.phase === "voting" && myVote === s.id);
    const coach = !coached && r.phase === "playing" && !party.target && s.id === coachTarget(r);
    const chair = r.super?.buyer === s.id;
    const text = `${label}|${s.bag}|${s.bot}|${r.lead === s.id}|${s.away}|${r.phase}|${picked}|${coach}|${chair}|${isGuarded(s.id)}`;
    if (text !== t.text) {
      t.text = text;
      t.name.textContent = `${r.lead === s.id && (r.phase === "playing" || r.phase === "ready") ? "👑 " : ""}${chair ? "🪑 " : ""}${label}${s.bot ? " · bot" : ""}`;
      t.bag.textContent = s.away ? "stepped out" : r.phase === "voting" ? (picked ? "your vote" : "tap to vote") : naira(s.bag);
      t.el.classList.toggle("lead", r.lead === s.id && r.phase === "playing");
      t.el.classList.toggle("me", s.id === me.id);
      t.el.classList.toggle("away", s.away);
      t.el.classList.toggle("picked", picked);
      t.el.classList.toggle("coach", coach);
      t.el.classList.toggle("guarded", r.phase === "playing" && isGuarded(s.id));
      t.el.style.setProperty("--c", party.colour(s.id));
      t.el.setAttribute("aria-label", s.id === me.id ? "You" : `${s.name}, ${naira(s.bag)}${picked ? ", picked" : ""}`);
      t.el.disabled = s.id === me.id || s.away;
    }
  }

  /** The tag that shows "tap here" the first time: the biggest bag that isn't you. */
  function coachTarget(r: PublicRound): string | null {
    const others = r.seats.filter((s) => s.id !== me.id && !s.away).sort((a, b) => b.bag - a.bag);
    return others[0]?.id ?? null;
  }

  function float(id: string, text: string) {
    floats.get(id)?.el.remove();
    const el = h("div", { class: "p-float" }, text);
    popLayer.append(el);
    floats.set(id, { el, at: performance.now() });
  }

  function pop(text: string, cls: string) {
    const el = h("div", { class: `p-pop ${cls}` }, text);
    popLayer.append(el);
    setTimeout(() => el.remove(), 1100);
  }

  /** One line in the ticker under the clock. Newest first, three at most, gone after 4 s. */
  function note(text: string, mine = false) {
    ticks = [{ id: ++tickN, at: performance.now(), text, mine }, ...ticks].slice(0, 3);
    schedule();
  }

  // A view that draws the party, then moves the tags to follow the guests.
  const view: View = {
    scene: party.scene,
    camera: party.camera,
    resize: (w, hh) => party.resize(w, hh),
    update(dt, t) {
      party.update(dt, t);
      const w = root.clientWidth;
      const hh = root.clientHeight;
      const anchors = party.anchors(w, hh);
      // Tags that would overlap are nudged apart, nearer guests (lower on screen) keeping their place.
      const placed: { x: number; y: number }[] = [];
      for (const a of [...anchors.values()].sort((p, q) => q.y - p.y)) {
        for (let tries = 0; tries < 4; tries++) {
          const hit = placed.find((p) => Math.abs(p.x - a.x) < 84 && Math.abs(p.y - a.y) < 38);
          if (!hit) break;
          a.y = hit.y - 40;
        }
        a.x = Math.max(44, Math.min(w - 44, a.x));
        placed.push(a);
      }
      for (const [id, a] of anchors) {
        const tag = tags.get(id);
        if (tag) tag.el.style.transform = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px) translate(-50%, -100%)`;
        const f = floats.get(id);
        if (f) {
          const age = (performance.now() - f.at) / 1000;
          if (age > 1.9) {
            f.el.remove();
            floats.delete(id);
          } else f.el.style.transform = `translate(${a.x.toFixed(1)}px, ${(a.y - 40 - age * 26).toFixed(1)}px) translate(-50%, -100%)`;
        }
      }
    },
  };

  // ── Actions ────────────────────────────────────────────────────────────

  /** People you can pick, in the order they stand round the room. */
  function pickable(r: PublicRound): PublicSeat[] {
    return r.seats.filter((s) => s.id !== me.id && !s.away);
  }

  const isGuarded = (id: string) => party.guarding(id);
  const guardLeft = () => secs((round()?.super?.guardUntil ?? 0) - game.now());

  /** The Chairman's Seat is flashing right now. */
  const seatOpen = (r: PublicRound) => r.phase === "playing" && r.super?.state === "open" && game.now() < r.super.closesAt;

  function buySeat() {
    const r = round();
    if (!r || !seatOpen(r)) return;
    audio.unlock();
    game.buySuper();
    navigator.vibrate?.([20, 30, 40]);
  }

  function canSpray(): string | null {
    const r = round();
    const mine = seat(me.id);
    if (!r || !mine || r.phase !== "playing") return null;
    const t = seat(party.target);
    if (!t || t.away || isGuarded(t.id)) return null;
    return t.id;
  }

  function sprayedOn(r: PublicRound, mine: PublicSeat, to: string): number {
    return mine.streakTo === to ? mine.sprayRun : 0;
  }

  function doSpray() {
    const to = canSpray();
    if (!to) {
      if (holdTimer) holdEnd();
      else if (party.target && isGuarded(party.target)) pop(`The Chairman's guards won't let you near · ${guardLeft()}s`, "hint");
      else if (round()?.phase === "playing") pop("Pick someone first", "hint");
      return;
    }
    const mine = seat(me.id)!;
    const r = round()!;
    if (sprayedOn(r, mine, to) + r.sprayAmount > r.sprayCap) {
      holdEnd();
      pop(`${name(to)} has had plenty. Pick someone else`, "hint");
      return;
    }
    game.spray(to);
    mySprays += 1;
    if (!coached) {
      coached = true;
      localStorage.setItem(COACH_KEY, "1");
    }
    navigator.vibrate?.(8);
    const now = performance.now();
    combo = now - combo.at < 900 ? { n: combo.n + 1, at: now } : { n: 1, at: now };
    pop(`−${naira(r.sprayAmount)}`, "minus");
    schedule();
  }

  function setTarget(id: string | null) {
    const s = seat(id);
    if (s && (s.away || s.id === me.id)) return;
    party.target = id;
    sfx.tap();
    navigator.vibrate?.(5);
    schedule();
  }

  /** ‹ and ›: the next person round the room. */
  function cycle(step: number) {
    const r = round();
    if (!r) return;
    const list = pickable(r);
    if (!list.length) return;
    const i = list.findIndex((s) => s.id === party.target);
    setTarget(list[(i + step + list.length) % list.length]!.id);
  }

  function gift(id: ItemId) {
    const t = canSpray();
    if (!t) return;
    audio.unlock();
    game.gift(t, id);
    navigator.vibrate?.(14);
  }

  // ── Touch on the floor: tap someone, flick up to spray ────────────────

  let anchorY = 0;
  let downX = 0;
  let downY = 0;
  let flicked = false;
  let downOn: string | null = null;
  const canvas = stage.canvas;
  const local = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top, w: b.width, h: b.height };
  };
  const onDown = (e: PointerEvent) => {
    audio.unlock();
    if (reactOpen) {
      reactOpen = false;
      schedule();
    }
    const p = local(e);
    anchorY = downY = e.clientY;
    downX = e.clientX;
    flicked = false;
    const r = round();
    downOn = party.pick(p.x, p.y, p.w, p.h, me.id);
    if (r?.phase === "playing" && downOn) setTarget(downOn);
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!e.buttons && e.pointerType === "mouse") return;
    if (round()?.phase !== "playing") return;
    if (anchorY - e.clientY > 34) {
      doSpray();
      anchorY = e.clientY;
      flicked = true;
    } else if (e.clientY - anchorY > 14) anchorY = e.clientY;
  };
  const onUp = (e: PointerEvent) => {
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY) > 12;
    if (flicked || moved) return;
    const r = round();
    const p = local(e);
    if (r?.phase === "voting") {
      const id = party.pick(p.x, p.y, p.w, p.h, me.id);
      if (id) void castVote(id);
      return;
    }
    if (r?.phase === "playing" && !downOn && game.practice) {
      const at = party.floorAt(p.x, p.y, p.w, p.h);
      if (at) party.myHome = at;
    }
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === "Space" || e.key === "ArrowUp") {
      e.preventDefault();
      doSpray();
    } else if (e.key === "ArrowLeft") cycle(-1);
    else if (e.key === "ArrowRight" || e.key === "Tab") {
      e.preventDefault();
      cycle(1);
    }
    else if (e.key === "c" || e.key === "C") buySeat();
    const n = Number(e.key);
    if (n >= 1 && n <= ITEMS.length) gift(ITEMS[n - 1]!.id);
  };
  addEventListener("keydown", onKey);

  // Holding the Spray button keeps spraying, about four a second.
  let holdTimer: ReturnType<typeof setInterval> | undefined;
  const holdStart = (e: Event) => {
    e.preventDefault();
    audio.unlock();
    doSpray();
    clearInterval(holdTimer);
    holdTimer = setInterval(doSpray, 230);
  };
  function holdEnd() {
    clearInterval(holdTimer);
    holdTimer = undefined;
  }
  addEventListener("pointerup", holdEnd);

  async function castVote(id: string) {
    const prev = myVote;
    myVote = id;
    party.voteFor = id;
    sfx.tap();
    schedule();
    if (!(await game.vote(id))) {
      myVote = prev;
      party.voteFor = prev;
    }
    schedule();
  }

  async function menu() {
    audio.unlock();
    const choice = await sheet("Party settings", [
      { label: audio.muted ? "Turn sound on" : "Turn sound off", value: "sound" },
      { label: audio.musicOn ? "Music off, keep sound effects" : "Music on", value: "music" },
      { label: game.practice ? "Leave the party" : "Leave round", value: "leave", danger: true },
    ]);
    if (choice === "sound") audio.setMuted(!audio.muted);
    else if (choice === "music") {
      audio.setMuted(false);
      audio.setMusic(!audio.musicOn);
    }
    else if (choice === "leave") leaveRound();
    schedule();
  }

  // ── HUD pieces ─────────────────────────────────────────────────────────

  /** Where you stand: the one thing that decides the round. */
  function standing(r: PublicRound, mine: PublicSeat) {
    const others = r.seats.filter((s) => s.id !== me.id);
    const top = Math.max(0, ...others.map((s) => s.bag));
    const rank = 1 + others.filter((s) => s.bag > mine.bag).length;
    if (r.lead === me.id) {
      const over = mine.bag - top;
      const next = others.find((s) => s.bag === top);
      return h("p", { class: "p-stand danger" }, h("i", null),
        h("span", null, h("b", null, "You have the biggest bag"), over > 0 && next ? ` · ${naira(over)} over ${name(next.id)}` : " · give some away"));
    }
    const low = Math.min(...others.map((s) => s.bag));
    if (mine.bag <= low) {
      return h("p", { class: "p-stand win" }, h("i", null),
        h("span", null, h("b", null, "🏆 Smallest bag. You're winning"), low > mine.bag ? ` · ${naira(low - mine.bag)} under the next` : " · tied"));
    }
    const leader = seat(r.lead);
    const gap = (leader?.bag ?? top) - mine.bag;
    const close = gap < 5e9;
    return h("p", { class: `p-stand${close ? " close" : ""}` }, h("i", null),
      h("span", null, h("b", null, close ? `Close: ${naira(gap)} under ${name(r.lead ?? "")}` : `Safe by ${naira(gap)}`),
        ` · ${rank === r.seats.length ? "smallest bag" : `${ordinal(rank)} of ${r.seats.length}`}`));
  }

  function topBar(r: PublicRound, mine: PublicSeat | undefined) {
    const now = game.now();
    const ready = r.phase === "ready";
    const left = ready ? r.playStart - now : r.playEnd - now;
    const urgent = r.phase === "playing" && left <= 10_000;
    const frac = ready ? 1 : Math.max(0, Math.min(1, left / (r.playEnd - r.playStart)));
    const live = ticks.filter((t) => performance.now() - t.at < 4000);
    return h(
      "header",
      { class: "p-top" },
      h("div", { class: "p-row-top" },
        h("div", { class: `p-clock${urgent ? " urgent" : ""}`, style: { "--f": String(frac) } },
          h("b", null, ready ? "Get ready" : clock(left)), h("i", null)),
        h("button", { class: "p-menu", "aria-label": "Party settings", onclick: menu }, audio.muted ? "🔇" : "⋯")),
      r.phase === "playing" && mine ? standing(r, mine) : null,
      r.phase === "ready" ? notReal() : null,
      h("ul", { class: "p-ticker", "aria-live": "polite" },
        live.map((t) => h("li", { class: t.mine ? "mine" : "", key: String(t.id) }, t.text))),
    );
  }

  function readyCount(r: PublicRound) {
    if (r.phase !== "ready") return null;
    const n = secs(r.playStart - game.now());
    return h("div", { class: "p-center" },
      h("p", { class: "p-big", "data-n": String(n) }, n > 0 ? String(n) : "Oya!"),
      h("p", { class: "p-sub" }, "Biggest bag when the music stops loses."));
  }

  /** The Chairman's Seat: a big gold button that drains in 2 seconds. */
  function seatFlash(r: PublicRound, mine: PublicSeat | undefined) {
    if (!seatOpen(r) || !mine) return null;
    const o = r.super!;
    const held = r.auction?.high?.seat === me.id ? r.auction.high.amount : 0;
    const can = mine.bag - held >= o.price;
    const left = Math.max(0, o.closesAt - game.now());
    return h("div", { class: "p-seat-wrap" },
      h("button", {
        class: `p-seat${can ? "" : " cant"}`, style: { "--f": String(left / 2000) }, onclick: buySeat,
        "aria-label": `The Chairman's Seat, ${naira(o.price)}. ${can ? "Tap to take it" : "Your bag can't cover it"}`,
      },
        h("span", { class: "p-seat-emoji" }, "🪑"),
        h("b", null, "The Chairman's Seat"),
        h("span", { class: "p-seat-price" }, naira(o.price)),
        h("small", null, can ? "Tap! First one gets it · nobody can spray you for 30s" : "Your bag can't cover it"),
        h("i", { class: "p-seat-bar" })));
  }

  function guardBanner(r: PublicRound) {
    const id = r.super?.buyer;
    if (!id || r.phase !== "playing" || !isGuarded(id)) return null;
    return h("p", { class: `p-guard${id === me.id ? " mine" : ""}` }, "🪑 ",
      h("b", null, id === me.id ? "You're the Chairman." : `${name(id)} is the Chairman.`),
      ` Guarded for ${guardLeft()}s`);
  }

  function finalCount(r: PublicRound) {
    const left = r.playEnd - game.now();
    if (r.phase !== "playing" || left > 5_000) return null;
    return h("div", { class: "p-center final" }, h("p", { class: "p-big" }, String(secs(left))));
  }

  function auctionBar(r: PublicRound, mine: PublicSeat) {
    const a = r.auction;
    if (!a) return null;
    const base = a.high ? a.high.amount + r.bidStep : r.minBid;
    const top = a.high?.seat === me.id;
    const big = base + 9 * r.bidStep;
    const can = (amount: number) => !top && amount <= mine.bag && amount >= base;
    const left = a.closesAt - game.now();
    return h(
      "div",
      { class: `p-auction${top ? " top" : ""}`, style: { "--f": String(Math.max(0, Math.min(1, left / 10_000))) } },
      h("div", { class: "p-auction-lot" },
        h("small", null, `🎤 The MC is selling · ${secs(left)}s`),
        h("b", null, a.lot),
        h("small", null, top ? `You're top at ${naira(a.high!.amount)}. If nobody beats you, it leaves the game.`
          : a.high ? `Top bid ${naira(a.high.amount)} · ${name(a.high.seat)}. Whatever wins leaves the game.`
          : "Whatever wins leaves the game. A quick way to shrink your bag.")),
      h("div", { class: "p-bids" },
        h("button", { class: "p-bid", disabled: !can(base), onclick: () => game.bid(base) }, `Bid ${naira(base)}`),
        h("button", { class: "p-bid", disabled: !can(big), onclick: () => game.bid(big) }, naira(big)),
        h("button", { class: "p-bid all", disabled: !can(mine.bag), onclick: () => game.bid(mine.bag) }, "All in")),
      h("i", { class: "p-auction-bar" }),
    );
  }

  /** Who you're spraying, how much of the spray limit is used, and ‹ › to switch. */
  function targetRow(r: PublicRound, mine: PublicSeat) {
    const t = seat(party.target);
    const target = t && !t.away ? t : undefined;
    const lead = r.lead && r.lead !== me.id ? seat(r.lead) : undefined;
    if (!target) {
      return h("div", { class: "p-target empty" },
        h("p", null, h("b", null, "Pick someone to spray"), h("small", null, "Tap a guest or their name")),
        lead && !lead.away
          ? h("button", { class: "p-quick", onclick: () => setTarget(lead.id) }, dot(lead.id), `👑 ${first(lead.name)}`)
          : h("button", { class: "p-quick", onclick: () => cycle(1) }, "Pick for me"));
    }
    const used = sprayedOn(r, mine, target.id);
    const frac = used / r.sprayCap;
    const guardedNow = isGuarded(target.id);
    return h("div", { class: "p-target" },
      h("button", { class: "p-step", "aria-label": "Previous person", onclick: () => cycle(-1) }, "‹"),
      h("div", { class: "p-who" },
        dot(target.id),
        h("div", null,
          h("b", null, `${r.lead === target.id ? "👑 " : ""}${first(target.name)}`, h("span", null, ` ${naira(target.bag)}`)),
          h("small", null, guardedNow ? `🪑 Chairman's guards · back in ${guardLeft()}s`
            : frac >= 1 - r.sprayAmount / r.sprayCap + 1e-9
            ? "Sprayed plenty. Pick someone else"
            : used ? `Sprayed ${naira(used)} of ${naira(r.sprayCap)} in a row` : "Flick up on the floor, or hold Spray"),
          h("i", { class: "p-meter", style: { "--f": String(Math.min(1, frac)) } }))),
      isHuman(target.id)
        ? h("button", { class: "p-step more", "aria-label": `Mute, report or avoid ${target.name}`, onclick: () => void personMenu(game, target, muted, false).then(schedule) }, "⋯")
        : null,
      h("button", { class: "p-step", "aria-label": "Next person", onclick: () => cycle(1) }, "›"));
  }

  function tray(r: PublicRound, mine: PublicSeat) {
    const t = seat(party.target);
    const target = t && !t.away && !isGuarded(t.id) ? t : undefined;
    const held = r.auction?.high?.seat === me.id ? r.auction.high.amount : 0;
    const spendable = mine.bag - held;
    const playing = r.phase === "playing";
    const sprayCapped = target && sprayedOn(r, mine, target.id) + r.sprayAmount > r.sprayCap;
    const giftCapped = target && mine.streakTo === target.id && mine.streakN >= r.cap;
    const showCombo = combo.n >= 3 && performance.now() - combo.at < 900;
    return h(
      "footer",
      { class: "p-tray" },
      playing ? targetRow(r, mine) : h("div", { class: "p-target empty" }, h("p", null, h("b", null, "Get ready…"), h("small", null, "Spray and send gifts when the music starts"))),
      h("div", { class: "p-mine" },
        h("div", null, h("b", { class: "p-bag" }, naira(mine.bag)), h("small", null, held ? `your bag · ${naira(held)} held for your bid · play money, not real` : "your bag · play money, not real")),
        showCombo ? h("span", { class: "p-combo", "data-n": String(combo.n) }, `×${combo.n}`) : null,
        h("button", { class: `p-react-open${reactOpen ? " on" : ""}`, "aria-label": "Reactions", "aria-expanded": reactOpen ? "true" : "false", onclick: () => ((reactOpen = !reactOpen), schedule()) }, "😂")),
      game.state.error ? h("p", { class: "p-hint err" }, game.state.error) : null,
      h(
        "div",
        { class: "p-actions" },
        h("button", {
          class: "p-spray", disabled: !playing || !target || Boolean(sprayCapped) || spendable < r.sprayAmount,
          onpointerdown: holdStart, onpointerup: holdEnd, onpointerleave: holdEnd, onpointercancel: holdEnd,
          "aria-label": target ? `Spray ${target.name} ${naira(r.sprayAmount)}` : "Spray",
        }, h("span", null, "💵"), h("b", null, "Spray"), h("small", null, naira(r.sprayAmount))),
        ITEMS.map((i) =>
          h("button", {
            class: "p-item", disabled: !playing || !target || Boolean(giftCapped) || i.price > spendable,
            onclick: () => gift(i.id), "aria-label": `${i.name}, ${naira(i.price)}`,
          }, h("span", null, i.emoji), h("b", null, SHORT[i.id]), h("small", null, naira(i.price))),
        ),
      ),
      reactOpen
        ? h("div", { class: "p-reacts" },
            REACTIONS.map((x) => h("button", { class: "p-react", onclick: () => (game.react(x), (reactOpen = false), schedule()) }, x)))
        : null,
    );
  }

  function voteView(r: PublicRound) {
    const others = r.seats.filter((s) => s.id !== me.id);
    const loser = seat(r.loserId);
    const humans = game.state.humans.length;
    return [
      h("header", { class: "p-top center" },
        h("div", { class: "p-row-top" }, h("span", null), h("button", { class: "p-menu", "aria-label": "Party settings", onclick: menu }, audio.muted ? "🔇" : "⋯")),
        loser ? h("p", { class: "p-kicker" }, h("i", null), `${name(loser.id)} ${loser.id === me.id ? "were" : "was"} left holding ${naira(loser.bag)}`) : null,
        h("h2", { class: "p-title" }, "Who was the funniest?"),
        h("p", { class: "p-sub" }, `Tap them · ${secs(r.voteEnd - game.now())}s${!game.practice && humans > 1 ? ` · ${r.voted.length} of ${humans} voted` : ""}`)),
      h("footer", { class: "p-tray" },
        h("div", { class: "p-chips" },
          others.map((s) => h("button", { class: `p-chip${myVote === s.id ? " on" : ""}`, onclick: () => castVote(s.id) }, dot(s.id), first(s.name)))),
        h("p", { class: "p-hint" }, myVote ? `You voted for ${name(myVote)}. You can change it until the time's up.` : "Votes stay secret until the results."),
        notReal()),
    ];
  }

  function resultsView(r: PublicRound) {
    const res = r.results;
    if (!res) return h("div", { class: "p-center" }, h("p", { class: "p-sub" }, "Counting…"));
    resultsShownAt ||= performance.now();
    if (performance.now() - resultsShownAt < 1800) return null;
    const loser = seat(res.loserId)!;
    const winner = seat(res.winnerId)!;
    const mine = seat(me.id);
    // Smallest bag first: 1st is the winner, last is the loser.
    const order = [...res.standings].sort((a, b) => a.bag - b.bag || (a.id === res.winnerId ? -1 : b.id === res.winnerId ? 1 : 0));
    const rank = 1 + order.findIndex((s) => s.id === me.id);
    const topBag = Math.max(1, ...res.standings.map((s) => s.bag));
    const humans = r.seats.filter((s) => game.state.humans.includes(s.id)).length;
    const lost = loser.id === me.id;
    const won = winner.id === me.id;
    return h(
      "div",
      { class: "p-results" },
      h("div", { class: "p-results-body" },
        h("p", { class: "p-kicker" }, h("i", null), "Results"),
        h("h2", { class: "p-title" }, won ? "You won! 🏆" : lost ? "You lost!" : `${first(winner.name)} won!`),
        h("div", { class: "p-duo" },
          h("div", { class: "win" }, h("span", null, "🏆"), h("div", null, h("small", null, "Winner · smallest bag"), h("b", null, name(winner.id)), h("small", null, `${naira(winner.bag)} left`))),
          h("div", { class: "lose" }, h("span", null, "😂"), h("div", null, h("small", null, "Loser · biggest bag"), h("b", null, name(loser.id)), h("small", null, `left holding ${naira(loser.bag)}`)))),
        mine
          ? h("div", { class: "p-stats" },
              h("div", null, h("b", null, lost ? "Last" : ordinal(rank)), h("small", null, "your place")),
              h("div", null, h("b", null, naira(mine.given)), h("small", null, "you gave away")),
              h("div", null, h("b", null, String(mySprays)), h("small", null, mySprays === 1 ? "spray" : "sprays")))
          : null,
        h("ul", { class: "p-awards" },
          res.generousId ? h("li", null, h("span", null, "💸"), h("div", null, h("b", null, name(res.generousId)), h("small", null, `Chief Spender · gave ${naira(res.generousGiven)}`))) : null,
          res.funniestIds.length ? h("li", null, h("span", null, "🤣"), h("div", null, h("b", null, res.funniestIds.map(name).join(" & ")), h("small", null, "Funniest"))) : null,
          res.chairmanId ? h("li", null, h("span", null, "🪑"), h("div", null, h("b", null, name(res.chairmanId)), h("small", null, `Chairman of the day · paid ${naira(r.super?.price ?? 0)}`))) : null,
          res.burned ? h("li", null, h("span", null, "🔨"), h("div", null, h("b", null, naira(res.burned)), h("small", null, "Gone from the game"))) : null),
        h("ol", { class: "p-standings" },
          order.map((st) => h("li", { class: `${st.id === me.id ? "you" : ""}${st.id === res.loserId ? " lost" : ""}${st.id === res.winnerId ? " won" : ""}` },
            dot(st.id),
            h("span", null, name(st.id), seat(st.id)?.bot ? h("small", null, " · bot") : null),
            h("b", null, naira(st.bag)),
            h("i", { class: "p-bar", style: { "--f": String(st.bag / topBag), background: party.colour(st.id) } })))),
        friendsBlock(r),
        notReal()),
      h("div", { class: "p-results-actions" },
        h("button", { class: "pill ink", onclick: playAgain }, "Play again"),
        h("div", { class: "p-row" },
          game.practice
            ? h("button", { class: "pill ghost", onclick: () => ctx.go({ kind: "dressup", then: { kind: "practice", me } }) }, "Dress up")
            : inZend && humans >= 2 && !posted
              ? h("button", { class: "pill ghost", onclick: async () => ((posted = await postToFeed(game, r)), schedule()) }, "Post to feed")
              : null,
          h("button", { class: "pill ghost", onclick: () => shareResult(r, me.id) }, "Share"),
          h("button", { class: "pill ghost", onclick: () => ctx.go(ctx.me ? { kind: "home" } : { kind: "landing", room: null }) }, ctx.me ? "Home" : "Done"))),
    );
  }

  /** Online: everyone else who's human, with Add friend, Add back or Chat. */
  function friendsBlock(r: PublicRound) {
    const people = r.seats.filter((s) => isHuman(s.id));
    if (!people.length) return null;
    if (friendsOff || !inZend) return h("p", { class: "fine" }, "Open Owambe in Zend to add the people you played with.");
    const mine = seat(me.id);
    const added = game.state.added;
    return h("div", { class: "p-friends" },
      h("h3", null, "Clicked with someone?"),
      people.map((s) => {
        const iAdded = friend[s.id] === "done" || added.some(([a, b]) => a === me.id && b === s.id);
        const theyAdded = added.some(([a, b]) => a === s.id && b === me.id);
        const gaveThem = mine?.gave[s.id] ?? 0;
        const gaveMe = s.gave[me.id] ?? 0;
        const line = [gaveThem && `You gave them ${naira(gaveThem)}`, gaveMe && `They gave you ${naira(gaveMe)}`].filter(Boolean).join(" · ");
        return h("div", { class: "p-friend" },
          dot(s.id),
          h("div", null, h("b", null, first(s.name)), h("small", null, theyAdded && !iAdded ? `${first(s.name)} added you!` : line || "Played with you")),
          iAdded
            ? h("button", { class: "pill ghost small", onclick: () => chatWith(s) }, "Chat")
            : h("button", {
                class: "pill ink small", disabled: friend[s.id] === "adding",
                onclick: async () => {
                  friend[s.id] = "adding";
                  schedule();
                  const out = await addFriend(game, r, s);
                  if (out === "done") friend[s.id] = "done";
                  else delete friend[s.id];
                  if (out === "unsupported") friendsOff = true;
                  schedule();
                },
              }, theyAdded ? "Add back" : "Add friend"),
          h("button", { class: "p-step more", "aria-label": `Report or avoid ${s.name}`, onclick: () => void personMenu(game, s, muted, true) }, "⋯"));
      }));
  }

  async function playAgain() {
    audio.unlock();
    if (game.practice) return ctx.go({ kind: "practice", me });
    try {
      ctx.go({ kind: "lobby", lobby: await api<LobbyView>("POST", "/api/play", { mode: "again", round: game.roundId }) });
    } catch (e) {
      // The round was forgotten (server restart): a new public game instead.
      try {
        ctx.go({ kind: "lobby", lobby: await api<LobbyView>("POST", "/api/play", { mode: "public" }) });
      } catch {
        toast(errorText(e));
      }
    }
  }

  function leaveRound() {
    game.leave();
    if (!game.practice) toast("You left. If you have the biggest bag at the end, you still lose!");
    ctx.go(ctx.me ? { kind: "home" } : { kind: "landing", room: null });
  }

  function render() {
    if (destroyed) return;
    const r = round();
    if (!r) {
      paint(hud, h("div", { class: "p-hudwrap" }, h("div", { class: "p-center" }, h("p", { class: "p-sub" }, "Joining the party…"))));
      return;
    }
    party.sync(r, me.id);
    for (const s of r.seats) ensureTag(s);
    tagLayer.classList.toggle("hide", r.phase === "results" || r.phase === "done");

    // Phase changes: music, energy, the clock ticking down.
    music.play(cueFor(r));
    if (r.phase !== lastPhase) {
      lastPhase = r.phase;
      if (r.phase === "playing") sfx.airhorn();
    }
    const left = r.playEnd - game.now();
    party.energy = r.phase === "playing" ? (left <= 10_000 ? 1.25 : 0.75 + 0.3 * (1 - left / (r.playEnd - r.playStart))) : 0.7;
    if (r.phase === "playing" && left <= 10_000) {
      const s = secs(left);
      if (s !== lastSecond) {
        if (s === 10) sfx.riser(10);
        lastSecond = s;
        if (s > 0) sfx.tick(s <= 3);
      }
    }
    if (r.phase !== "playing" && r.phase !== "ready") party.target = null;
    if (party.target && seat(party.target)?.away) party.target = null;

    const mine = seat(me.id);
    let body: (HTMLElement | null)[];
    if (r.phase === "ready" || r.phase === "playing") {
      // The MC's auction sits up top, over the canopy, so it never covers your own guest.
      body = [topBar(r, mine), guardBanner(r), mine && r.auction ? auctionBar(r, mine) : null, readyCount(r), finalCount(r), seatFlash(r, mine), mine ? tray(r, mine) : null];
    } else if (r.phase === "voting") body = voteView(r);
    else body = [resultsView(r)];
    paint(hud, h("div", { class: `p-hudwrap ${r.phase}` }, ...body));
  }

  let raf = 0;
  function schedule() {
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      render();
    });
  }

  // What happened, as ticker lines. Sprays are too many to list: only "X is spraying you", now and then.
  function narrate(e: GameEvent) {
    const r = round();
    if (!r) return;
    if (e.k === "gift") {
      const item = ITEMS.find((i) => i.id === e.item)!;
      const mine = e.to === me.id || e.from === me.id;
      if (e.item === "jollof" && !mine) return;
      note(`${name(e.from)} → ${name(e.to)} ${item.emoji} ${SHORT[e.item].toLowerCase()} · ${naira(e.amount)}`, e.to === me.id);
    } else if (e.k === "spray" && e.to === me.id) {
      const last = lastSprayNote.get(e.from) ?? 0;
      if (performance.now() - last > 3500) {
        lastSprayNote.set(e.from, performance.now());
        note(`💵 ${name(e.from)} is spraying you!`, true);
      }
    } else if (e.k === "auction") {
      if (e.state === "open") note(`🎤 The MC is selling: ${e.lot}`);
      else note(e.winner ? `🔨 ${name(e.winner)} won it. ${naira(e.amount)} gone` : "🔨 Nobody bid", e.winner === me.id);
    } else if (e.k === "super") {
      if (e.state === "open") note("🪑 The Chairman's Seat! First to tap gets it", true);
      else if (e.state === "sold" && e.buyer) note(e.buyer === me.id ? `🪑 You're the Chairman! ${naira(e.price)} gone, and nobody can spray you for 30s` : `🪑 ${name(e.buyer)} took the Chairman's Seat. ${naira(e.price)} gone`, e.buyer === me.id);
      else if (e.state === "gone") note("🪑 Nobody took the Chairman's Seat");
    } else if (e.k === "away") note(e.away ? `${name(e.seat)} stepped out` : `${name(e.seat)} is back`);
  }

  const offEvents = game.onEvents((ev) => {
    party.play(ev);
    for (const e of ev) {
      // DJ Jollof pulls the song back when the room goes wild.
      if ((e.k === "super" && e.state === "sold") || (e.k === "gift" && e.item === "jet")) music.hype("rewind");
      if (e.k === "react" && !muted.has(e.seat)) float(e.seat, e.r);
      if (e.k === "spray" && e.to === me.id) pop(`+${naira(e.amount)}`, "plus");
      if (e.k === "gift" && e.to === me.id) pop(`+${naira(e.amount)} ${ITEMS.find((i) => i.id === e.item)?.emoji ?? ""}`, "plus");
      narrate(e);
    }
  });
  music.onSong = (title) => note(`🎧 DJ Jollof plays "${title}"`);
  const unsub = game.subscribe(schedule);
  const timer = setInterval(schedule, 250);
  stage.mount(root, view);
  render();
  audio.unlock();

  return () => {
    destroyed = true;
    offEvents();
    unsub();
    clearInterval(timer);
    clearInterval(holdTimer);
    cancelAnimationFrame(raf);
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp);
    removeEventListener("keydown", onKey);
    removeEventListener("pointerup", holdEnd);
    stage.unmount(view);
    document.body.classList.remove("in-party");
    music.onSong = null;
    music.play("lobby");
    game.close();
  };
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${s}`;
}
