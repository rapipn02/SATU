import { mkdirSync } from "node:fs";
import { createPgDb, TYPE_PARSERS, type Db } from "./db";
import { runMigrations } from "./migrate";

/**
 * Buka database dari DATABASE_URL. `pglite:<folder>` = Postgres lokal di dalam proses (PGlite),
 * tersimpan di folder itu dan migrasi dijalankan otomatis. Untuk coba di laptop tanpa menyentuh Supabase.
 */
export async function openDb(url: string, poolMax?: number): Promise<Db> {
  if (!url.startsWith("pglite:")) return createPgDb(url, poolMax);

  const { PGlite } = await import("@electric-sql/pglite");
  const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
  const dataDir = url.slice("pglite:".length);
  mkdirSync(dataDir, { recursive: true });
  const pg = await PGlite.create({ dataDir, extensions: { pgcrypto }, parsers: TYPE_PARSERS });
  // Peran yang disediakan Supabase (dipakai di policy migrasi).
  await pg.exec(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  end $$;`);
  const database: Db = {
    query: (text, params) => pg.query(text, params as unknown[]),
    exec: (sql) => pg.exec(sql),
    tx: (fn) => pg.transaction((tx) => fn({ query: (text, params) => tx.query(text, params as unknown[]) })),
    close: () => pg.close(),
  };
  await runMigrations(database, (m) => console.log(`[db lokal] ${m}`));
  return database;
}
