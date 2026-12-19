import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AREA_COOKIE, parseArea, rolesFromLinks, type LinkRow } from "@/lib/areas";

/**
 * EC-53 — what every area entry point needs: the signed-in user, their roles
 * (from the coach_client rows RLS lets them see), their display name and the
 * area they entered last.
 */
export async function loadAreaSession() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: links }, { data: profile }, jar] = await Promise.all([
    supabase.from("coach_client").select("coach_id, client_id, status"),
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    cookies(),
  ]);

  const rawName = profile?.display_name?.trim() ?? "";
  return {
    supabase,
    user,
    roles: rolesFromLinks((links ?? []) as LinkRow[], user.id),
    // The signup trigger copies the email in as a default name; don't show it.
    name: rawName && !rawName.includes("@") ? rawName : "הפרופיל שלי",
    remembered: parseArea(jar.get(AREA_COOKIE)?.value),
  };
}
