import Link from "next/link";
import { AREA_HOME, AREA_LABEL, type Area } from "@/lib/areas";
import { resolveBrandFromEnv } from "@/lib/theme/brand";
import { CoachBrandStyle } from "./CoachBrandStyle";
import { AreaNav, type NavItem } from "./components/AreaNav";
import { ProfileMenu } from "./components/ProfileMenu";

/**
 * EC-53 — the responsive shell of one area.
 *  - Wide (md+): a side rail (logo, area name, nav, profile) and a full-width
 *    working area.
 *  - Phone: a sticky header (logo, area name, profile) and a bottom tab bar.
 * The coach area wears a dark rail/header, the client area a light one.
 */
export function AreaShell({
  area,
  items,
  name,
  canSwitch,
  unseenFeedback = 0,
  children,
}: {
  area: Area;
  items: NavItem[];
  name: string;
  canSwitch: boolean;
  unseenFeedback?: number;
  children: React.ReactNode;
}) {
  // White-label: override --brand / --brand-2; falls back to platform defaults.
  const { brand, brand2 } = resolveBrandFromEnv();
  const coach = area === "coach";
  const home = AREA_HOME[area];

  const logo = (
    <Link
      href={home}
      className={`font-display text-lg ${
        coach ? "" : "bg-[image:var(--brand-grad)] bg-clip-text text-transparent"
      }`}
    >
      Elasticoach
    </Link>
  );
  const areaPill = (
    <span
      className={`rounded-pill px-2.5 py-0.5 text-xs font-bold ${
        coach ? "bg-rail-on text-rail-ink" : "bg-brand-soft text-brand-strong"
      }`}
    >
      {AREA_LABEL[area]}
    </span>
  );

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <CoachBrandStyle brand={brand} brand2={brand2} />

      {/* Wide: side rail */}
      <aside
        className={`sticky top-0 hidden h-dvh flex-col gap-2 border-e px-3.5 py-5 md:flex ${
          coach ? "border-rail bg-rail text-rail-ink" : "border-line bg-surface"
        }`}
      >
        <div className="flex flex-col items-start gap-1.5 px-2.5 pb-3">
          {logo}
          {areaPill}
        </div>
        <AreaNav
          area={area}
          areaHome={home}
          items={items}
          unseenFeedback={unseenFeedback}
          variant="rail"
        />
        <div className="mt-auto">
          <ProfileMenu name={name} area={area} canSwitch={canSwitch} placement="up" />
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        {/* Phone: header */}
        <header
          className={`sticky top-0 z-10 flex items-center justify-between gap-3 border-b px-4 py-2.5 md:hidden ${
            coach ? "border-rail bg-rail text-rail-ink" : "border-line bg-surface/95 backdrop-blur"
          }`}
          style={{ paddingTop: "max(0.625rem, env(safe-area-inset-top, 0px))" }}
        >
          <span className="flex items-center gap-2">
            {logo}
            {areaPill}
          </span>
          <ProfileMenu name={name} area={area} canSwitch={canSwitch} placement="down" />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 pb-28 md:px-8 md:py-7">
          {children}
        </main>
      </div>

      {/* Phone: bottom tabs */}
      <AreaNav
        area={area}
        areaHome={home}
        items={items}
        unseenFeedback={unseenFeedback}
        variant="tabs"
      />
    </div>
  );
}
