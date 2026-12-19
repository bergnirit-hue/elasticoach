/**
 * Coach feedback (EC-16) — pure helpers shared by the coach and client UIs.
 *
 * A feedback row targets either the whole day (meal_key = null) or one eating
 * journal slot. The slot keys mirror the client's day tracker
 * (app/client/DayTracker.tsx) so feedback lines up with what the client sees.
 */

import { MEAL_SLOTS as JOURNAL_SLOTS, type MealSlot } from "@/lib/menus/types";

export interface Feedback {
  id: string;
  coach_id: string;
  client_id: string;
  date: string;
  meal_key: string | null;
  body: string;
  /** When the client first saw it; null/absent = unseen ("חדש"). Migration 0012. */
  seen_at?: string | null;
}

/**
 * Stored feedback key of each journal slot. Same as the slot, except snacks:
 * feedback rows already store "snacks" (the first day view's key), so it stays.
 */
const FEEDBACK_KEY_OF_SLOT: Record<MealSlot, string> = {
  breakfast: "breakfast",
  lunch: "lunch",
  dinner: "dinner",
  snack: "snacks",
};

/** Eating journal slots a coach can comment on, in display order. */
export const MEAL_SLOTS: { key: string; label: string }[] = [
  ...JOURNAL_SLOTS.map((s) => ({ key: FEEDBACK_KEY_OF_SLOT[s.key], label: s.label })),
  { key: "notes", label: "תחושות, רעב ושובע" },
];

/** Sentinel the UI uses for "feedback on the whole day" (stored as null). */
export const DAY_TARGET = "__day__";

const MEAL_LABELS: Record<string, string> = Object.fromEntries(
  MEAL_SLOTS.map((s) => [s.key, s.label]),
);

/** Human label for a feedback target. null (or the day sentinel) = whole day. */
export function targetLabel(mealKey: string | null): string {
  if (mealKey === null || mealKey === DAY_TARGET) return "היום";
  return MEAL_LABELS[mealKey] ?? mealKey;
}

/** True for a meal key the client tracker actually exposes. */
export function isMealKey(value: string): boolean {
  return value in MEAL_LABELS;
}

/**
 * Normalize a target coming from the UI into the stored `meal_key`:
 * the day sentinel and unknown values collapse to null (whole day).
 */
export function toMealKey(target: string | null): string | null {
  if (target === null || target === DAY_TARGET) return null;
  return isMealKey(target) ? target : null;
}

/** Trim a feedback body; empty / whitespace-only becomes null (nothing to save). */
export function cleanBody(body: string | null | undefined): string | null {
  const trimmed = (body ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Group feedback rows by target key, so a day view can show each note next to
 * the meal it is about. Whole-day notes land under DAY_TARGET.
 */
export function groupByTarget(rows: Feedback[]): Record<string, Feedback[]> {
  const out: Record<string, Feedback[]> = {};
  for (const row of rows) {
    const key = row.meal_key ?? DAY_TARGET;
    (out[key] ??= []).push(row);
  }
  return out;
}

/**
 * Browser event fired after feedback is marked seen (detail: { count }), so the
 * nav's "new feedback" dot clears without re-rendering the layout.
 */
export const FEEDBACK_SEEN_EVENT = "elasticoach:feedback-seen";

/** True while the client has not seen this note yet (shows the "חדש" badge). */
export function isUnseen(row: Pick<Feedback, "seen_at">): boolean {
  return row.seen_at == null;
}

/** Ids of the rows the client has not seen yet, in input order. */
export function unseenIds(rows: Feedback[]): string[] {
  return rows.filter(isUnseen).map((r) => r.id);
}

/**
 * Feedback meal_key → the client journal's meal `type`
 * (app/client/journal.ts). The keys match except the snack slot, which the
 * journal calls "snack". "notes" is the feelings textarea, not a meal.
 */
const MEAL_KEY_TO_JOURNAL_TYPE: Record<string, string> = Object.fromEntries(
  JOURNAL_SLOTS.map((s) => [FEEDBACK_KEY_OF_SLOT[s.key], s.key]),
);

export interface JournalPlacement<T extends Feedback = Feedback> {
  /** Whole-day notes, shown at the top of the day. */
  day: T[];
  /** Meal notes keyed by the journal meal id they are shown after. */
  afterMeal: Record<string, T[]>;
  /** Notes on the feelings / hunger textarea. */
  notes: T[];
  /**
   * Meal notes with no matching meal in the journal (the client removed or
   * retyped it). Still shown, labeled, so no feedback is ever hidden.
   */
  unmatched: T[];
}

/**
 * Decide where each feedback note sits in the client's journal. A meal note
 * goes after the LAST journal meal of that type, so it reads after everything
 * the client wrote for that meal. Order within each bucket is preserved.
 */
export function placeInJournal<T extends Feedback>(
  rows: T[],
  meals: { id: string; type: string }[],
): JournalPlacement<T> {
  const lastMealOfType: Record<string, string> = {};
  for (const m of meals) lastMealOfType[m.type] = m.id;

  const out: JournalPlacement<T> = { day: [], afterMeal: {}, notes: [], unmatched: [] };
  for (const row of rows) {
    const key = row.meal_key;
    if (key === null || !isMealKey(key)) {
      out.day.push(row);
    } else if (key === "notes") {
      out.notes.push(row);
    } else {
      const mealId = lastMealOfType[MEAL_KEY_TO_JOURNAL_TYPE[key]];
      if (mealId) (out.afterMeal[mealId] ??= []).push(row);
      else out.unmatched.push(row);
    }
  }
  return out;
}

/**
 * Distinct dates (newest first) that still have unseen feedback, excluding the
 * day already on screen — for the "new feedback on other days" links.
 */
export function otherUnseenDates(
  rows: { date: string }[],
  currentDate: string,
): string[] {
  const dates = new Set<string>();
  for (const r of rows) if (r.date !== currentDate) dates.add(r.date);
  return [...dates].sort().reverse();
}
