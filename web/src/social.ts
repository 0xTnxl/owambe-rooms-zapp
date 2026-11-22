import { DEFAULT_CONFIG, formatPlay, type PublicRound, type PublicSeat } from "@owambe/engine";
import { api, errorText } from "./api";
import type { Game } from "./game";
import { first, sheet, toast } from "./h";
import { appLink, code, share, zend } from "./zend";

/**
 * What a round does with Zend and with other people: report, mute, don't match, add friend,
 * chat, post to feed and share. Used by the 3D party and by the card screen.
 *
 * Text here can land inside Zend (a chat, the feed, a share), next to real payments, so amounts
 * use `formatPlay` ("50B in play money"), never ₦.
 */

const REPORT_REASONS = [
  { label: "Rude or mean", value: "rude" },
  { label: "Harassing me", value: "harassment" },
  { label: "Cheating", value: "cheating" },
  { label: "Spam", value: "spam" },
  { label: "Looks under age", value: "underage" },
  { label: "Something else", value: "other" },
];

export function inviteText(): string {
  return `Join my Owambe room 🎉 Everyone gets ${formatPlay(DEFAULT_CONFIG.startBag)} in play money (not real). Spend it before the music stops. Biggest bag loses.`;
}

export function resultText(r: PublicRound, me: string): string {
  const res = r.results!;
  const who = (id: string, self: string) => (id === me ? self : first(r.seats.find((s) => s.id === id)?.name ?? "Someone"));
  const loser = r.seats.find((s) => s.id === res.loserId)!;
  return `${who(res.winnerId, "I")} won Owambe Rooms 🏆 and ${who(res.loserId, "I")} lost, left holding ${formatPlay(loser.bag)} in play money (not real) 😂 Come and play.`;
}

export async function shareResult(r: PublicRound, me: string): Promise<void> {
  const out = await share(resultText(r, me), appLink());
  if (out === "copied") toast("Link copied");
  if (out === "failed") toast("Couldn't share. Try again.");
}

export async function inviteShare(room: string): Promise<void> {
  const r = await share(inviteText(), appLink({ room }));
  if (r === "copied") toast("Link copied");
  if (r === "failed") toast("Couldn't share. Tell them the code instead.");
}

/**
 * Mute, report or "don't match me". `muted` is this device's mute list for the round.
 * Resolves after the choice is handled.
 */
export async function personMenu(game: Game, s: PublicSeat, muted: Set<string>, afterRound: boolean): Promise<void> {
  const choice = await sheet(first(s.name), [
    ...(!afterRound ? [{ label: muted.has(s.id) ? "Unmute their reactions" : "Mute their reactions", value: "mute" }] : []),
    { label: "Report", value: "report", danger: true },
    { label: "Don't match me with them", value: "avoid" },
  ]);
  if (choice === "mute") {
    if (muted.has(s.id)) muted.delete(s.id);
    else muted.add(s.id);
  } else if (choice === "report") {
    const reason = await sheet(`Report ${first(s.name)}`, REPORT_REASONS);
    if (!reason) return;
    try {
      await api("POST", "/api/report", { round: game.roundId, target: s.id, reason });
      muted.add(s.id);
      toast("Thanks. We'll look into it, and you won't be matched again.");
    } catch (e) {
      toast(errorText(e));
    }
  } else if (choice === "avoid") {
    try {
      await api("POST", "/api/avoid", { round: game.roundId, target: s.id });
      toast(`You won't be matched with ${first(s.name)} again.`);
    } catch (e) {
      toast(errorText(e));
    }
  }
}

export type AddResult = "done" | "failed" | "unsupported";

/** Add someone you played with. The note becomes a line in your Zend chat with them. */
export async function addFriend(game: Game, r: PublicRound, s: PublicSeat): Promise<AddResult> {
  const me = game.me;
  const mine = r.seats.find((x) => x.id === me.id);
  const gave = mine?.gave[s.id] ?? 0;
  const where = game.state.code ? `Met in room ${game.state.code}.` : "Met in an Owambe room.";
  const extra = gave ? ` ${first(me.name)} gave ${first(s.name)} ${formatPlay(gave)} in play money.` : "";
  const note = (where + extra).length <= 80 ? where + extra : where;
  const connect = (withNote: boolean) => zend.people.connect({ appUserId: s.id, interactionId: game.roundId, ...(withNote ? { note } : {}) });
  try {
    await connect(true).catch((e) => (code(e) === "INVALID_NOTE" ? connect(false) : Promise.reject(e)));
    game.added(s.id);
    return "done";
  } catch (e) {
    const c = code(e);
    if (c === "UNKNOWN_METHOD" || c === "NOT_IN_ZEND") return "unsupported";
    if (c === "BLOCKED") toast(`You can't add ${first(s.name)}.`);
    else if (c === "CONNECT_LIMIT") toast("You've added a lot of people. Try again later.");
    else if (c !== "USER_CANCELLED") toast("That didn't go through. Try again.");
    return "failed";
  }
}

export async function chatWith(s: PublicSeat): Promise<void> {
  try {
    await zend.people.chat({ appUserId: s.id });
  } catch (e) {
    toast(code(e) === "NO_CHAT" ? `Add ${first(s.name)} first.` : "Couldn't open the chat. Find them in your Zend chats.");
  }
}

/** A result card in your Zend feed. Resolves true when posted. */
export async function postToFeed(game: Game, r: PublicRound): Promise<boolean> {
  const res = r.results!;
  const loser = r.seats.find((s) => s.id === res.loserId)!;
  const winner = r.seats.find((s) => s.id === res.winnerId);
  const funny = res.funniestIds.map((id) => first(r.seats.find((s) => s.id === id)?.name ?? "")).filter(Boolean);
  try {
    await zend.postCard({
      interactionId: game.roundId, template: "result", placement: "feed", idempotencyKey: `${game.roundId}:feed:${game.me.id}`,
      slots: {
        title: `${winner ? `${first(winner.name)} won, ` : ""}${first(loser.name)} lost Owambe Rooms`.slice(0, 80),
        subtitle: `${first(loser.name)} was left holding ${formatPlay(loser.bag)} in play money.${funny.length ? ` Funniest: ${funny.join(", ")}.` : ""}`.slice(0, 140),
        emoji: "🎉",
        buttons: [{ label: "Play Owambe", action: "open_sheet", path: "/" }],
      },
    });
    toast("Posted to your feed");
    return true;
  } catch (e) {
    const c = code(e);
    toast(c === "POSTING_NOT_ALLOWED" ? "Turn on posting for Owambe in Settings → Connected apps." : c === "CARD_LIMIT" ? "Owambe has posted enough for today." : "That didn't go through. Try again.");
    return false;
  }
}
