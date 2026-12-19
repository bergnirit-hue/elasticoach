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
 * (head requests, no rows), through RLS with the coach's own session. Rules,
 * meals and menus are counted in her program (EC-58); client links by coach.
 *
 * Returns null if any read fails, so the caller shows nothing rather than a
 * checklist built on a guess.
 */
export async function loadChecklistFacts(
  supabase: SupabaseClient,
  coachId: string,
  programId: string,
): Promise<ChecklistFacts | null> {
  const [rules, meals, menus, links] = await Promise.all([
    supabase
      .from("coach_rules")
      .select("id", { count: "exact", head: true })
      .eq("program_id", programId)
      .is("client_id", null),
    supabase
      .from("meal_library")
      .select("id", { count: "exact", head: true })
      .eq("program_id", programId),
    supabase
      .from("menu")
      .select("id", { count: "exact", head: true })
      .eq("program_id", programId)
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
