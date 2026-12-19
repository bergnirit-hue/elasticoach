import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { myProgramId } from "@/lib/programs";
import {
  EMPTY_RULES,
  getCoachRuleRows,
  type CoachRuleFields,
} from "@/lib/coach-rules";
import { deleteClientOverride } from "./actions";
import { RulesForm } from "./components/RulesForm";
import { ScopeTabs, type ScopeOption } from "./components/ScopeTabs";
import { EmptyState } from "@/app/_shell/components/EmptyState";
import { ClipboardIcon } from "@/app/_shell/components/icons";

export default async function CoachRulesPage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string }>;
}) {
  const { client } = await searchParams;
  const supabase = await createClient();
  const programId = await myProgramId(supabase);
  const { data: links } = await supabase
    .from("enrollments")
    .select("client_id, client:profiles!enrollments_client_id_fkey(display_name)")
    .eq("program_id", programId)
    .eq("status", "active");

  const clients = (links ?? []).map((l) => ({
    id: l.client_id as string,
    name:
      (l.client as unknown as { display_name: string | null } | null)
        ?.display_name ?? "מתאמן/ת",
  }));

  // Only an actively enrolled client can be selected; anything else = default.
  const active = clients.find((c) => c.id === client) ?? null;
  const rows = await getCoachRuleRows(supabase, programId, active?.id);
  const defaults = rows.find((r) => r.client_id === null) ?? null;
  const override = active
    ? (rows.find((r) => r.client_id === active.id) ?? null)
    : null;

  const options: ScopeOption[] = [
    { clientId: null, label: "ברירת מחדל" },
    ...clients.map((c) => ({ clientId: c.id, label: c.name })),
  ];

  const pick = (r: CoachRuleFields | null): CoachRuleFields => ({
    ...EMPTY_RULES,
    ...(r && {
      allowed_meal_types: r.allowed_meal_types,
      forbidden_meal_tags: r.forbidden_meal_tags,
      water_goal_ml: r.water_goal_ml,
      protein_goal_g: r.protein_goal_g,
      weekly_workout_goal: r.weekly_workout_goal,
      notes: r.notes,
    }),
  });

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold">כללי המאמן</h1>
        <p className="text-sm opacity-70">
          כללים מובנים שהמערכת אוכפת. אפשר להגדיר ברירת מחדל, ולעקוף אותה לכל
          מתאמן/ת בנפרד.
        </p>
      </div>

      <ScopeTabs options={options} activeClientId={active?.id ?? null} />

      {/* EC-49: no default rules yet = the coach's first setup step. */}
      {!active && !defaults && (
        <div className="rounded-card border border-dashed border-line bg-surface">
          <EmptyState
            icon={<ClipboardIcon className="h-6 w-6" />}
            title="עדיין לא נשמרו כללי ברירת מחדל"
            description="זה הצעד הראשון: ממלאים את הטופס שלמטה ושומרים (אפשר גם להשאיר שדות ריקים). אחר כך — הוספת מנות ופרסום תפריט."
            action={
              <Link href="/coach" className="text-sm text-brand underline">
                לרשימת הצעדים הראשונים
              </Link>
            }
          />
        </div>
      )}

      {active && (
        <h2 className="text-lg font-semibold">עקיפה עבור {active.name}</h2>
      )}

      {/* key remounts the form (resets defaultValue) when the scope changes. */}
      <RulesForm
        key={active?.id ?? "default"}
        clientId={active?.id ?? null}
        values={pick(active ? override : defaults)}
        inherited={active ? pick(defaults) : null}
      />

      {active && override && (
        <form action={deleteClientOverride}>
          <input type="hidden" name="client_id" value={active.id} />
          <button type="submit" className="text-sm text-red-700 underline">
            מחיקת העקיפה (חזרה לברירת המחדל)
          </button>
        </form>
      )}
    </section>
  );
}
