import { redirect } from "next/navigation";
import { canSwitchArea, clientAreaRedirect } from "@/lib/areas";
import { CURRENT_VERSIONS, loadOnboardingState } from "@/lib/onboarding/load";
import { AreaShell } from "../_shell/AreaShell";
import type { NavItem } from "../_shell/components/AreaNav";
import { loadAreaSession } from "../_shell/session";

const ITEMS: NavItem[] = [
  { href: "/client", label: "היום", icon: "today", feedbackDot: true },
  { href: "/client/calendar", label: "לוח שנה", icon: "calendar" },
  { href: "/client/settings", label: "הגדרות", icon: "settings" },
];

/**
 * EC-53 — the client area ("my tracking"). Only this area runs the EC-27
 * onboarding gate: no entry without completed onboarding and consent for the
 * current versions. A coach who is not a client is never sent to the wizard.
 */
export default async function ClientAreaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { supabase, user, roles, name } = await loadAreaSession();

  const [onboarding, { count: unseenFeedback }] = await Promise.all([
    loadOnboardingState(supabase, user, { full: false }),
    // EC-16: unseen coach feedback → a dot on the "today" tab.
    supabase
      .from("coach_feedback")
      .select("id", { count: "exact", head: true })
      .eq("client_id", user.id)
      .is("seen_at", null),
  ]);
  const gate = clientAreaRedirect(onboarding, CURRENT_VERSIONS);
  if (gate) redirect(gate);

  return (
    <AreaShell
      area="client"
      items={ITEMS}
      name={name}
      canSwitch={canSwitchArea(roles)}
      unseenFeedback={unseenFeedback ?? 0}
    >
      {children}
    </AreaShell>
  );
}
