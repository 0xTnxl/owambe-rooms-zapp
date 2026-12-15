import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** One human winning one round. */
export interface Win {
  round: string;
  player: string;
  name: string;
  /** The player's profile photo link, if they have one. Older saved wins don't have it. */
  avatar?: string | null;
  /** When the round finished, in milliseconds. */
  at: number;
}

export interface Standing {
  rank: number;
  player: string;
  name: string;
  avatar: string | null;
  wins: number;
  /** The player's rank title, for example "Kábíyèsí" for the King. */
  title: string;
}

export type Period = "week" | "last" | "all";

export interface Board {
  period: Period;
  /** Weekly boards only: when the week starts, when its King is crowned, when the next week starts. */
  weekStart: string | null;
  crownsAt: string | null;
  weekEnd: string | null;
  /** The top of the board (see BOARD_LIMIT). */
  standings: Standing[];
  /** The player who asked, wherever they rank, or null if they have no wins in this period. */
  you: Standing | null;
  /** How many players are on this board. */
  players: number;
  /** How many ranks, from the top, show a 3D character. */
  avatars: number;
  king: { player: string; name: string; wins: number; crowned: boolean } | null;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Lagos time is UTC+1 all year (no daylight saving). */
const UTC_OFFSET_MS = 1 * HOUR_MS;
/** A week starts at this time, on this weekday, in Lagos time (0 = Sunday, 1 = Monday). */
const WEEK_START = { day: 1, hour: 0, minute: 0 };
/** The King is crowned at this time, on this weekday, in Lagos time (6 = Saturday). */
const CROWN = { day: 6, hour: 19, minute: 37 };

const timeOfDay = (t: { hour: number; minute: number }) => t.hour * HOUR_MS + t.minute * MINUTE_MS;
/** How long after a week starts its King is crowned. */
const CROWN_AFTER_START_MS =
  ((CROWN.day - WEEK_START.day + 7) % 7) * DAY_MS + timeOfDay(CROWN) - timeOfDay(WEEK_START);

/** How many players a board sends to the page. The asking player's own row is sent separately. */
const BOARD_LIMIT = 50;

/** Only this many players at the top of a board show a 3D character; everyone else shows their profile photo. */
const AVATAR_TOP = 6;

/** Below this many players on a board, everyone under the top titles gets the entry title. */
const MIN_PLAYERS_FOR_LOWER_TITLES = 10;

/** Titles for ranks 1 to 6, in order. */
const TOP_TITLES = ["Kábíyèsí", "Ẹlẹ́nìyàn", "Ọ̀túnba", "Òsì", "Ìyálóde", "Balógun"];

/** The first rung, and the title everyone below the top titles gets on a small board. */
const ENTRY_TITLE = "Ẹ̀gbọ́n Adúgbò";

/** Titles below the top six. A player gets the first one whose share of the board they fall within. */
const LOWER_TITLES: { upTo: number; title: string }[] = [
  { upTo: 0.2, title: "Baálẹ̀" },
  { upTo: 0.35, title: "Mọ́gàjí" },
  { upTo: 0.5, title: "Aṣíwájú" },
  { upTo: 0.7, title: "Ọmọlúàbí" },
  { upTo: 1, title: ENTRY_TITLE },
];

/** The title for a rank on a board with `players` ranked players. */
export function titleFor(rank: number, players: number): string {
  const top = TOP_TITLES[rank - 1];
  if (top) return top;
  if (players < MIN_PLAYERS_FOR_LOWER_TITLES) return ENTRY_TITLE;
  const share = rank / players;
  return LOWER_TITLES.find((t) => share <= t.upTo)?.title ?? ENTRY_TITLE;
}

/** The start of the week that contains `ms`, in Lagos time. */
export function weekStartOf(ms: number): number {
  // Shift the clock to Lagos time, then read it as if it were UTC.
  const local = ms + UTC_OFFSET_MS;
  const d = new Date(local);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const daysBack = (d.getUTCDay() - WEEK_START.day + 7) % 7;
  let start = midnight - daysBack * DAY_MS + timeOfDay(WEEK_START);
  // Earlier than this week's start time on the start day? Then we are still in last week.
  if (start > local) start -= 7 * DAY_MS;
  return start - UTC_OFFSET_MS;
}

function isWin(x: unknown): x is Win {
  if (!x || typeof x !== "object") return false;
  const w = x as Record<string, unknown>;
  return typeof w.round === "string" && typeof w.player === "string" && typeof w.name === "string"
    && typeof w.at === "number" && Number.isFinite(w.at);
}

/**
 * Who won rounds, kept in memory and in `wins.jsonl` (one JSON line per win, added to the end).
 * Raw wins are stored; boards are worked out when asked, so a new kind of board needs no
 * change to what is saved.
 */
export class Leaderboard {
  private wins: Win[] = [];
  private seen = new Set<string>();
  private file: string | null;

