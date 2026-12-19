/**
 * EC-49 — "צעדים ראשונים" (first steps) checklist for a coach.
 *
 * Pure: it takes facts read from the coach's REAL data (counts/flags loaded
 * through RLS with the coach's own session) and returns each step's state plus
 * the next step to do. A step is never marked done by a click — only by data.
 */

export type ChecklistStepId = "rules" | "meals" | "menu" | "invite";

/** What the checklist needs to know, all scoped to one coach. */
export interface ChecklistFacts {
  /** A default (client_id is null) `coach_rules` row exists for the coach. */
  hasDefaultRules: boolean;
  /** `meal_library` rows owned by the coach. */
  mealCount: number;
  /** `menu` rows owned by the coach with publish_date <= today. */
  publishedMenuCount: number;
  /** `coach_client` rows where the user is the coach, any status. */
  clientLinkCount: number;
}

export interface ChecklistStep {
  id: ChecklistStepId;
  title: string;
  description: string;
  /** The screen where this step is done. */
  href: string;
  done: boolean;
}

export interface ChecklistState {
  steps: ChecklistStep[];
  doneCount: number;
  total: number;
  allDone: boolean;
  /** First step (in order) that is not done yet; null when all are done. */
  next: ChecklistStep | null;
}

/** A count is "at least one" only when it is a real positive number. */
const atLeastOne = (n: number) => Number.isFinite(n) && n >= 1;

const STEPS: Omit<ChecklistStep, "done">[] = [
  {
    id: "rules",
    title: "הגדרת חוקי מאמן",
    description: "כללי ברירת המחדל שהמערכת אוכפת: סוגי ארוחות, יעד מים, חלבון ואימונים.",
    href: "/coach/rules",
  },
  {
    id: "meals",
    title: "הוספת מנות לספרייה",
    description: "מנות חדשות נוספות לספרייה ישירות מתוך בונה התפריט.",
    href: "/coach/menus/new",
  },
  {
    id: "menu",
    title: "פרסום תפריט",
    description: "תפריט נחשב מפורסם כשתאריך הפרסום שלו הוא היום או לפני כן.",
    href: "/coach/menus/new",
  },
  {
    id: "invite",
    title: "הזמנת מתאמנת",
    description: "שיוך או הזמנה של מתאמנת ראשונה, כאן בעמוד המתאמנים.",
    href: "/coach",
  },
];

export function coachChecklist(facts: ChecklistFacts): ChecklistState {
  const doneById: Record<ChecklistStepId, boolean> = {
    rules: facts.hasDefaultRules === true,
    meals: atLeastOne(facts.mealCount),
    menu: atLeastOne(facts.publishedMenuCount),
    invite: atLeastOne(facts.clientLinkCount),
  };

  const steps = STEPS.map((s) => ({ ...s, done: doneById[s.id] }));
  const doneCount = steps.filter((s) => s.done).length;

  return {
    steps,
    doneCount,
    total: steps.length,
    allDone: doneCount === steps.length,
    next: steps.find((s) => !s.done) ?? null,
  };
}
