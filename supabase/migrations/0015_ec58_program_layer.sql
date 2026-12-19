-- EC-58 (part 1) — program layer: business → program → enrollment.
--
-- Decision 2026-12-01: "the program is the unit of personalization". Until now
-- menus, meals, rules and the menu policy belonged to a person (coach_id), and
-- a client's menu came from her first active coach. From here:
--
--   businesses          a coaching business. Members: one or more admins and
--                       mentors (business_members).
--   programs            belong to a business. Menus, meals, rules and the menu
--                       policy belong to a program (program_id).
--   enrollments         a client in a program (invited → active → ended). A
--                       client is usually in one program; moving on to a more
--                       advanced program opens a new enrollment, and her own
--                       data (days, measures, journal) stays hers (Nirit,
--                       2026-12-19). Consent is given to the whole business.
--
-- A single coach never sees any of this: her business and default program are
-- created automatically (ensure_default_program), existing data is moved into
-- it below, and coach_client rows keep enrollments in sync (trigger), so the
-- invite / link / accept flows (EC-38, EC-45, EC-48) are unchanged.
--
-- Not here (EC-58 part 2): the admin's permission settings for mentors, and
-- moving access to client data (days, measures, feedback) from coach_client
-- to enrollments. Mentors can already be members; for now they read program
-- content and only admins write it.
--
-- coach_id stays on content rows as the author. coach_menu_policy is kept (not
-- dropped) so nothing is lost; program_menu_policy replaces it.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.business_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('admin', 'mentor')),
  -- Which clients a mentor sees. Set by an admin (EC-58 part 2 UI). Admins
  -- always see every client of the business.
  client_scope text not null default 'assigned' check (client_scope in ('all', 'assigned')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index if not exists business_members_user_idx on public.business_members (user_id);

create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  -- The program created automatically for a business; one per business.
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists programs_business_idx on public.programs (business_id);
create unique index if not exists programs_one_default_per_business
  on public.programs (business_id) where is_default;

create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  -- The mentor the client is assigned to (null = none yet).
  mentor_id uuid references public.profiles (id) on delete set null,
  status text not null default 'invited' check (status in ('invited', 'active', 'ended')),
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  unique (program_id, client_id)
);
create index if not exists enrollments_client_idx on public.enrollments (client_id, status);

-- ---------------------------------------------------------------------------
-- 2. Helpers. SECURITY DEFINER so policies can ask membership questions
--    without recursing through the RLS of the tables they read.
-- ---------------------------------------------------------------------------
create or replace function public.is_business_member(p_business uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_members
    where business_id = p_business and user_id = (select auth.uid())
  );
$$;

create or replace function public.is_business_admin(p_business uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_members
    where business_id = p_business and user_id = (select auth.uid()) and role = 'admin'
  );
$$;

