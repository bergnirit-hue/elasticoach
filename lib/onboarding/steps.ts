/**
 * EC-27 — onboarding wizard: step order, completion, and input validation.
 *
 * Pure logic (no Supabase / Next deps) so it is unit-testable. Completion is
 * DERIVED FROM DATA, so a refresh resumes at the right step and a version bump
 * of the consent / declaration texts sends users back to exactly that step:
 *
 *   name         profiles.display_name is set and is not the email default
 *   consent      a consents row for the CURRENT health_data version exists
 *   profile      user_settings has birth_year, start/goal weight, start date
 *   declaration  a health_declarations row for the CURRENT version exists
 *   photo        optional — no completion state
 *   invite       optional, shown only while an `invited` coach link exists
 *   done         confirms; sets profiles.onboarding_completed_at
 *
 * The app is gated (needsOnboarding) until onboarding_completed_at is set AND
 * the current consent + declaration versions are on record.
 */

import { isValidYmd } from "@/lib/date";

export const STEPS = [
  "name",
  "consent",
  "profile",
  "declaration",
  "photo",
  "invite",
  "done",
] as const;
export type Step = (typeof STEPS)[number];

export const REQUIRED_STEPS = ["name", "consent", "profile", "declaration"] as const;
export type RequiredStep = (typeof REQUIRED_STEPS)[number];

export const STEP_LABELS: Record<Step, string> = {
  name: "שם",
  consent: "הסכמה",
  profile: "פרטים",
  declaration: "הצהרת בריאות",
  photo: "תמונת ״לפני״",
  invite: "הזמנת ליווי",
  done: "סיום",
};

/** Everything the wizard needs to know about a user, loaded server-side. */
export interface OnboardingState {
  displayName: string | null;
  email: string | null;
  /** Versions of health_data consent the user has on record. */
  consentVersions: readonly string[];
  /** Versions of the health declaration the user has signed. */
  declarationVersions: readonly string[];
  settings: {
    birth_year: number | null;
    start_weight: number | null;
    goal_weight: number | null;
    start_date: string | null;
  } | null;
  hasPendingInvite: boolean;
  completedAt: string | null;
}

export interface CurrentVersions {
  consent: string;
  declaration: string;
}

/**
 * A display name counts as chosen when it is non-empty and is not the email the
 * signup trigger (0001 handle_new_user) copies in as a default. A real name
 * never contains '@'.
 */
export function isNameDone(displayName: string | null, email: string | null): boolean {
  const name = displayName?.trim() ?? "";
  if (!name) return false;
  if (name.includes("@")) return false;
  if (email && name.toLowerCase() === email.trim().toLowerCase()) return false;
  return true;
}

export function isStepDone(
  step: RequiredStep,
  s: OnboardingState,
  v: CurrentVersions,
): boolean {
  switch (step) {
    case "name":
      return isNameDone(s.displayName, s.email);
    case "consent":
      return s.consentVersions.includes(v.consent);
    case "profile":
      return (
        s.settings != null &&
        s.settings.birth_year != null &&
        s.settings.start_weight != null &&
        s.settings.goal_weight != null &&
        s.settings.start_date != null
      );
    case "declaration":
      return s.declarationVersions.includes(v.declaration);
  }
}

/** First required step not yet done, or null when all required steps are done. */
export function firstIncompleteRequired(
  s: OnboardingState,
  v: CurrentVersions,
): RequiredStep | null {
  return REQUIRED_STEPS.find((step) => !isStepDone(step, s, v)) ?? null;
}

/** The app gate: true → redirect the user to the wizard. */
export function needsOnboarding(s: OnboardingState, v: CurrentVersions): boolean {
  if (!s.completedAt) return true;
  // Legal parts are always re-checked against the current text versions.
  return !isStepDone("consent", s, v) || !isStepDone("declaration", s, v);
}

/** Steps the user will actually see (invite only while one is pending). */
export function visibleSteps(s: OnboardingState): Step[] {
  return STEPS.filter((step) => step !== "invite" || s.hasPendingInvite);
}

export function parseStep(raw: unknown): Step | null {
  return typeof raw === "string" && (STEPS as readonly string[]).includes(raw)
    ? (raw as Step)
    : null;
}

/**
 * Which step to render for a request. A user may revisit any earlier step but
 * never skip past an incomplete required step. With no (or an invalid) request
 * the user lands on their first incomplete required step, else on the optional
 * tail ("photo"). Returns "exit" when the user is fully onboarded and asked for
 * no specific step (→ /client).
 */
export function resolveStep(
  requested: Step | null,
  s: OnboardingState,
  v: CurrentVersions,
): Step | "exit" {
  const visible = visibleSteps(s);
  const pending = firstIncompleteRequired(s, v);
  const frontier: Step = pending ?? "photo";

  if (requested && visible.includes(requested)) {
    if (pending === null) return requested; // all required done: free navigation
    if (visible.indexOf(requested) <= visible.indexOf(frontier)) return requested;
    return frontier;
  }

  // A known step that is no longer shown (the invite step after every invite
  // was answered): continue with the next visible step instead of jumping back.
  if (requested && pending === null) {
    const after = STEPS.slice(STEPS.indexOf(requested) + 1).find((st) =>
      visible.includes(st),
    );
    if (after) return after;
  }

  if (pending === null && !needsOnboarding(s, v)) return "exit";
  return frontier;
}

