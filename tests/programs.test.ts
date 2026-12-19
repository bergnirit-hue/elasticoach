import { describe, expect, it } from "vitest";
import { pickActiveProgram } from "@/lib/programs";
import { MEAL_SLOTS, MEAL_TYPES, SLOT_OF_TYPE } from "@/lib/menus/types";
import { MEAL_SLOTS as FEEDBACK_SLOTS } from "@/lib/feedback";
import { MEAL_TYPES as JOURNAL_TYPES } from "@/app/client/journal";
import { MEAL_TYPES as RULE_TYPES } from "@/lib/coach-rules";

describe("pickActiveProgram (EC-58: the menu follows the active enrollment)", () => {
  it("no enrollment → no program", () => {
    expect(pickActiveProgram([])).toBe(null);
  });
  it("the most recently started enrollment wins (moved on to an advanced program)", () => {
    expect(
      pickActiveProgram([
        { program_id: "basic", started_at: "2026-09-01T00:00:00Z", created_at: "2026-09-01T00:00:00Z" },
        { program_id: "advanced", started_at: "2026-12-01T00:00:00Z", created_at: "2026-11-30T00:00:00Z" },
      ]),
    ).toBe("advanced");
  });
  it("falls back to created_at when not started", () => {
    expect(
      pickActiveProgram([
        { program_id: "a", started_at: null, created_at: "2026-01-01T00:00:00Z" },
        { program_id: "b", started_at: null, created_at: "2026-02-01T00:00:00Z" },
      ]),
    ).toBe("b");
  });
});

describe("meal kinds are defined in one place (EC-58)", () => {
  it("every menu meal type maps to a journal slot", () => {
    const slots = MEAL_SLOTS.map((s) => s.key) as string[];
    for (const t of MEAL_TYPES) expect(slots).toContain(SLOT_OF_TYPE[t]);
  });
  it("the journal, coach rules and feedback use the shared definitions", () => {
    expect(JOURNAL_TYPES).toBe(MEAL_SLOTS);
    expect(RULE_TYPES).toBe(MEAL_TYPES);
    expect(FEEDBACK_SLOTS.map((s) => s.label).slice(0, MEAL_SLOTS.length)).toEqual(
      MEAL_SLOTS.map((s) => s.label),
    );
  });
});
