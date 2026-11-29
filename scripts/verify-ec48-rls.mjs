/**
 * EC-48 — verify migration 0013 (invite codes + join_coach_by_code) against a
 * throwaway in-process Postgres (PGlite, WASM). Never touches Supabase.
 *
 * Applies 0001 + 0009 + 0011 + 0013 (0013 twice, to prove it is idempotent) on
 * top of a minimal stub of Supabase's auth schema and anon/authenticated roles,
 * then runs every check inside one transaction that is rolled back.
 *
 * Usage (PGlite is not a project dependency):
 *   npm i --no-save @electric-sql/pglite
 *   node scripts/verify-ec48-rls.mjs
 */
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
const M = new URL("../supabase/migrations", import.meta.url).pathname;
const db = new PGlite();
const run = (sql) => db.exec(sql);
await run(`
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
`);
for (const f of ["0001_init_profiles_coach_client.sql","0009_ec45_consent_invite_accept.sql","0011_ec45_lock_coach_client_identity.sql","0013_ec48_invite_codes.sql","0013_ec48_invite_codes.sql"]) {
  await run(fs.readFileSync(`${M}/${f}`, "utf8"));
}
console.log("migrations applied (0013 twice = idempotent)");
const A="00000000-0000-0000-0000-00000000000a", B="00000000-0000-0000-0000-00000000000b", C="00000000-0000-0000-0000-00000000000c";
await run(`insert into auth.users (id,email) values ('${A}','a@x'),('${B}','b@x'),('${C}','c@x');`);
const as = async (uid, sql) => {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ""]);
  await run(uid === null ? "set role anon" : "set role authenticated");
  const rows = (await db.query(sql)).rows; await run("reset role"); return rows;
};
const expectErr = async (label, uid, sql) => {
  await run("savepoint sp");
  try { await as(uid, sql); console.log("FAIL (no error):", label); process.exitCode=1; }
  catch (e) { console.log("ok  denied:", label, "—", e.message.split("\n")[0]); }
  await run("rollback to savepoint sp"); await run("reset role");
};
const eq = (label, got, want) => { const ok = JSON.stringify(got)===JSON.stringify(want); if(!ok) process.exitCode=1; console.log(ok?"ok ":"FAIL", label, ok?"":`got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };

await run("begin");
const codeA1 = (await as(A, "select public.ensure_my_invite_code() c"))[0].c;
eq("code shape", /^[0-9a-f]{20}$/.test(codeA1), true);
eq("ensure is stable", (await as(A, "select public.ensure_my_invite_code() c"))[0].c, codeA1);
eq("B joins A", (await as(B, `select public.join_coach_by_code('${codeA1}') r`))[0].r, "joined");
eq("link is invited", (await as(B, `select status from public.coach_client where coach_id='${A}' and client_id='${B}'`)).map(r=>r.status), ["invited"]);
eq("B joins again → already", (await as(B, `select public.join_coach_by_code('${codeA1}') r`))[0].r, "already");
eq("uppercase/whitespace code ok", (await as(B, `select public.join_coach_by_code('  ${codeA1.toUpperCase()} ') r`))[0].r, "already");
eq("A own code → self", (await as(A, `select public.join_coach_by_code('${codeA1}') r`))[0].r, "self");
eq("garbage → invalid", (await as(C, `select public.join_coach_by_code('nope') r`))[0].r, "invalid");
eq("null → invalid", (await as(C, `select public.join_coach_by_code(null) r`))[0].r, "invalid");
eq("unknown well-formed → invalid", (await as(C, `select public.join_coach_by_code('0123456789abcdef0123') r`))[0].r, "invalid");
// active link is not downgraded
await run(`update public.coach_client set status='active' where coach_id='${A}' and client_id='${B}'`);
eq("active stays active on re-join", [(await as(B, `select public.join_coach_by_code('${codeA1}') r`))[0].r, (await as(B, `select status from public.coach_client where coach_id='${A}' and client_id='${B}'`))[0].status], ["already","active"]);
// rotation
const codeA2 = (await as(A, "select public.rotate_my_invite_code() c"))[0].c;
eq("rotate gives new code", codeA2 !== codeA1 && /^[0-9a-f]{20}$/.test(codeA2), true);
eq("old code invalid after rotate", (await as(C, `select public.join_coach_by_code('${codeA1}') r`))[0].r, "invalid");
eq("ensure returns rotated code", (await as(A, "select public.ensure_my_invite_code() c"))[0].c, codeA2);
eq("C joins with new code", (await as(C, `select public.join_coach_by_code('${codeA2}') r`))[0].r, "joined");
eq("rotate without prior row creates one", /^[0-9a-f]{20}$/.test((await as(C, "select public.rotate_my_invite_code() c"))[0].c), true);
// RLS
eq("A sees only own code row", (await as(A, "select coach_id from public.coach_invite_codes")).map(r=>r.coach_id), [A]);
eq("B (no code) sees nothing", (await as(B, "select coach_id from public.coach_invite_codes")).length, 0);
await expectErr("authenticated INSERT own code", A, `insert into public.coach_invite_codes (coach_id, code) values ('${A}', 'aaaaaaaaaaaaaaaaaaaa')`);
await expectErr("authenticated UPDATE own code", A, `update public.coach_invite_codes set code='aaaaaaaaaaaaaaaaaaaa'`);
await expectErr("authenticated DELETE", A, `delete from public.coach_invite_codes`);
await expectErr("anon SELECT codes", null, `select * from public.coach_invite_codes`);
await expectErr("anon join_coach_by_code", null, `select public.join_coach_by_code('${codeA2}')`);
await expectErr("anon ensure_my_invite_code", null, `select public.ensure_my_invite_code()`);
await expectErr("authenticated ec48_new_invite_code (internal)", A, `select public.ec48_new_invite_code()`);
await expectErr("authenticated without uid → join", "", `select public.join_coach_by_code('${codeA2}')`);
eq("still sane after denials", (await as(B, `select public.join_coach_by_code('${codeA2}') r`))[0].r, "already");
await run("rollback");
eq("rolled back: no codes left", (await db.query("select count(*)::int n from public.coach_invite_codes")).rows[0].n, 0);
if (process.exitCode) console.log("\nSOME CHECKS FAILED"); else console.log("\nall checks passed");