create or replace function public.program_business(p_program uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select business_id from public.programs where id = p_program;
$$;

/** Any member of the program's business (admin or mentor). */
create or replace function public.is_program_member(p_program uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_business_member(public.program_business(p_program));
$$;

/** Writes to program content: admins of the program's business. */
create or replace function public.can_manage_program(p_program uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_business_admin(public.program_business(p_program));
$$;

/** The caller is actively enrolled in the program. */
create or replace function public.is_enrolled(p_program uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.enrollments
    where program_id = p_program and client_id = (select auth.uid()) and status = 'active'
  );
$$;

/** The program a meal belongs to (no RLS: avoids policy recursion). */
create or replace function public.meal_program(p_meal uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  -- plpgsql: meal_library.program_id is added further down in this file.
  return (select program_id from public.meal_library where id = p_meal);
end;
$$;

/** The caller has an enrollment (any status) in a program of the business. */
create or replace function public.is_business_client(p_business uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.enrollments e
    join public.programs p on p.id = e.program_id
    where p.business_id = p_business and e.client_id = (select auth.uid())
  );
$$;

/** The caller may see this enrollment as staff: admin, or a mentor in scope. */
create or replace function public.can_see_enrollment(p_program uuid, p_mentor uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_members bm
    where bm.business_id = public.program_business(p_program)
      and bm.user_id = (select auth.uid())
      and (bm.role = 'admin' or bm.client_scope = 'all' or p_mentor = (select auth.uid()))
  );
$$;

/**
 * The default program of a person who coaches alone: creates her business
 * (admin = her) and its default program the first time. Internal: not exposed
 * to the API; used by triggers, the backfill and ensure_my_program().
 */
create or replace function public.ensure_default_program(p_user uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid;
  v_program uuid;
  v_name text;
begin
  select p.id into v_program
  from public.business_members bm
  join public.programs p on p.business_id = bm.business_id and p.is_default
  where bm.user_id = p_user and bm.role = 'admin'
  order by bm.created_at
  limit 1;
  if v_program is not null then
    return v_program;
  end if;

  select nullif(trim(display_name), '') into v_name from public.profiles where id = p_user;
  if v_name is null or v_name like '%@%' then
    v_name := 'העסק שלי';
  end if;

  insert into public.businesses (name, created_by) values (left(v_name, 120), p_user)
  returning id into v_business;
  insert into public.business_members (business_id, user_id, role, client_scope)
  values (v_business, p_user, 'admin', 'all');
  insert into public.programs (business_id, name, is_default)
  values (v_business, 'התוכנית שלי', true)
  returning id into v_program;
  return v_program;
end;
$$;
revoke execute on function public.ensure_default_program(uuid) from public, anon, authenticated;

/** RPC for the coach area: the caller's default program (created if needed). */
create or replace function public.ensure_my_program()
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated';
  end if;
  return public.ensure_default_program((select auth.uid()));
end;
$$;
revoke execute on function public.ensure_my_program() from public, anon;
grant execute on function public.ensure_my_program() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Program content: add program_id, move existing rows to the author's
--    default program, then make it required.
-- ---------------------------------------------------------------------------
alter table public.meal_library add column if not exists program_id uuid
  references public.programs (id) on delete cascade;
alter table public.menu add column if not exists program_id uuid
  references public.programs (id) on delete cascade;
alter table public.coach_rules add column if not exists program_id uuid
  references public.programs (id) on delete cascade;
alter table public.client_menu_policy add column if not exists program_id uuid
  references public.programs (id) on delete cascade;

create table if not exists public.program_menu_policy (
  program_id uuid primary key references public.programs (id) on delete cascade,
  policy public.menu_policy not null default 'fixed',
  updated_at timestamptz not null default now()
);

-- Every person who coaches (or authored content) gets a default program.
do $$
declare
  r record;
begin
  for r in
    select coach_id as uid from public.coach_client
    union select coach_id from public.meal_library
    union select coach_id from public.menu
    union select coach_id from public.coach_rules
    union select coach_id from public.coach_menu_policy
    union select coach_id from public.client_menu_policy
  loop
    perform public.ensure_default_program(r.uid);
  end loop;
end
$$;

update public.meal_library set program_id = public.ensure_default_program(coach_id)
  where program_id is null;
update public.menu set program_id = public.ensure_default_program(coach_id)
  where program_id is null;
update public.coach_rules set program_id = public.ensure_default_program(coach_id)
  where program_id is null;
update public.client_menu_policy set program_id = public.ensure_default_program(coach_id)
  where program_id is null;
insert into public.program_menu_policy (program_id, policy, updated_at)
  select public.ensure_default_program(coach_id), policy, updated_at
  from public.coach_menu_policy
  on conflict (program_id) do nothing;

-- Enrollments mirror today's coach → client links.
insert into public.enrollments (program_id, client_id, mentor_id, status, started_at, created_at)
  select public.ensure_default_program(cc.coach_id), cc.client_id, cc.coach_id, cc.status,
         case when cc.status = 'active' then cc.created_at end, cc.created_at
  from public.coach_client cc
  on conflict (program_id, client_id) do nothing;

alter table public.meal_library alter column program_id set not null;
alter table public.menu alter column program_id set not null;
alter table public.coach_rules alter column program_id set not null;
alter table public.client_menu_policy alter column program_id set not null;

-- Uniqueness moves from the person to the program.
alter table public.meal_library drop constraint if exists meal_library_coach_id_type_text_key;
create unique index if not exists meal_library_program_type_text_uniq
  on public.meal_library (program_id, type, text);
create index if not exists meal_library_program_idx on public.meal_library (program_id, type);

alter table public.menu drop constraint if exists menu_coach_id_name_key;
create unique index if not exists menu_program_name_uniq on public.menu (program_id, name);
create index if not exists menu_program_publish_idx on public.menu (program_id, publish_date);

drop index if exists public.coach_rules_default_uniq;
drop index if exists public.coach_rules_override_uniq;
create unique index if not exists coach_rules_program_default_uniq
  on public.coach_rules (program_id) where client_id is null;
create unique index if not exists coach_rules_program_override_uniq
  on public.coach_rules (program_id, client_id) where client_id is not null;

alter table public.client_menu_policy drop constraint if exists client_menu_policy_pkey;
alter table public.client_menu_policy add primary key (program_id, client_id);

-- New rows without a program go to the author's default program, so a single
-- coach never has to pick one.
create or replace function public.default_program_id()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.program_id is null then
    new.program_id := public.ensure_default_program(new.coach_id);
  end if;
  return new;
end;
$$;
revoke execute on function public.default_program_id() from public, anon, authenticated;

drop trigger if exists meal_library_default_program on public.meal_library;
create trigger meal_library_default_program before insert on public.meal_library
  for each row execute function public.default_program_id();
drop trigger if exists menu_default_program on public.menu;
create trigger menu_default_program before insert on public.menu
  for each row execute function public.default_program_id();
drop trigger if exists coach_rules_default_program on public.coach_rules;
create trigger coach_rules_default_program before insert on public.coach_rules
  for each row execute function public.default_program_id();
drop trigger if exists client_menu_policy_default_program on public.client_menu_policy;
create trigger client_menu_policy_default_program before insert on public.client_menu_policy
  for each row execute function public.default_program_id();

-- ---------------------------------------------------------------------------
-- 4. coach_client keeps enrollments in sync (invite, accept, link, remove).
-- ---------------------------------------------------------------------------
create or replace function public.sync_enrollment_from_link()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_program uuid;
begin
  if tg_op = 'DELETE' then
    update public.enrollments e
      set status = 'ended', ended_at = now()
      from public.programs p, public.business_members bm
      where e.program_id = p.id
        and bm.business_id = p.business_id
        and bm.user_id = old.coach_id
        and e.client_id = old.client_id
        and e.mentor_id = old.coach_id
        and e.status <> 'ended';
    return old;
  end if;

  v_program := public.ensure_default_program(new.coach_id);
  insert into public.enrollments (program_id, client_id, mentor_id, status, started_at)
  values (v_program, new.client_id, new.coach_id, new.status,
          case when new.status = 'active' then now() end)
  on conflict (program_id, client_id) do update
    set status = excluded.status,
        mentor_id = coalesce(public.enrollments.mentor_id, excluded.mentor_id),
        started_at = coalesce(public.enrollments.started_at, excluded.started_at),
        ended_at = null;
  return new;
end;
$$;
revoke execute on function public.sync_enrollment_from_link() from public, anon, authenticated;

drop trigger if exists coach_client_sync_enrollment on public.coach_client;
create trigger coach_client_sync_enrollment
  after insert or update of status or delete on public.coach_client
  for each row execute function public.sync_enrollment_from_link();

-- ---------------------------------------------------------------------------
-- 5. RLS: the new tables
-- ---------------------------------------------------------------------------
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.programs enable row level security;
alter table public.enrollments enable row level security;
alter table public.program_menu_policy enable row level security;

drop policy if exists "businesses_select" on public.businesses;
create policy "businesses_select" on public.businesses for select
  using (public.is_business_member(id) or public.is_business_client(id));
drop policy if exists "businesses_update_admin" on public.businesses;
create policy "businesses_update_admin" on public.businesses for update
  using (public.is_business_admin(id)) with check (public.is_business_admin(id));

drop policy if exists "business_members_select" on public.business_members;
create policy "business_members_select" on public.business_members for select
  using (user_id = (select auth.uid()) or public.is_business_member(business_id));
drop policy if exists "business_members_admin_write" on public.business_members;
create policy "business_members_admin_write" on public.business_members for all
  using (public.is_business_admin(business_id))
  with check (public.is_business_admin(business_id));

drop policy if exists "programs_select" on public.programs;
create policy "programs_select" on public.programs for select
  using (
    public.is_business_member(business_id)
    or exists (
      select 1 from public.enrollments e
      where e.program_id = public.programs.id and e.client_id = (select auth.uid())
    )
  );
drop policy if exists "programs_admin_write" on public.programs;
create policy "programs_admin_write" on public.programs for all
  using (public.is_business_admin(business_id))
  with check (public.is_business_admin(business_id));

drop policy if exists "enrollments_select_own" on public.enrollments;
create policy "enrollments_select_own" on public.enrollments for select
  using (client_id = (select auth.uid()));
drop policy if exists "enrollments_select_staff" on public.enrollments;
create policy "enrollments_select_staff" on public.enrollments for select
  using (public.can_see_enrollment(program_id, mentor_id));
drop policy if exists "enrollments_admin_write" on public.enrollments;
create policy "enrollments_admin_write" on public.enrollments for all
  using (public.can_manage_program(program_id))
  with check (public.can_manage_program(program_id));

drop policy if exists "program_menu_policy_staff_read" on public.program_menu_policy;
create policy "program_menu_policy_staff_read" on public.program_menu_policy for select
  using (public.is_program_member(program_id) or public.is_enrolled(program_id));
drop policy if exists "program_menu_policy_admin_write" on public.program_menu_policy;
create policy "program_menu_policy_admin_write" on public.program_menu_policy for all
  using (public.can_manage_program(program_id))
  with check (public.can_manage_program(program_id));

-- ---------------------------------------------------------------------------
-- 6. RLS: program content. Replaces the coach_id / coach_client policies.
-- ---------------------------------------------------------------------------

-- meal_library
drop policy if exists "meal_library_owner" on public.meal_library;
drop policy if exists "meal_library_client_read_published" on public.meal_library;
create policy "meal_library_staff_read" on public.meal_library for select
  using (public.is_program_member(program_id));
create policy "meal_library_admin_write" on public.meal_library for all
  using (public.can_manage_program(program_id))
  with check (coach_id = (select auth.uid()) and public.can_manage_program(program_id));
create policy "meal_library_client_read_published" on public.meal_library for select
  using (
    public.is_enrolled(program_id)
    and exists (
      select 1 from public.menu_meal mm
      join public.menu m on m.id = mm.menu_id
      where mm.meal_id = public.meal_library.id
        and m.program_id = public.meal_library.program_id
        and m.publish_date <= current_date
        and (m.client_id is null or m.client_id = (select auth.uid()))
    )
  );

-- menu
drop policy if exists "menu_owner" on public.menu;
drop policy if exists "menu_client_read_published" on public.menu;
drop policy if exists "menu_single_client_owner_check" on public.menu;
create policy "menu_staff_read" on public.menu for select
  using (public.is_program_member(program_id));
create policy "menu_admin_write" on public.menu for all
  using (public.can_manage_program(program_id))
  with check (coach_id = (select auth.uid()) and public.can_manage_program(program_id));
-- A single-client menu may only target a client enrolled in the same program.
create policy "menu_single_client_in_program" on public.menu as restrictive for all
  using (true)
  with check (
    client_id is null
    or exists (
      select 1 from public.enrollments e
      where e.program_id = public.menu.program_id
        and e.client_id = public.menu.client_id
        and e.status = 'active'
    )
  );
create policy "menu_client_read_published" on public.menu for select
  using (
    publish_date <= current_date
    and (client_id is null or client_id = (select auth.uid()))
    and public.is_enrolled(program_id)
  );

-- menu_meal
drop policy if exists "menu_meal_owner" on public.menu_meal;
drop policy if exists "menu_meal_client_read_published" on public.menu_meal;
create policy "menu_meal_staff_read" on public.menu_meal for select
  using (
    exists (
      select 1 from public.menu m
      where m.id = public.menu_meal.menu_id and public.is_program_member(m.program_id)
    )
  );
create policy "menu_meal_admin_write" on public.menu_meal for all
  using (
    exists (
      select 1 from public.menu m
      where m.id = public.menu_meal.menu_id and public.can_manage_program(m.program_id)
    )
  )
  with check (
    -- The menu and the meal must be in the same program.
    exists (
      select 1 from public.menu m
      where m.id = public.menu_meal.menu_id
        and public.meal_program(public.menu_meal.meal_id) = m.program_id
        and public.can_manage_program(m.program_id)
    )
  );
create policy "menu_meal_client_read_published" on public.menu_meal for select
  using (
    exists (
      select 1 from public.menu m
      where m.id = public.menu_meal.menu_id
        and m.publish_date <= current_date
        and (m.client_id is null or m.client_id = (select auth.uid()))
        and public.is_enrolled(m.program_id)
    )
  );

-- coach_rules: the program default (client_id null) or a per-client override.
drop policy if exists "coach_rules_select_as_coach" on public.coach_rules;
drop policy if exists "coach_rules_select_as_client" on public.coach_rules;
drop policy if exists "coach_rules_insert_as_coach" on public.coach_rules;
drop policy if exists "coach_rules_update_as_coach" on public.coach_rules;
drop policy if exists "coach_rules_delete_as_coach" on public.coach_rules;
create policy "coach_rules_staff_read" on public.coach_rules for select
  using (public.is_program_member(program_id));
create policy "coach_rules_client_read" on public.coach_rules for select
  using (
    (client_id is null or client_id = (select auth.uid()))
    and public.is_enrolled(program_id)
  );
create policy "coach_rules_admin_write" on public.coach_rules for all
  using (public.can_manage_program(program_id))
  with check (
    coach_id = (select auth.uid())
    and public.can_manage_program(program_id)
    and (
      client_id is null
      or exists (
        select 1 from public.enrollments e
        where e.program_id = public.coach_rules.program_id
          and e.client_id = public.coach_rules.client_id
      )
    )
  );

-- client_menu_policy: a per-client override inside a program.
drop policy if exists "client_menu_policy_owner" on public.client_menu_policy;
drop policy if exists "client_menu_policy_client_read" on public.client_menu_policy;
create policy "client_menu_policy_staff_read" on public.client_menu_policy for select
  using (public.is_program_member(program_id));
create policy "client_menu_policy_client_read" on public.client_menu_policy for select
  using (client_id = (select auth.uid()) and public.is_enrolled(program_id));
create policy "client_menu_policy_admin_write" on public.client_menu_policy for all
  using (public.can_manage_program(program_id))
  with check (
    coach_id = (select auth.uid())
    and public.can_manage_program(program_id)
    and exists (
      select 1 from public.enrollments e
      where e.program_id = public.client_menu_policy.program_id
        and e.client_id = public.client_menu_policy.client_id
    )
  );

-- Grants (Supabase grants table privileges to authenticated by default; be
-- explicit for the new tables).
grant select, insert, update, delete on public.businesses, public.business_members,
  public.programs, public.enrollments, public.program_menu_policy to authenticated;
