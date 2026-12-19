import { canSwitchArea } from "@/lib/areas";
import { AreaShell } from "../_shell/AreaShell";
import type { NavItem } from "../_shell/components/AreaNav";
import { loadAreaSession } from "../_shell/session";

const ITEMS: NavItem[] = [
  { href: "/coach", label: "מתאמנות", icon: "clients", alsoActive: ["/coach/clients"] },
  { href: "/coach/menus", label: "תפריטים", icon: "plate" },
  { href: "/coach/rules", label: "חוקים", icon: "rules" },
];

/**
 * EC-53 — the coach area. No onboarding gate: the client wizard (consent,
 * questionnaire, health declaration) is about the user's own health data and
 * runs only on entry to the client area. RLS still scopes every query.
 */
export default async function CoachAreaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { roles, name } = await loadAreaSession();
  return (
    <AreaShell area="coach" items={ITEMS} name={name} canSwitch={canSwitchArea(roles)}>
      {children}
    </AreaShell>
  );
}
