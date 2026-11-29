-- EC-27 (+ the consent part of EC-7): client first-run onboarding.
--
-- Adds:
--   1. public.consents            — versioned, insert-only consent records
--   2. public.health_declarations — versioned, insert-only signed health declarations
--   3. user_settings.birth_year   — the questionnaire's "age" (stable; age is derived)
--   4. profiles.onboarding_completed_at — set when the wizard's last step is confirmed
--
-- Texts and their version strings live in code (lib/onboarding/texts.ts); the DB
-- only records WHICH version a user accepted/signed and WHEN. The consent and
-- health-declaration texts are DRAFTS until the lawyer review (EC-5); when a final
-- text lands, the version constant is bumped in code and every user is routed
-- back through the wizard to accept the new version (old rows stay as history).
--
-- Completion rule (see lib/onboarding/steps.ts, `needsOnboarding`): a user is
-- done when profiles.onboarding_completed_at is set AND they have a `consents`
-- row for the CURRENT health_data version AND a `health_declarations` row for the
-- CURRENT declaration version. onboarding_completed_at alone is not trusted for
-- the legal parts: a user can update their own profile row (profiles_update_own),
-- so setting it by hand would only skip their own name/questionnaire/photo steps —
-- never the consent or the declaration, which are checked from these tables.
--
-- RLS reasoning
-- -------------
-- consents:
--   * SELECT: owner only. A coach does not need to see the consent record; the
--     coach's access to data is already governed by coach_client.status='active'
--     (EC-45), which is a separate, explicit consent.
--   * INSERT: owner only (user_id = auth.uid()).
--   * No UPDATE / DELETE policy → with RLS on, both are denied for every
--     non-service role. A consent record is evidence; it must not be edited or
--     removed by the client. (Withdrawing consent — EC-7 — will be a NEW row /
--     mechanism, not an edit. Account deletion still cascades via profiles FK.)
--   * accepted_at is forced to now() by a trigger so a client cannot backdate it.
-- health_declarations:
--   * SELECT: owner, OR a coach with an ACTIVE coach_client link to the owner
--     (same predicate as the EC-15 coach read policies). An 'invited' link grants
--     nothing (EC-45).
--   * INSERT: owner only. Re-signing (e.g. after going back in the wizard, or a
--     new version) inserts a new row; the latest row per version is the current one.
--   * No UPDATE / DELETE policy → insert-only, same reasoning as consents.
--   * signed_at is forced to now() by a trigger.
-- user_settings.birth_year: inherits user_settings_owner (owner-only, no coach read).
-- profiles.onboarding_completed_at: inherits profiles policies (owner read/write;
--   an active coach can read the profile row, which reveals only whether the client
--   finished onboarding — harmless).
--
-- Idempotent / re-runnable. NOT applied live by the agent — Nirit applies it.

-- ---------------------------------------------------------------------------
-- 1. consents
-- ---------------------------------------------------------------------------
create table if not exists public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  consent_type text not null check (consent_type in ('health_data')),
  version text not null check (length(btrim(version)) between 1 and 64),
  accepted_at timestamptz not null default now(),
  unique (user_id, consent_type, version)
);

create index if not exists consents_user_type_idx
  on public.consents (user_id, consent_type);

alter table public.consents enable row level security;

drop policy if exists "consents_select_own" on public.consents;
create policy "consents_select_own"
  on public.consents for select
  using (user_id = (select auth.uid()));

drop policy if exists "consents_insert_own" on public.consents;
create policy "consents_insert_own"
  on public.consents for insert
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. health_declarations
-- ---------------------------------------------------------------------------
create table if not exists public.health_declarations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  version text not null check (length(btrim(version)) between 1 and 64),
  -- { "<item key>": true | false, ... } — keys defined by the version in code.
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  -- Typed full name, given together with an explicit "I declare" checkbox.
  signature_name text not null check (length(btrim(signature_name)) between 2 and 120),
  signed_at timestamptz not null default now()
);

create index if not exists health_declarations_user_version_idx
  on public.health_declarations (user_id, version, signed_at desc);

alter table public.health_declarations enable row level security;

drop policy if exists "health_declarations_select_own" on public.health_declarations;
create policy "health_declarations_select_own"
  on public.health_declarations for select
  using (user_id = (select auth.uid()));

drop policy if exists "health_declarations_select_as_coach" on public.health_declarations;
create policy "health_declarations_select_as_coach"
  on public.health_declarations for select
  using (
    exists (
      select 1 from public.coach_client cc
      where cc.coach_id = (select auth.uid())
        and cc.client_id = public.health_declarations.user_id
        and cc.status = 'active'
    )
  );

drop policy if exists "health_declarations_insert_own" on public.health_declarations;
create policy "health_declarations_insert_own"
  on public.health_declarations for insert
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Server-set timestamps: a client cannot backdate a consent or a signature.
-- ---------------------------------------------------------------------------
create or replace function public.ec27_force_consent_time()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.accepted_at := now();
  return new;
end;
$$;

drop trigger if exists consents_force_time on public.consents;
create trigger consents_force_time
  before insert on public.consents
  for each row execute function public.ec27_force_consent_time();

create or replace function public.ec27_force_signed_time()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.signed_at := now();
  return new;
end;
$$;

drop trigger if exists health_declarations_force_time on public.health_declarations;
create trigger health_declarations_force_time
  before insert on public.health_declarations
  for each row execute function public.ec27_force_signed_time();

-- Trigger functions are not meant to be called through the REST API.
revoke execute on function public.ec27_force_consent_time() from public, anon, authenticated;
revoke execute on function public.ec27_force_signed_time() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Questionnaire: birth year (age is derived; a stored age goes stale).
-- ---------------------------------------------------------------------------
alter table public.user_settings
  add column if not exists birth_year smallint;

alter table public.user_settings
  drop constraint if exists user_settings_birth_year_check;
alter table public.user_settings
  add constraint user_settings_birth_year_check
  check (birth_year is null or birth_year between 1900 and 2100);

-- ---------------------------------------------------------------------------
-- 4. Onboarding completion marker.
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists onboarding_completed_at timestamptz;
