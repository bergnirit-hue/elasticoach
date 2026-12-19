"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CURRENT_VERSIONS, loadOnboardingState } from "@/lib/onboarding/load";
import {
  firstIncompleteRequired,
  parseDeclaration,
  parseDisplayName,
  parseProfileAnswers,
} from "@/lib/onboarding/steps";
import {
  HEALTH_CONSENT_TYPE,
  HEALTH_CONSENT_VERSION,
  HEALTH_DECLARATION_ITEMS,
  HEALTH_DECLARATION_VERSION,
} from "@/lib/onboarding/texts";

/**
 * EC-27 — onboarding wizard server actions. Each step saves on submit and then
 * redirects to /onboarding, which resolves the next step from the saved data —
 * so a refresh at any point resumes where the user stopped.
 *
 * The user id always comes from the session, and the consent / declaration
 * VERSION always comes from the server constants, never from the form.
 */

export type StepState = { error: string } | null;

const UNIQUE_VIOLATION = "23505";

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

function done(): never {
  revalidatePath("/onboarding");
  redirect("/onboarding");
}

export async function saveName(_prev: StepState, formData: FormData): Promise<StepState> {
  const parsed = parseDisplayName(formData.get("display_name"));
  if (!parsed.ok) return { error: parsed.error };

  const { supabase, user } = await session();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.value })
    .eq("id", user.id);
  if (error) return { error: "לא הצלחנו לשמור. נסו שוב." };
  done();
}

export async function acceptConsent(
  _prev: StepState,
  formData: FormData,
): Promise<StepState> {
  if (formData.get("agree") !== "on") {
    return { error: "כדי להמשיך צריך לסמן את תיבת ההסכמה" };
  }

  const { supabase, user } = await session();
  const { error } = await supabase.from("consents").insert({
    user_id: user.id,
    consent_type: HEALTH_CONSENT_TYPE,
    version: HEALTH_CONSENT_VERSION,
  });
  // Already accepted this version (double submit / back-and-forth): fine — the
  // original record and its timestamp stay as they are (insert-only).
  if (error && error.code !== UNIQUE_VIOLATION) {
    return { error: "לא הצלחנו לשמור את ההסכמה. נסו שוב." };
  }
  done();
}

export async function saveProfile(
  _prev: StepState,
  formData: FormData,
): Promise<StepState> {
  const parsed = parseProfileAnswers(
    {
      birth_year: formData.get("birth_year"),
      start_weight: formData.get("start_weight"),
      goal_weight: formData.get("goal_weight"),
      start_date: formData.get("start_date"),
      water_goal_ml: formData.get("water_goal_ml"),
    },
    new Date().getFullYear(),
  );
  if (!parsed.ok) return { error: parsed.error };

  const { supabase, user } = await session();
  // Upsert only the questionnaire's columns: on conflict PostgREST updates just
  // these, so other settings (workout / step goals, goal title) are untouched.
  const { error } = await supabase.from("user_settings").upsert({
    user_id: user.id,
    ...parsed.value,
    updated_at: new Date().toISOString(),
  });
  if (error) return { error: "לא הצלחנו לשמור. נסו שוב." };
  revalidatePath("/client");
  revalidatePath("/client/settings");
  done();
}

export async function signDeclaration(
  _prev: StepState,
  formData: FormData,
): Promise<StepState> {
  const answers: Record<string, unknown> = {};
  for (const item of HEALTH_DECLARATION_ITEMS) {
    answers[item.key] = formData.get(`q_${item.key}`);
  }
  const parsed = parseDeclaration(
    {
      answers,
      signature: formData.get("signature"),
      confirmed: formData.get("confirmed"),
    },
    HEALTH_DECLARATION_ITEMS.map((i) => i.key),
  );
  if (!parsed.ok) return { error: parsed.error };

  const { supabase, user } = await session();
  const { error } = await supabase.from("health_declarations").insert({
    user_id: user.id,
    version: HEALTH_DECLARATION_VERSION,
    answers: parsed.value.answers,
    signature_name: parsed.value.signature,
  });
  if (error) return { error: "לא הצלחנו לשמור את ההצהרה. נסו שוב." };
  done();
}

/**
 * Last step: re-check the required steps server-side (never trust the client
 * to have walked the wizard), stamp onboarding_completed_at once, go to /client.
 */
export async function finishOnboarding(): Promise<StepState> {
  const { supabase, user } = await session();
  const state = await loadOnboardingState(supabase, user, { full: true });
  if (!state) return { error: "לא הצלחנו לבדוק את הפרטים. נסו שוב." };
  if (firstIncompleteRequired(state, CURRENT_VERSIONS) !== null) {
    done(); // back to the step that is still missing
  }

  if (!state.completedAt) {
    const { error } = await supabase
      .from("profiles")
      .update({ onboarding_completed_at: new Date().toISOString() })
      .eq("id", user.id);
    if (error) return { error: "לא הצלחנו לסיים. נסו שוב." };
  }
  revalidatePath("/", "layout");
  redirect("/client");
}
