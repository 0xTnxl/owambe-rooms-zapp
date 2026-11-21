// Checks DATABASE_URL end to end: creates the outfits table if needed, writes and reads a test
// outfit under a throwaway id, then deletes it. `DATABASE_URL=… pnpm --filter @owambe/server dbcheck`
import pg from "pg";
import { PgLooks } from "../src/looks";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL");
const pool = new pg.Pool({ connectionString: url, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 8000, max: 1 });
const id = `zu_dbcheck_${Date.now()}`;
try {
  const v = await pool.query("select version(), current_user");
  console.log("connected:", (v.rows[0] as { current_user: string }).current_user, "·", String((v.rows[0] as { version: string }).version).split(" ").slice(0, 2).join(" "));
  const looks = new PgLooks(pool);
  await looks.set(id, "24101106001");
  console.log("read back:", JSON.stringify(await new PgLooks(pool).get([id])));
  const rls = await pool.query("select relrowsecurity from pg_class where oid = 'public.owambe_looks'::regclass");
  console.log("row level security on:", (rls.rows[0] as { relrowsecurity: boolean }).relrowsecurity);
} finally {
  await pool.query("delete from public.owambe_looks where player = $1", [id]).catch(() => {});
  await pool.end();
}
