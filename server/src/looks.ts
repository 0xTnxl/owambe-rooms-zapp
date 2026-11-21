import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decodeLook } from "@owambe/engine";
import pg from "pg";

/**
 * Players' outfits, keyed by Zend app user id. An outfit is a short code (see engine `look.ts`);
 * nothing personal. Reads never fail a round: on any error the guest gets an outfit picked from
 * their id instead.
 */
export interface LookStore {
  /** Outfit codes for these players; missing ones are left out. */
  get(ids: string[]): Promise<Record<string, string>>;
  set(id: string, look: string): Promise<void>;
}

/** Only well-formed, in-range codes are stored or served. */
export const validLook = (v: unknown): string | null => (typeof v === "string" && decodeLook(v) ? v : null);

/** A JSON file in the data folder (local dev, or a host with a disk), or memory only. */
export class FileLooks implements LookStore {
  private map = new Map<string, string>();
  private file: string | null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(dir: string | null) {
    this.file = dir ? join(dir, "looks.json") : null;
    if (!this.file) return;
    try {
      for (const [k, v] of Object.entries(JSON.parse(readFileSync(this.file, "utf8")) as Record<string, string>)) {
        if (validLook(v)) this.map.set(k, v);
      }
    } catch {
      // No file yet.
    }
  }

  async get(ids: string[]) {
    const out: Record<string, string> = {};
    for (const id of ids) {
      const v = this.map.get(id);
      if (v) out[id] = v;
    }
    return out;
  }

  async set(id: string, look: string) {
    this.map.set(id, look);
    if (!this.file || this.timer) return;
    // Writes are batched: a burst of outfit changes is one write.
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        const tmp = `${this.file}.tmp`;
        writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.map)));
        renameSync(tmp, this.file!);
      } catch (e) {
        console.error(JSON.stringify({ at: "looks_save_failed", error: String(e) }));
      }
    }, 1000);
    this.timer.unref?.();
  }
}

/**
 * The table, created on first use (idempotent). Row level security is on with no policies, so
 * Supabase's public API keys can't read or write it; only this server's database login can.
 */
export const LOOKS_SCHEMA = `
create table if not exists public.owambe_looks (
  player     text primary key check (char_length(player) between 1 and 64),
  look       text not null check (look ~ '^[12][0-9a-z]{9,10}$'),
  updated_at timestamptz not null default now()
);
alter table public.owambe_looks enable row level security;
revoke all on table public.owambe_looks from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on table public.owambe_looks from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on table public.owambe_looks from authenticated; end if;
end $$;
`;

type Queryable = { query(text: string, params?: unknown[]): Promise<{ rows: unknown[] }> };

/**
 * Postgres (Supabase), through `DATABASE_URL`. Use the session pooler address: Supabase's direct
 * address is IPv6 only, which Render can't reach. Reads are cached for 5 minutes; the database
 * is asked once per round start at most.
 */
export class PgLooks implements LookStore {
  private db: Queryable;
  private ready: Promise<void> | null = null;
  private cache = new Map<string, { look: string | null; at: number }>();

  constructor(url: string | Queryable, private now: () => number = Date.now, ca: string | null = null) {
    if (typeof url !== "string") {
      this.db = url;
      return;
    }
    const pool = new pg.Pool({
      connectionString: url,
      max: 3,
      connectionTimeoutMillis: 4000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 4000,
      // Supabase signs with its own CA. With DATABASE_CA set (the PEM from Database settings), the
      // certificate is checked; without it the link is still encrypted, just not pinned.
      ssl: ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false },
    });
    pool.on("error", (e) => console.error(JSON.stringify({ at: "db_pool_error", error: String(e.message) })));
    this.db = pool;
  }

  /** Creates the table if needed. Retried on the next call if it fails. */
  private ensure(): Promise<void> {
    this.ready ??= this.db.query(LOOKS_SCHEMA).then(() => undefined, (e) => {
      this.ready = null;
      throw e;
    });
    return this.ready;
  }

  async get(ids: string[]) {
    const out: Record<string, string> = {};
    const need: string[] = [];
    for (const id of ids) {
      const c = this.cache.get(id);
      if (c && this.now() - c.at < 5 * 60_000) {
        if (c.look) out[id] = c.look;
      } else need.push(id);
    }
    if (!need.length) return out;
    await this.ensure();
    const { rows } = await this.db.query("select player, look from public.owambe_looks where player = any($1::text[])", [need]);
    const found = new Map((rows as { player: string; look: string }[]).map((x) => [x.player, validLook(x.look)]));
    for (const id of need) {
      const look = found.get(id) ?? null;
      this.cache.set(id, { look, at: this.now() });
      if (look) out[id] = look;
    }
    return out;
  }

  async set(id: string, look: string) {
    await this.ensure();
    await this.db.query(
      `insert into public.owambe_looks (player, look, updated_at) values ($1, $2, now())
       on conflict (player) do update set look = excluded.look, updated_at = now()`,
      [id, look],
    );
    this.cache.set(id, { look, at: this.now() });
  }
}
