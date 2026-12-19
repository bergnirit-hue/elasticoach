import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { OnboardingState } from "./steps";
import { HEALTH_CONSENT_TYPE, HEALTH_CONSENT_VERSION, HEALTH_DECLARATION_VERSION } from "./texts";

export const CURRENT_VERSIONS = {
  consent: HEALTH_CONSENT_VERSION,
  declaration: HEALTH_DECLARATION_VERSION,
} as const;

/**
 * Load the onboarding state for the signed-in user (RLS scopes every query to
 * the caller). Returns null when any query fails — callers treat that as
 * "unknown" and fail closed (keep the user in the wizard), because the gate
 * protects the consent requirement.
 *
 * `full: false` is the cheap variant for the client-area layout gate: it only checks
 * the CURRENT versions and skips settings / invites.
 */
export async function loadOnboardingState(
  supabase: SupabaseClient,
  user: User,
  { full }: { full: boolean },
): Promise<OnboardingState | null> {
  const consentQ = supabase
    .from("consents")
    .select("version")
    .eq("user_id", user.id)
    .eq("consent_type", HEALTH_CONSENT_TYPE);
  const declarationQ = supabase
    .from("health_declarations")
    .select("version")
    .eq("user_id", user.id);

  const [profileRes, consentRes, declarationRes, settingsRes, inviteRes] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("display_name, onboarding_completed_at")
        .eq("id", user.id)
        .maybeSingle(),
      full ? consentQ : consentQ.eq("version", CURRENT_VERSIONS.consent).limit(1),
      full
        ? declarationQ
        : declarationQ.eq("version", CURRENT_VERSIONS.declaration).limit(1),
      full
        ? supabase
            .from("user_settings")
            .select("birth_year, start_weight, goal_weight, start_date")
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      full
        ? supabase
            .from("coach_client")
            .select("id", { count: "exact", head: true })
            .eq("client_id", user.id)
            .eq("status", "invited")
        : Promise.resolve({ count: 0, error: null }),
    ]);

  if (
    profileRes.error ||
    consentRes.error ||
    declarationRes.error ||
    settingsRes.error ||
    inviteRes.error
  ) {
    return null;
  }

  return {
    displayName: profileRes.data?.display_name ?? null,
    email: user.email ?? null,
    consentVersions: (consentRes.data ?? []).map((r) => r.version as string),
    declarationVersions: (declarationRes.data ?? []).map((r) => r.version as string),
    settings: settingsRes.data ?? null,
    hasPendingInvite: (inviteRes.count ?? 0) > 0,
    completedAt: profileRes.data?.onboarding_completed_at ?? null,
  };
}
