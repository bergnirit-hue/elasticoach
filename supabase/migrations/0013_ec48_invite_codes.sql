-- EC-48: a coach's personal invite link (<origin>/join/<code>).
--
-- Until now a coach could only link a client who ALREADY had an account
-- (link_client_by_email). With an invite link the coach shares one URL; whoever
-- opens it and signs in gets a coach_client row with status 'invited' — never
-- 'active'. The EC-45 consent flow is unchanged: the client still has to accept
-- in /me (or onboarding) before the coach sees any health data.
--
-- Security reasoning
-- ------------------
-- * One code per coach: coach_id is the PRIMARY KEY, so "one active code" is a
--   schema invariant, not an app convention. Rotating REPLACES the code in place,
--   so the old code stops resolving immediately (there is no history table).
-- * Unguessable: 20 lowercase hex chars = 80 random bits, taken from the fully
--   random parts of a v4 UUID (gen_random_uuid is core Postgres >= 13, no
--   extension needed). The coach can NEVER choose their own code — there are no
--   INSERT/UPDATE/DELETE policies and those privileges are revoked; codes are only
--   written by the two SECURITY DEFINER functions below, which generate them.
-- * RLS: a coach can SELECT only their own row (coach_id = auth.uid()). Nobody can
--   list other coaches' codes; resolving a code happens only inside
--   join_coach_by_code, which never returns the coach_id or the code.
-- * join_coach_by_code runs as the caller's auth.uid() only, is not callable by
--   anon, and can only ever create the caller's OWN link as the CLIENT, with
--   status 'invited'. The worst a holder of a leaked link can do is appear as a
--   pending invite in that coach's list; they gain no access to anything (an
--   'invited' link grants the coach nothing, and the joiner only learns the
--   coach's display_name via the existing EC-45 profiles_select_as_client policy).
--   It never touches an existing row (ON CONFLICT DO NOTHING), so it cannot
--   downgrade an 'active' link or reactivate anything.
-- * All functions: SECURITY DEFINER with search_path = '' and fully-qualified
--   names; EXECUTE revoked from public/anon, granted to authenticated only.
--
-- Idempotent / re-runnable. NOT applied live by the agent — Nirit applies it.

-- ---------------------------------------------------------------------------
-- 1. Table: one invite code per coach.
-- ---------------------------------------------------------------------------
create table if not exists public.coach_invite_codes (
  coach_id uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique check (code ~ '^[0-9a-f]{20}$'),
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now()
);

alter table public.coach_invite_codes enable row level security;

-- Only the coach reads their own code. No write policies on purpose (see header).
drop policy if exists "coach_invite_codes_select_own" on public.coach_invite_codes;
create policy "coach_invite_codes_select_own"
  on public.coach_invite_codes for select
  using (coach_id = (select auth.uid()));

-- Defense in depth: even if a write policy were added by mistake later, the API
-- roles have no write privilege on this table.
revoke all on table public.coach_invite_codes from anon;
revoke insert, update, delete, truncate on table public.coach_invite_codes from authenticated;
grant select on table public.coach_invite_codes to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Code generator (internal). 80 random bits as 20 lowercase hex chars:
--    UUID v4 text is xxxxxxxx-xxxx-4xxx-Nxxx-xxxxxxxxxxxx; the first 8 and the
--    last 12 hex chars are fully random (the version/variant nibbles are not
--    used).
-- ---------------------------------------------------------------------------
create or replace function public.ec48_new_invite_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select substr(u, 1, 8) || substr(u, 25, 12)
  from (select pg_catalog.gen_random_uuid()::text as u) g;
$$;

revoke execute on function public.ec48_new_invite_code() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. rotate_my_invite_code(): give the caller a NEW code (creating the row if
--    needed). The previous code stops working at once. Returns the new code.
-- ---------------------------------------------------------------------------
create or replace function public.rotate_my_invite_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid := auth.uid();
  v_code text;
begin
  if v_coach is null then
    raise exception 'not authenticated';
  end if;

  -- A collision on the unique code is astronomically unlikely (80 bits), but
  -- retry a few times rather than surface an error if it ever happens.
  for i in 1..5 loop
    begin
      insert into public.coach_invite_codes (coach_id, code)
      values (v_coach, public.ec48_new_invite_code())
      on conflict (coach_id) do update
        set code = excluded.code,
            rotated_at = now()
      returning code into v_code;
      return v_code;
    exception when unique_violation then
      -- code collided with another coach's code; try a fresh one
    end;
  end loop;

  raise exception 'could not generate a unique invite code';
end;
$$;

revoke execute on function public.rotate_my_invite_code() from public, anon;
grant execute on function public.rotate_my_invite_code() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. ensure_my_invite_code(): the caller's current code, created on first use.
--    Never rotates an existing code (safe to call on every page view, and safe
--    under concurrent first calls: ON CONFLICT DO NOTHING, then re-read).
-- ---------------------------------------------------------------------------
create or replace function public.ensure_my_invite_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coach uuid := auth.uid();
  v_code text;
begin
  if v_coach is null then
    raise exception 'not authenticated';
  end if;

  select code into v_code
  from public.coach_invite_codes
  where coach_id = v_coach;

  if v_code is not null then
    return v_code;
  end if;

  for i in 1..5 loop
    begin
      insert into public.coach_invite_codes (coach_id, code)
      values (v_coach, public.ec48_new_invite_code())
      on conflict (coach_id) do nothing;

      select code into v_code
      from public.coach_invite_codes
      where coach_id = v_coach;

      if v_code is not null then
        return v_code;
      end if;
    exception when unique_violation then
      -- code collided with another coach's code; try a fresh one
    end;
  end loop;

  raise exception 'could not generate a unique invite code';
end;
$$;

revoke execute on function public.ensure_my_invite_code() from public, anon;
grant execute on function public.ensure_my_invite_code() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. join_coach_by_code(code): the caller (as CLIENT) joins the code's coach.
--    Returns 'joined' | 'already' | 'invalid' | 'self'.
--      joined  — a new 'invited' link was created (pending the client's accept)
--      already — a link with this coach already exists (invited or active);
--                left untouched
--      invalid — malformed, unknown, or rotated-away code
--      self    — the caller's own code
-- ---------------------------------------------------------------------------
create or replace function public.join_coach_by_code(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := auth.uid();
  v_code text := lower(trim(coalesce(p_code, '')));
  v_coach uuid;
begin
  if v_client is null then
    raise exception 'not authenticated';
  end if;

  if v_code !~ '^[0-9a-f]{20}$' then
    return 'invalid';
  end if;

  select coach_id into v_coach
  from public.coach_invite_codes
  where code = v_code;

  if v_coach is null then
    return 'invalid';
  end if;

  if v_coach = v_client then
    return 'self';
  end if;

  -- EC-45: born 'invited' — no coach access until the client accepts.
  insert into public.coach_client (coach_id, client_id, status)
  values (v_coach, v_client, 'invited')
  on conflict (coach_id, client_id) do nothing;

  if not found then
    return 'already';
  end if;

  return 'joined';
end;
$$;

revoke execute on function public.join_coach_by_code(text) from public, anon;
grant execute on function public.join_coach_by_code(text) to authenticated;
