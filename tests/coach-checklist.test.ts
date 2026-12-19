import { describe, expect, it } from "vitest";
import { coachChecklist, type ChecklistFacts } from "@/lib/coach-checklist";

const nothing: ChecklistFacts = {
  hasDefaultRules: false,
  mealCount: 0,
  publishedMenuCount: 0,
  clientLinkCount: 0,
};

const everything: ChecklistFacts = {
  hasDefaultRules: true,
  mealCount: 3,
  publishedMenuCount: 1,
  clientLinkCount: 2,
};

describe("coachChecklist", () => {
  it("a coach with nothing set up sees 4 open steps, in order, with links", () => {
    const s = coachChecklist(nothing);
    expect(s.steps.map((x) => x.id)).toEqual(["rules", "meals", "menu", "invite"]);
    expect(s.steps.every((x) => !x.done)).toBe(true);
    expect(s.steps.map((x) => x.href)).toEqual([
      "/coach/rules",
      "/coach/menus/new",
      "/coach/menus/new",
      "/coach",
    ]);
    expect(s.doneCount).toBe(0);
    expect(s.total).toBe(4);
    expect(s.allDone).toBe(false);
    expect(s.next?.id).toBe("rules");
  });

  it("everything set up → all done, no next step", () => {
    const s = coachChecklist(everything);
    expect(s.allDone).toBe(true);
    expect(s.doneCount).toBe(4);
    expect(s.next).toBeNull();
  });

  it("each fact checks off exactly its own step", () => {
    const cases: [Partial<ChecklistFacts>, string][] = [
      [{ hasDefaultRules: true }, "rules"],
      [{ mealCount: 1 }, "meals"],
      [{ publishedMenuCount: 1 }, "menu"],
      [{ clientLinkCount: 1 }, "invite"],
    ];
    for (const [patch, id] of cases) {
      const s = coachChecklist({ ...nothing, ...patch });
      expect(s.steps.filter((x) => x.done).map((x) => x.id)).toEqual([id]);
      expect(s.doneCount).toBe(1);
    }
  });

  it("next step is the first open one, even if a later one is done", () => {
    const s = coachChecklist({ ...nothing, hasDefaultRules: true, clientLinkCount: 1 });
    expect(s.next?.id).toBe("meals");
    expect(s.doneCount).toBe(2);
  });

  it("meals added but no menu published yet → next is publishing", () => {
    const s = coachChecklist({ ...nothing, hasDefaultRules: true, mealCount: 5 });
    expect(s.next?.id).toBe("menu");
  });

  it("only the last step open → next is invite", () => {
    const s = coachChecklist({ ...everything, clientLinkCount: 0 });
    expect(s.allDone).toBe(false);
    expect(s.next?.id).toBe("invite");
  });

  it("treats bad counts (negative, NaN, fractions below 1) as not done", () => {
    const s = coachChecklist({
      hasDefaultRules: false,
      mealCount: -1,
      publishedMenuCount: Number.NaN,
      clientLinkCount: 0.5,
    });
    expect(s.doneCount).toBe(0);
  });
});
