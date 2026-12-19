import Link from "next/link";
import { redirect } from "next/navigation";
import { AREA_HOME, singleArea } from "@/lib/areas";
import { resolveBrandFromEnv } from "@/lib/theme/brand";
import { CoachBrandStyle } from "../_shell/CoachBrandStyle";
import { SignOutButton } from "../_shell/components/SignOutButton";
import { loadAreaSession } from "../_shell/session";

/**
 * EC-53 — "where to?" on first entry, for a user who can use both areas (both
 * roles, or a new user with no link yet). Entering an area remembers it
 * (middleware sets the ec_area cookie), so this screen is shown once. A user
 * with one role never sees it.
 */
export default async function EnterPage() {
  const { roles } = await loadAreaSession();
  const only = singleArea(roles);
  if (only) redirect(AREA_HOME[only]);

  const isNew = !roles.coach && !roles.client;
  const { brand, brand2 } = resolveBrandFromEnv();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center gap-6 p-6">
      <CoachBrandStyle brand={brand} brand2={brand2} />
      <div className="flex flex-col gap-2">
        <span className="bg-[image:var(--brand-grad)] bg-clip-text font-display text-lg text-transparent">
          Elasticoach
        </span>
        <h1 className="font-display text-2xl">לאן נכנסים?</h1>
        <p className="text-ink-soft">
          {isNew
            ? "אפשר ללוות מתאמנות, לעקוב אחרי התזונה שלך, או את שניהם. "
            : ""}
          הבחירה נשמרת, ואפשר להחליף בכל רגע מהפרופיל.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Link
          href={AREA_HOME.coach}
          className="flex flex-col gap-1.5 rounded-card bg-rail p-6 text-rail-ink shadow-card"
        >
          <b className="font-display text-xl font-normal">אזור המאמנת</b>
          <span className="text-rail-soft">המתאמנות, התפריטים והחוקים שלי</span>
        </Link>
        <Link
          href={AREA_HOME.client}
          className="flex flex-col gap-1.5 rounded-card border border-line bg-surface p-6 shadow-card hover:border-brand"
        >
          <b className="font-display text-xl font-normal">אזור המתאמנת</b>
          <span className="text-ink-soft">
            {isNew
              ? "התפריט, היומן והמדדים שלי. מתחילים בשאלון פתיחה קצר"
              : "התפריט, היומן והמדדים שלי"}
          </span>
        </Link>
      </div>

      <div className="flex justify-end">
        <SignOutButton />
      </div>
    </main>
  );
}
