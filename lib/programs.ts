import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * EC-58 — the program the coach area works on. A coach who coaches alone has
 * one default program, created on first use (ensure_my_program, migration
 * 0015), so she never has to pick one. Menus, meals, rules and the menu
 * policy are read and written by program, not by person.
 */
export async function myProgramId(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase.rpc("ensure_my_program");
  if (error || typeof data !== "string") {
    throw new Error(`ensure_my_program failed: ${error?.message ?? "no program"}`);
  }
  return data;
}

/**
 * The program that decides a client's menu: her active enrollment (the most
 * recently started one, if there are several). Null when she has none.
 */
export async function activeProgramOf(
  supabase: SupabaseClient,
  clientId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("enrollments")
    .select("program_id, started_at, created_at")
    .eq("client_id", clientId)
    .eq("status", "active");
  return pickActiveProgram((data ?? []) as EnrollmentRow[]);
}

export interface EnrollmentRow {
  program_id: string;
  started_at: string | null;
  created_at: string;
}

/** Pure: the latest-started active enrollment wins. */
export function pickActiveProgram(rows: readonly EnrollmentRow[]): string | null {
  let best: EnrollmentRow | null = null;
  const key = (r: EnrollmentRow) => r.started_at ?? r.created_at;
  for (const r of rows) if (!best || key(r) > key(best)) best = r;
  return best?.program_id ?? null;
}
