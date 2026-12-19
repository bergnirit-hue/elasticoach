import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hebrewLongDate } from "@/lib/date";
import { loadCoachMenus } from "./data";
import { myProgramId } from "@/lib/programs";
import { EmptyState } from "@/app/_shell/components/EmptyState";
import { PlateIcon } from "@/app/_shell/components/icons";

export default async function MenusPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // EC-49: no "is already a coach" gate here. A new coach builds a library and
  // publishes a first menu BEFORE inviting anyone (the first-steps checklist
  // order), and RLS limits every read and write to programs she manages.
  // Her default program is created on first use (EC-58).

  const menus = await loadCoachMenus(supabase, await myProgramId(supabase));

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">התפריטים שלי</h1>
        <Link
          href="/coach/menus/new"
          className="rounded-pill bg-brand px-4 py-2 text-sm font-medium text-on-brand"
        >
          תפריט חדש
        </Link>
      </div>

      {menus.length === 0 ? (
        <div className="rounded-card border border-dashed border-line bg-surface">
          <EmptyState
            icon={<PlateIcon className="h-6 w-6" />}
            title="עדיין לא יצרת תפריטים"
            description="הצעד הבא: להוסיף מנות לספרייה ולפרסם תפריט ראשון. מנות חדשות נוספות ישירות מתוך בונה התפריט."
            action={
              <Link
                href="/coach/menus/new"
                className="inline-block rounded-pill bg-brand px-4 py-2 text-sm font-medium text-on-brand"
              >
                יצירת התפריט הראשון
              </Link>
            }
          />
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {menus.map((m) => (
            <li key={m.id}>
              <Link
                href={`/coach/menus/${m.id}/edit`}
                className="block rounded-card border border-line bg-surface p-4 hover:border-brand"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{m.name}</span>
                  <span className="text-sm text-ink-soft">
                    {m.mealCount} מנות
                  </span>
                </div>
                <span className="text-sm text-ink-soft">
                  פרסום: {hebrewLongDate(m.publishDate)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
