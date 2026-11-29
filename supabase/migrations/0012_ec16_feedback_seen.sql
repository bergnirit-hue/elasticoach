-- EC-16 (client side): "new" marker for coach feedback.
--
-- Adds `coach_feedback.seen_at` (null = the client has not seen it yet) and ONE
-- narrow way for the client to set it: the `mark_feedback_seen(uuid[])` RPC.
--
-- RLS reasoning
-- -------------
-- * The client has NO update policy on coach_feedback (0006 gives them SELECT
--   only), and this migration does not add one. A client UPDATE policy would let
--   the client rewrite `body` / `meal_key` / `date` too, because a WITH CHECK
--   constrains the resulting row, not which columns change (see 0011).
-- * Instead, `mark_feedback_seen` is SECURITY DEFINER and touches exactly one
--   column, on rows that satisfy `client_id = auth.uid()` — the same predicate as
--   the client's SELECT policy. A client can therefore only mark feedback about
--   themselves, only set it to now(), and never un-see or edit anything.
--   auth.uid() still resolves to the caller inside a definer function (it reads
--   the request JWT), and search_path is emptied, so every name is qualified.
-- * The coach keeps their existing UPDATE policy (body edits). A trigger guards
--   `seen_at` regardless of which path writes the row:
--     - INSERT: seen_at always starts null (a coach cannot post "already seen").
--     - UPDATE that changes `body`: seen_at resets to null, so an edited note
--       shows as "new" to the client again.
--     - UPDATE that changes only `seen_at` from a JWT that is not the row's
--       client (e.g. the coach): rejected.
--   Requests with no JWT (auth.uid() is null: migrations, service role, SQL
--   editor) are left alone for maintenance.
--
-- Idempotent / re-runnable. Apply to the live DB only after Nirit approves.

alter table public.coach_feedback
  add column if not exists seen_at timestamptz;

-- Unseen-count lookups (nav dot + "new feedback on other days" list).
create index if not exists coach_feedback_client_unseen_idx
  on public.coach_feedback (client_id, date)
  where seen_at is null;

-- ---------------------------------------------------------------------------
-- Trigger: keep seen_at honest no matter who writes the row.
-- ---------------------------------------------------------------------------
create or replace function public.coach_feedback_guard_seen()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return new; -- no JWT: maintenance / service role
  end if;

  if tg_op = 'INSERT' then
    new.seen_at := null;
    return new;
  end if;

  -- UPDATE
  if new.body is distinct from old.body then
    new.seen_at := null; -- edited feedback is "new" again
  elsif new.seen_at is distinct from old.seen_at
        and v_uid is distinct from old.client_id then
    raise exception 'only the client can mark coach feedback as seen';
  end if;
  return new;
end;
$$;

drop trigger if exists coach_feedback_guard_seen on public.coach_feedback;
create trigger coach_feedback_guard_seen
  before insert or update on public.coach_feedback
  for each row
  execute function public.coach_feedback_guard_seen();

-- ---------------------------------------------------------------------------
-- RPC: the client marks feedback about themselves as seen.
-- Only rows with client_id = auth.uid() and seen_at still null are touched;
-- ids that are not the caller's are silently ignored. Returns the row count.
-- ---------------------------------------------------------------------------
create or replace function public.mark_feedback_seen(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := auth.uid();
  v_count integer;
begin
  if v_client is null then
    raise exception 'not authenticated';
  end if;

  update public.coach_feedback
     set seen_at = now()
   where id = any (p_ids)
     and client_id = v_client
     and seen_at is null;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Callable only by authenticated users (never anon / the public role).
revoke execute on function public.mark_feedback_seen(uuid[]) from public, anon;
grant execute on function public.mark_feedback_seen(uuid[]) to authenticated;
