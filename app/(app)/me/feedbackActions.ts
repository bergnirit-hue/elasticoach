"use server";

import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IDS = 100;

/**
 * EC-16 — the client marks coach feedback as seen.
 *
 * Goes through the `mark_feedback_seen` RPC (migration 0012), which only ever
 * sets `seen_at` on rows where client_id = auth.uid(); the client has no UPDATE
 * policy on coach_feedback. Deliberately does NOT revalidate the page: the
 * "חדש" badge stays for this view and is gone on the next one.
 */
export async function markFeedbackSeen(ids: unknown): Promise<number> {
  if (!Array.isArray(ids)) return 0;
  const clean = [
    ...new Set(ids.filter((x): x is string => typeof x === "string" && UUID_RE.test(x))),
  ].slice(0, MAX_IDS);
  if (clean.length === 0) return 0;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return 0;

  const { data, error } = await supabase.rpc("mark_feedback_seen", {
    p_ids: clean,
  });
  if (error) return 0;
  return typeof data === "number" ? data : 0;
}
