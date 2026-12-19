/**
 * Shared menu types (EC-11 / EC-12). Kept DB-free so the availability logic and
 * the import parser can be unit-tested without Supabase.
 *
 * Values mirror the Postgres enums in supabase/migrations/0003_ec11_ec12_menus.sql.
 */

/** Meal slot in a day. Matches the `meal_type` enum. */
export type MealType =
  | "breakfast"
  | "lunch-carb"
  | "lunch-protein"
  | "dinner"
  | "snack";

export const MEAL_TYPES: readonly MealType[] = [
  "breakfast",
  "lunch-carb",
  "lunch-protein",
  "dinner",
  "snack",
] as const;

/** How a coach exposes menus to a client. Matches the `menu_policy` enum. */
export type MenuPolicy = "fixed" | "rotating" | "cumulative" | "full_pool";

export const MENU_POLICIES: readonly MenuPolicy[] = [
  "fixed",
  "rotating",
  "cumulative",
  "full_pool",
] as const;

export const DEFAULT_MENU_POLICY: MenuPolicy = "fixed";

/** Hebrew labels for each meal type, for the client-facing daily plan (EC-13). */
export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: "ארוחת בוקר",
  "lunch-carb": "צהריים · פחמימה",
  "lunch-protein": "צהריים · חלבון",
  dinner: "ארוחת ערב",
  snack: "ארוחת ביניים",
};

/**
 * EC-58 — the ONE place meal kinds are defined. Two levels:
 *  - MealType (above): a dish in a menu / the library, e.g. "lunch-carb".
 *  - MealSlot (below): a meal of the day as the client logs it in her journal
 *    (EC-14). Lunch is one slot made of several meal types.
 * The coach rules, the journal and coach feedback all derive from these.
 */
export const MEAL_SLOTS = [
  { key: "breakfast", label: "בוקר" },
  { key: "lunch", label: "צהריים" },
  { key: "dinner", label: "ערב" },
  { key: "snack", label: "ביניים" },
] as const;

export type MealSlot = (typeof MEAL_SLOTS)[number]["key"];

/** Which journal slot each menu meal type is eaten in. */
export const SLOT_OF_TYPE: Record<MealType, MealSlot> = {
  breakfast: "breakfast",
  "lunch-carb": "lunch",
  "lunch-protein": "lunch",
  dinner: "dinner",
  snack: "snack",
};

/** A meal as stored in the library. Macros are optional. */
export interface Meal {
  id: string;
  type: MealType;
  text: string;
  recipeUrl?: string | null;
  proteinG?: number | null;
  carbG?: number | null;
  fatG?: number | null;
}
