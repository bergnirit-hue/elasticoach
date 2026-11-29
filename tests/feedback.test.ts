import { describe, expect, it } from "vitest";
import {
  cleanBody,
  DAY_TARGET,
  groupByTarget,
  isMealKey,
  isUnseen,
  otherUnseenDates,
  placeInJournal,
  targetLabel,
  unseenIds,
  toMealKey,
  type Feedback,
} from "@/lib/feedback";

function fb(partial: Partial<Feedback>): Feedback {
  return {
    id: "id",
    coach_id: "coach",
    client_id: "client",
    date: "2026-11-02",
    meal_key: null,
    body: "טוב מאוד",
    ...partial,
  };
}

describe("feedback — targets", () => {
  it("labels the whole day for null and the day sentinel", () => {
    expect(targetLabel(null)).toBe("היום");
    expect(targetLabel(DAY_TARGET)).toBe("היום");
  });

  it("labels a known meal slot in Hebrew", () => {
    expect(targetLabel("breakfast")).toBe("בוקר");
    expect(targetLabel("notes")).toBe("תחושות, רעב ושובע");
  });

  it("falls back to the raw key for an unknown slot", () => {
    expect(targetLabel("brunch")).toBe("brunch");
  });

  it("recognizes only real meal keys", () => {
    expect(isMealKey("lunch")).toBe(true);
    expect(isMealKey("brunch")).toBe(false);
    expect(isMealKey(DAY_TARGET)).toBe(false);
  });

  it("normalizes a UI target into a stored meal_key", () => {
    expect(toMealKey(DAY_TARGET)).toBeNull();
    expect(toMealKey(null)).toBeNull();
    expect(toMealKey("dinner")).toBe("dinner");
    expect(toMealKey("brunch")).toBeNull();
  });
});

describe("feedback — cleanBody", () => {
  it("trims and keeps real content", () => {
    expect(cleanBody("  מעולה  ")).toBe("מעולה");
  });

  it("returns null for empty / whitespace / nullish", () => {
    expect(cleanBody("")).toBeNull();
    expect(cleanBody("   ")).toBeNull();
    expect(cleanBody(null)).toBeNull();
    expect(cleanBody(undefined)).toBeNull();
  });
});

describe("feedback — groupByTarget", () => {
  it("buckets whole-day notes under the day sentinel and meals by key", () => {
    const rows = [
      fb({ id: "1", meal_key: null }),
      fb({ id: "2", meal_key: "breakfast" }),
      fb({ id: "3", meal_key: "breakfast" }),
      fb({ id: "4", meal_key: "dinner" }),
    ];
    const grouped = groupByTarget(rows);
    expect(grouped[DAY_TARGET].map((r) => r.id)).toEqual(["1"]);
    expect(grouped.breakfast.map((r) => r.id)).toEqual(["2", "3"]);
    expect(grouped.dinner.map((r) => r.id)).toEqual(["4"]);
    expect(grouped.lunch).toBeUndefined();
  });

  it("returns an empty object for no rows", () => {
    expect(groupByTarget([])).toEqual({});
  });
});

describe("feedback — seen / unseen (EC-16 client side)", () => {
  it("treats null or missing seen_at as unseen", () => {
    expect(isUnseen(fb({ seen_at: null }))).toBe(true);
    expect(isUnseen(fb({}))).toBe(true);
    expect(isUnseen(fb({ seen_at: "2026-11-29T08:00:00Z" }))).toBe(false);
  });

  it("lists only unseen ids, in order", () => {
    const rows = [
      fb({ id: "a", seen_at: null }),
      fb({ id: "b", seen_at: "2026-11-29T08:00:00Z" }),
      fb({ id: "c" }),
    ];
    expect(unseenIds(rows)).toEqual(["a", "c"]);
    expect(unseenIds([])).toEqual([]);
  });
});

describe("feedback — placeInJournal", () => {
  const meals = [
    { id: "m1", type: "breakfast" },
    { id: "m2", type: "lunch" },
    { id: "m3", type: "breakfast" },
    { id: "m4", type: "snack" },
  ];

  it("puts whole-day notes in the day bucket", () => {
    const p = placeInJournal([fb({ id: "d", meal_key: null })], meals);
    expect(p.day.map((r) => r.id)).toEqual(["d"]);
    expect(p.afterMeal).toEqual({});
  });

  it("puts a meal note after the LAST journal meal of that type", () => {
    const p = placeInJournal(
      [fb({ id: "x", meal_key: "breakfast" }), fb({ id: "y", meal_key: "breakfast" })],
      meals,
    );
    expect(p.afterMeal.m3.map((r) => r.id)).toEqual(["x", "y"]);
    expect(p.afterMeal.m1).toBeUndefined();
  });

  it("maps the feedback 'snacks' slot to the journal 'snack' type", () => {
    const p = placeInJournal([fb({ id: "s", meal_key: "snacks" })], meals);
    expect(p.afterMeal.m4.map((r) => r.id)).toEqual(["s"]);
  });

  it("routes 'notes' feedback to the feelings textarea", () => {
    const p = placeInJournal([fb({ id: "n", meal_key: "notes" })], meals);
    expect(p.notes.map((r) => r.id)).toEqual(["n"]);
  });

  it("keeps a meal note with no matching meal as unmatched (never hidden)", () => {
    const p = placeInJournal([fb({ id: "u", meal_key: "dinner" })], meals);
    expect(p.unmatched.map((r) => r.id)).toEqual(["u"]);
    const empty = placeInJournal([fb({ id: "u", meal_key: "lunch" })], []);
    expect(empty.unmatched.map((r) => r.id)).toEqual(["u"]);
  });

  it("treats an unknown meal_key as whole-day", () => {
    const p = placeInJournal([fb({ id: "z", meal_key: "brunch" })], meals);
    expect(p.day.map((r) => r.id)).toEqual(["z"]);
  });

  it("places every row exactly once", () => {
    const rows = [
      fb({ id: "1", meal_key: null }),
      fb({ id: "2", meal_key: "lunch" }),
      fb({ id: "3", meal_key: "dinner" }),
      fb({ id: "4", meal_key: "notes" }),
    ];
    const p = placeInJournal(rows, meals);
    const placed = [
      ...p.day,
      ...p.notes,
      ...p.unmatched,
      ...Object.values(p.afterMeal).flat(),
    ].map((r) => r.id);
    expect(placed.sort()).toEqual(["1", "2", "3", "4"]);
  });
});

describe("feedback — otherUnseenDates", () => {
  it("returns distinct dates newest first, excluding the current day", () => {
    const rows = [
      { date: "2026-11-20" },
      { date: "2026-11-28" },
      { date: "2026-11-29" },
      { date: "2026-11-20" },
    ];
    expect(otherUnseenDates(rows, "2026-11-29")).toEqual([
      "2026-11-28",
      "2026-11-20",
    ]);
  });

  it("is empty when the only unseen feedback is on screen", () => {
    expect(otherUnseenDates([{ date: "2026-11-29" }], "2026-11-29")).toEqual([]);
  });
});
