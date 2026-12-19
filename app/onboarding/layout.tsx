import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolveBrandFromEnv } from "@/lib/theme/brand";
import { CoachBrandStyle } from "@/app/_shell/CoachBrandStyle";
import { SignOutButton } from "@/app/_shell/components/SignOutButton";

/**
 * EC-27 — the onboarding wizard's shell. Lives OUTSIDE the /client area so
 * the client-area onboarding gate never redirects the wizard to itself. No app nav:
 * until onboarding is done there is nowhere else to go (only sign out).
 */
export default async function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { brand, brand2 } = resolveBrandFromEnv();

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <CoachBrandStyle brand={brand} brand2={brand2} />
      <header className="flex items-center justify-between gap-3 border-b border-line bg-bg/90 p-4">
        <span className="bg-[image:var(--brand-grad)] bg-clip-text font-display text-lg text-transparent">
          Elasticoach
        </span>
        <SignOutButton />
      </header>
      <main className="flex-1 p-4 pb-10">{children}</main>
    </div>
  );
}