/** Previous visible step (for the back button), or null on the first step. */
export function prevStep(step: Step, s: OnboardingState): Step | null {
  const visible = visibleSteps(s);
  const i = visible.indexOf(step);
  return i > 0 ? visible[i - 1] : null;
}

/** Next visible step (for optional steps' "continue"), or null after the last. */
export function nextStep(step: Step, s: OnboardingState): Step | null {
  const visible = visibleSteps(s);
  const i = visible.indexOf(step);
  return i >= 0 && i < visible.length - 1 ? visible[i + 1] : null;
}

// ---------------------------------------------------------------------------
// Input validation (server actions call these on untrusted FormData values)
// ---------------------------------------------------------------------------

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const str = (raw: unknown) => (typeof raw === "string" ? raw.trim() : "");

export function parseDisplayName(raw: unknown): Parsed<string> {
  const name = str(raw).replace(/\s+/g, " ");
  if (name.length < 2) return { ok: false, error: "נא לכתוב שם (לפחות 2 תווים)" };
  if (name.length > 60) return { ok: false, error: "השם ארוך מדי (עד 60 תווים)" };
  if (name.includes("@")) return { ok: false, error: "נא לכתוב שם, לא כתובת מייל" };
  return { ok: true, value: name };
}

export interface ProfileAnswers {
  birth_year: number;
  start_weight: number;
  goal_weight: number;
  start_date: string;
  water_goal_ml: number;
}

/** Sanity ranges only (catch typos) — not health judgments. */
export const PROFILE_LIMITS = {
  weightMin: 30,
  weightMax: 300,
  waterMin: 500,
  waterMax: 6000,
  birthYearMin: 1920,
} as const;

/** A YYYY-MM-DD string that is a real calendar date (rejects 2026-02-31). */
export function isRealDate(s: string): boolean {
  if (!isValidYmd(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function num(raw: unknown): number | null {
  const s = str(raw);
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseProfileAnswers(
  input: {
    birth_year: unknown;
    start_weight: unknown;
    goal_weight: unknown;
    start_date: unknown;
    water_goal_ml: unknown;
  },
  currentYear: number,
): Parsed<ProfileAnswers> {
  const L = PROFILE_LIMITS;

  const birthYear = num(input.birth_year);
  if (
    birthYear === null ||
    !Number.isInteger(birthYear) ||
    birthYear < L.birthYearMin ||
    birthYear > currentYear
  ) {
    return { ok: false, error: "נא לבחור שנת לידה תקינה" };
  }

  const start = num(input.start_weight);
  const goal = num(input.goal_weight);
  const inRange = (w: number | null) => w !== null && w >= L.weightMin && w <= L.weightMax;
  if (!inRange(start)) {
    return { ok: false, error: `נא למלא משקל התחלתי בין ${L.weightMin} ל-${L.weightMax} ק״ג` };
  }
  if (!inRange(goal)) {
    return { ok: false, error: `נא למלא משקל יעד בין ${L.weightMin} ל-${L.weightMax} ק״ג` };
  }

  const startDate = str(input.start_date);
  if (!isRealDate(startDate)) {
    return { ok: false, error: "נא לבחור תאריך התחלה" };
  }

  const water = num(input.water_goal_ml);
  if (water === null || water < L.waterMin || water > L.waterMax) {
    return { ok: false, error: `נא לבחור יעד מים בין ${L.waterMin} ל-${L.waterMax} מ״ל` };
  }

  return {
    ok: true,
    value: {
      birth_year: birthYear,
      start_weight: start!,
      goal_weight: goal!,
      start_date: startDate,
      water_goal_ml: Math.round(water),
    },
  };
}

/** Age in whole years from a birth year (approximate: ±1 before the birthday). */
export function ageFromBirthYear(birthYear: number, currentYear: number): number {
  return currentYear - birthYear;
}

export interface DeclarationInput {
  /** item key → raw form value ("yes" | "no") */
  answers: Record<string, unknown>;
  signature: unknown;
  confirmed: unknown;
}

/**
 * Validate a health declaration against the item keys of the current version:
 * every item answered yes/no, the declaration checkbox ticked, and a typed full
 * name (at least two characters) as the signature.
 */
export function parseDeclaration(
  input: DeclarationInput,
  itemKeys: readonly string[],
): Parsed<{ answers: Record<string, boolean>; signature: string }> {
  const answers: Record<string, boolean> = {};
  for (const key of itemKeys) {
    const raw = input.answers[key];
    if (raw === "yes") answers[key] = true;
    else if (raw === "no") answers[key] = false;
    else return { ok: false, error: "נא לענות כן/לא על כל השאלות" };
  }

  if (input.confirmed !== "on" && input.confirmed !== true && input.confirmed !== "true") {
    return { ok: false, error: "נא לסמן את תיבת ההצהרה" };
  }

  const signature = str(input.signature).replace(/\s+/g, " ");
  if (signature.length < 2) return { ok: false, error: "נא לחתום בשם מלא" };
  if (signature.length > 120) return { ok: false, error: "השם ארוך מדי" };

  return { ok: true, value: { answers, signature } };
}

/** True when any declaration answer is "yes" (show the consult-a-doctor note). */
export function hasAnyYes(answers: Record<string, boolean>): boolean {
  return Object.values(answers).some(Boolean);
}