  constructor(dir: string | null, private now: () => number = Date.now) {
    this.file = dir ? join(dir, "wins.jsonl") : null;
    if (!this.file) return;
    try {
      for (const line of readFileSync(this.file, "utf8").split("\n")) {
        if (!line.trim()) continue;
        try {
          const w: unknown = JSON.parse(line);
          if (isWin(w)) this.add(w);
        } catch {
          // Skip a damaged line.
        }
      }
    } catch {
      // No file yet.
    }
  }

  /** False if this player's win in this round was already counted. */
  private add(w: Win): boolean {
    const key = `${w.round}|${w.player}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    this.wins.push(w);
    return true;
  }

  record(w: Win): void {
    if (!this.add(w) || !this.file) return;
    // Kept in memory either way; a failed write only loses it on restart.
    try {
      appendFileSync(this.file, `${JSON.stringify(w)}\n`);
    } catch (e) {
      console.error(JSON.stringify({ at: "wins_save_failed", error: String(e) }));
    }
  }

  /** Everyone with a win between `from` (included) and `to` (excluded), ranked, with titles. */
  private standings(from: number, to: number): Standing[] {
    const byPlayer = new Map<string, { name: string; avatar: string | null; wins: number; last: number }>();
    for (const w of this.wins) {
      if (w.at < from || w.at >= to) continue;
      const p = byPlayer.get(w.player);
      if (!p) byPlayer.set(w.player, { name: w.name, avatar: w.avatar ?? null, wins: 1, last: w.at });
      else {
        p.wins += 1;
        if (w.at >= p.last) {
          // Show the player's latest name and photo.
          p.last = w.at;
          p.name = w.name;
          p.avatar = w.avatar ?? null;
        }
      }
    }
    // Most wins first. On a tie, whoever reached that many wins first ranks higher.
    const rows = [...byPlayer.entries()]
      .map(([player, p]) => ({ player, ...p }))
      .sort((a, b) => b.wins - a.wins || a.last - b.last);
    return rows.map((r, i) => ({
      rank: i + 1, player: r.player, name: r.name, avatar: r.avatar, wins: r.wins, title: titleFor(i + 1, rows.length),
    }));
  }

  /** The board for "this week", "last week" or "all time", as seen by `viewer`. */
  board(period: Period, viewer: string | null = null, at: number = this.now()): Board {
    let all: Standing[];
    let weekly: { start: number; crownsAt: number; end: number } | null = null;
    if (period === "all") {
      all = this.standings(0, Infinity);
    } else {
      const start = weekStartOf(period === "last" ? at - 7 * DAY_MS : at);
      weekly = { start, crownsAt: start + CROWN_AFTER_START_MS, end: start + 7 * DAY_MS };
      all = this.standings(start, weekly.crownsAt);
    }
    const top = all[0];
    return {
      period,
      weekStart: weekly ? new Date(weekly.start).toISOString() : null,
      crownsAt: weekly ? new Date(weekly.crownsAt).toISOString() : null,
      weekEnd: weekly ? new Date(weekly.end).toISOString() : null,
      standings: all.slice(0, BOARD_LIMIT),
      you: viewer ? (all.find((s) => s.player === viewer) ?? null) : null,
      players: all.length,
      avatars: AVATAR_TOP,
      king: top
        ? { player: top.player, name: top.name, wins: top.wins, crowned: weekly ? this.now() >= weekly.crownsAt : false }
        : null,
    };
  }
}