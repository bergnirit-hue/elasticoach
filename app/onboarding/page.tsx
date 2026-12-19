import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { today } from "@/lib/date";
import { toPendingInvite, type InviteRow } from "@/lib/invites";
import { CURRENT_VERSIONS, loadOnboardingState } from "@/lib/onboarding/load";
import {
  STEP_LABELS,
  isNameDone,
  isStepDone,
  nextStep,
  parseStep,
  prevStep,
  resolveStep,
  visibleSteps,
  type Step,
} from "@/lib/onboarding/steps";
import {
  ConsentForm,
  DeclarationForm,
  FinishForm,
  InviteStep,
  NameForm,
  PhotoStep,
  ProfileForm,
} from "./StepForms";

const card =
  "rounded-card border border-line bg-surface shadow-card p-4 flex flex-col gap-4";

const stepHref = (step: Step) => `/onboarding?step=${step}`;

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string }>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const state = await loadOnboardingState(supabase, user, { full: true });
  if (!state) {
    return (
      <section className={card} role="alert">
        <h1 className="font-display text-xl">משהו השתבש</h1>
        <p className="text-sm text-ink-soft">
          לא הצלחנו לטעון את הפרטים שלך. אפשר לנסות שוב בעוד רגע.
        </p>
        <Link href="/onboarding" className="btn-brand self-start px-5 py-2.5">
          לנסות שוב
        </Link>
      </section>
    );
  }

  const step = resolveStep(parseStep(sp.step), state, CURRENT_VERSIONS);
  if (step === "exit") redirect("/client");

  const steps = visibleSteps(state);
  const index = steps.indexOf(step);
  const back = prevStep(step, state);
  const next = nextStep(step, state);

  // Step-specific data, loaded only for the step being shown.
  const settings =
    step === "profile"
      ? (
          await supabase
            .from("user_settings")
            .select("birth_year, start_weight, goal_weight, start_date, water_goal_ml")
            .eq("user_id", user.id)
            .maybeSingle()
        ).data
      : null;
  const invites =
    step === "invite"
      ? (
          ((
            await supabase
              .from("coach_client")
              .select(
                "id, coach_id, coach:profiles!coach_client_coach_id_fkey(display_name)",
              )
              .eq("client_id", user.id)
              .eq("status", "invited")
          ).data ?? []) as unknown as InviteRow[]
        ).map(toPendingInvite)
      : [];

  return (
    <section className="flex flex-col gap-4">
      <Progress steps={steps} index={index} />

      <div className={card}>
        {step === "name" && (
          <NameForm
            defaultName={
              isNameDone(state.displayName, state.email) ? state.displayName! : ""
            }
          />
        )}

        {step === "consent" && (
          <ConsentForm
            alreadyAccepted={isStepDone("consent", state, CURRENT_VERSIONS)}
            nextHref={next ? stepHref(next) : "/onboarding"}
          />
        )}

        {step === "profile" && (
          <ProfileForm
            defaults={{
              birth_year: settings?.birth_year ?? null,
              start_weight: settings?.start_weight ?? null,
              goal_weight: settings?.goal_weight ?? null,
              start_date: settings?.start_date ?? today(),
              water_goal_ml: settings?.water_goal_ml ?? 2000,
            }}
            currentYear={new Date().getFullYear()}
          />
        )}

        {step === "declaration" && (
          <DeclarationForm
            alreadySigned={isStepDone("declaration", state, CURRENT_VERSIONS)}
            nextHref={next ? stepHref(next) : "/onboarding"}
          />
        )}

        {step === "photo" && (
          <PhotoStep date={today()} nextHref={next ? stepHref(next) : "/onboarding"} />
        )}

        {step === "invite" && (
          <InviteStep invites={invites} nextHref={stepHref("done")} />
        )}

        {step === "done" && <FinishForm />}
      </div>

      {back && (
        <Link
          href={stepHref(back)}
          className="self-start rounded-sm px-3 py-2 text-sm text-ink-soft hover:bg-surface-2"
        >
          → חזרה
        </Link>
      )}
    </section>
  );
}

/** Step progress: a segmented bar + "step X of N", announced to screen readers. */
function Progress({ steps, index }: { steps: Step[]; index: number }) {
  const current = steps[index];
  return (
    <nav aria-label="התקדמות בהרשמה" className="flex flex-col gap-2">
      <p className="text-sm text-ink-soft">
        שלב {index + 1} מתוך {steps.length}
        <span aria-hidden="true"> · </span>
        <span className="font-medium text-ink">{STEP_LABELS[current]}</span>
      </p>
      <ol className="flex gap-1">
        {steps.map((s, i) => (
          <li
            key={s}
            aria-current={i === index ? "step" : undefined}
            className={`h-1.5 flex-1 rounded-pill ${
              i <= index ? "bg-brand" : "bg-surface-2"
            }`}
          >
            <span className="sr-only">
              {STEP_LABELS[s]}
              {i < index ? " (הושלם)" : ""}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
