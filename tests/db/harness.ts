/**
 * In-process Postgres (PGlite) with the Supabase pieces our migrations rely on
 * stubbed: auth.users, auth.uid() (read from a session setting), the
 * anon/authenticated roles and storage.buckets/objects. Runs every migration
 * in order, so RLS policies can be tested for real, without Docker.
 *
 * `as(userId, fn)` runs queries as an `authenticated` user (RLS applies).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";

const MIGRATIONS = join(__dirname, "..", "..", "supabase", "migrations");

const SUPABASE_STUBS = `
create schema if not exists auth;
create schema if not exists storage;
create table auth.users (
  id uuid primary key,
  email text unique,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create or replace function auth.uid() returns uuid
  language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;
create table storage.buckets (
  id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text, name text, owner uuid
);
create or replace function storage.foldername(name text) returns text[]
  language sql immutable as $$ select string_to_array(name, '/') $$;
alter table storage.objects enable row level security;
`;

// Supabase grants table privileges to these roles by default; RLS decides rows.
const DEFAULT_GRANTS = `
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
`;

const migrationFiles = () =>
  readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();

async function runMigrations(db: PGlite, files: string[]) {
  for (const f of files) {
    try {
      await db.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
    } catch (e) {
      throw new Error(`migration ${f} failed: ${(e as Error).message}`);
    }
  }
  await db.exec(DEFAULT_GRANTS);
}

/**
 * A database with every migration applied. With `before`, stops before the
 * first migration whose file name starts with it; `migrateRest` applies the
 * remaining ones (to test a data backfill).
 */
export async function freshDb(opts: { before?: string } = {}): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  const files = migrationFiles();
  const cut = opts.before ? files.findIndex((f) => f.startsWith(opts.before!)) : -1;
  await runMigrations(db, cut < 0 ? files : files.slice(0, cut));
  return db;
}

export async function migrateRest(db: PGlite, from: string) {
  const files = migrationFiles();
  await runMigrations(db, files.slice(files.findIndex((f) => f.startsWith(from))));
}

/** Create an auth user (the signup trigger creates the profile). */
export async function createUser(db: PGlite, id: string, name = id.slice(0, 8)) {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, jsonb_build_object('display_name', $3::text))`,
    [id, `${id}@example.com`, name],
  );
}

/** Run `fn` as an authenticated user, with RLS on. Rolled back afterwards. */
export async function as<T>(
  db: PGlite,
  userId: string,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  let out!: T;
  let err: unknown;
  await db
    .transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      await tx.exec("set local role authenticated");
      try {
        out = await fn(tx);
      } catch (e) {
        err = e;
      }
      await tx.rollback();
    })
    .catch(() => undefined);
  if (err) throw err;
  return out;
}

/** Same as `as`, but the changes are kept. */
export async function asCommit<T>(
  db: PGlite,
  userId: string,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
    await tx.exec("set local role authenticated");
    return fn(tx);
  });
}

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
