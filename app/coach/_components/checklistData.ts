import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { today } from "@/lib/date";
import type { ChecklistFacts } from "@/lib/coach-checklist";

/**
 * Cookie behind the checklist's "הסתר", one per user (keyed by id) so several
 * accounts on the same browser each keep their own choice.
 */
export const checklistHiddenCookie = (userId: string) =>
  `ec_coach_checklist_hidden_${userId}`;

/**
 * EC-49 — read the facts behind the "צעדים ראשונים" checklist. Counts only
 * (head requests, no rows), through RLS with the coach's own session: the
 * owner policies on coach_rules / meal_library / menu / coach_client already
 * limit each count to this coach; the coach_id filter is belt-and-suspenders.
 *
 * Returns null if any read fails, so the caller shows nothing rather than a
 * checklist built on a guess.
 */
export async function loadChecklistFacts(
  supabase: SupabaseClient,
  coachId: string,
): Promise<ChecklistFacts | null> {
  const [rules, meals, menus, links] = await Promise.all([
    supabase
      .from("coach_rules")
      .select("id", { count: "exact", head: true })
      .eq("coach_id", coachId)
      .is("client_id", null),
    supabase
      .from("meal_library")
      .select("id", { count: "exact", head: true })
      .eq("coach_id", coachId),
    supabase
      .from("menu")
      .select("id", { count: "exact", head: true })
      .eq("coach_id", coachId)
      .lte("publish_date", today()),
    supabase
      .from("coach_client")
      .select("id", { count: "exact", head: true })
      .eq("coach_id", coachId),
  ]);

  if (rules.error || meals.error || menus.error || links.error) return null;

  return {
    hasDefaultRules: (rules.count ?? 0) > 0,
    mealCount: meals.count ?? 0,
    publishedMenuCount: menus.count ?? 0,
    clientLinkCount: links.count ?? 0,
  };
}
