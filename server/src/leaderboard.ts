import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** One human winning one round. */
export interface Win {
  round: string;
  player: string;
  name: string;
  /** When the round finished, in milliseconds. */
  at: number;
}

export interface Standing {
  rank: number;
  player: string;
  name: string;
  wins: number;
}

export interface WeekBoard {
  /** When this week starts. */
  weekStart: string;
  /** When this week's King is crowned. Wins after this moment are not counted. */
  crownsAt: string;
  /** When the next week starts. */
  weekEnd: string;
  standings: Standing[];
  /** The Owambe Rooms King: the top of the week. `crowned` is true once the crowning time has passed. */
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
 * Raw wins are stored; weekly standings are worked out when asked, so a new kind of
 * board (monthly, all-time) needs no change to what is saved.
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

  /** The standings for the week containing `at` (default: this week). */
  week(at: number = this.now()): WeekBoard {
    const start = weekStartOf(at);
    const crownsAt = start + CROWN_AFTER_START_MS;
    const end = start + 7 * DAY_MS;
    const byPlayer = new Map<string, { name: string; wins: number; last: number }>();
    for (const w of this.wins) {
            if (w.at < start || w.at >= crownsAt) continue;
      const p = byPlayer.get(w.player);
      if (!p) byPlayer.set(w.player, { name: w.name, wins: 1, last: w.at });
      else {
        p.wins += 1;
        if (w.at >= p.last) {
          p.last = w.at;
          p.name = w.name;
        }
      }
    }
    // Most wins first. On a tie, whoever reached that many wins first ranks higher.
    const rows = [...byPlayer.entries()]
      .map(([player, p]) => ({ player, ...p }))
      .sort((a, b) => b.wins - a.wins || a.last - b.last);
    const standings: Standing[] = rows.map((r, i) => ({ rank: i + 1, player: r.player, name: r.name, wins: r.wins }));
    const top = standings[0];
    return {
      weekStart: new Date(start).toISOString(),
      crownsAt: new Date(crownsAt).toISOString(),
      weekEnd: new Date(end).toISOString(),
      standings,
      king: top ? { player: top.player, name: top.name, wins: top.wins, crowned: this.now() >= crownsAt } : null,
  };
  }
}