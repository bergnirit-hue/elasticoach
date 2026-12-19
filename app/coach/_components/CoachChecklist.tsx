import Link from "next/link";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { myProgramId } from "@/lib/programs";
import { coachChecklist } from "@/lib/coach-checklist";
import { checklistHiddenCookie, loadChecklistFacts } from "./checklistData";
import { hideCoachChecklist, showCoachChecklist } from "./checklistActions";

/**
 * EC-49 — "צעדים ראשונים": four setup steps for a coach, each checked off from
 * real data (never from a click) and linking to the screen where it is done.
 * Renders nothing once all four are done. "הסתר" hides it (per browser); a
 * small button brings it back while steps remain.
 *
 * Accessibility (IS 5568): an ordered list; each step's state is spelled out in
 * text ("בוצע" / "עוד לא"), not shown by colour or icon alone; the next step is
 * marked with aria-current="step".
 */
export async function CoachChecklist({ userId }: { userId: string }) {
  const supabase = await createClient();
  const facts = await loadChecklistFacts(supabase, userId, await myProgramId(supabase));
  if (!facts) return null;

  const state = coachChecklist(facts);
  if (state.allDone) return null;

  const hidden = (await cookies()).has(checklistHiddenCookie(userId));
  if (hidden) {
    return (
      <form action={showCoachChecklist}>
        <button type="submit" className="text-sm text-ink-soft underline hover:text-ink">
          הצגת צעדים ראשונים ({state.doneCount} מתוך {state.total})
        </button>
      </form>
    );
  }

  return (
    <section
      aria-labelledby="coach-checklist-title"
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="coach-checklist-title" className="font-bold">
            צעדים ראשונים
          </h2>
          <p className="text-sm text-ink-soft">
            {state.doneCount} מתוך {state.total} הושלמו. כל צעד מסומן לבד ברגע
            שהנתונים קיימים.
          </p>
        </div>
        <form action={hideCoachChecklist}>
          <button
            type="submit"
            aria-describedby="coach-checklist-title"
            className="rounded-pill px-3 py-1 text-sm text-ink-soft hover:bg-surface-2 hover:text-ink"
          >
            הסתר
          </button>
        </form>
      </div>

      <div
        className="h-1.5 overflow-hidden rounded-pill bg-surface-2"
        aria-hidden="true"
      >
        <div
          className="h-full rounded-pill bg-brand"
          style={{ width: `${(state.doneCount / state.total) * 100}%` }}
        />
      </div>

      <ol className="flex flex-col gap-2">
        {state.steps.map((step, i) => {
          const isNext = state.next?.id === step.id;
          return (
            <li
              key={step.id}
              aria-current={isNext ? "step" : undefined}
              className={`flex items-start gap-3 rounded-sm border p-3 ${
                isNext ? "border-brand bg-brand-soft" : "border-line"
              }`}
            >
              <span
                aria-hidden="true"
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${
                  step.done
                    ? "bg-success text-on-brand"
                    : "border border-line bg-surface text-ink-soft"
                }`}
              >
                {step.done ? <CheckMark /> : i + 1}
              </span>

              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link
                  href={step.href}
                  className={`font-medium hover:underline ${
                    step.done ? "text-ink-soft" : "text-ink"
                  }`}
                >
                  {step.title}
                </Link>
                <p className="text-sm text-ink-soft">{step.description}</p>
              </div>

              <span
                className={`shrink-0 rounded-pill px-2 py-0.5 text-xs font-medium ${
                  step.done
                    ? "bg-surface-2 text-ink"
                    : isNext
                      ? "bg-brand text-on-brand"
                      : "text-ink-soft"
                }`}
              >
                {step.done ? "✓ בוצע" : isNext ? "הצעד הבא" : "עוד לא"}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function CheckMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
