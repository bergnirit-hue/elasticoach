import { describe, expect, it } from "vitest";
import {
  ageFromBirthYear,
  firstIncompleteRequired,
  hasAnyYes,
  isNameDone,
  needsOnboarding,
  nextStep,
  parseDeclaration,
  parseDisplayName,
  parseProfileAnswers,
  parseStep,
  prevStep,
  resolveStep,
  visibleSteps,
  type OnboardingState,
} from "@/lib/onboarding/steps";
import {
  HEALTH_CONSENT_VERSION,
  HEALTH_DECLARATION_ITEMS,
  HEALTH_DECLARATION_VERSION,
  TEXTS_ARE_DRAFT,
} from "@/lib/onboarding/texts";

const V = { consent: "c-2", declaration: "d-2" };

const fresh = (over: Partial<OnboardingState> = {}): OnboardingState => ({
  displayName: "user@example.com", // signup trigger default
  email: "user@example.com",
  consentVersions: [],
  declarationVersions: [],
  settings: null,
  hasPendingInvite: false,
  completedAt: null,
  ...over,
});

const settings = {
  birth_year: 1990,
  start_weight: 80,
  goal_weight: 70,
  start_date: "2026-11-29",
};

const complete = (over: Partial<OnboardingState> = {}) =>
  fresh({
    displayName: "נירית",
    consentVersions: ["c-2"],
    declarationVersions: ["d-2"],
    settings,
    completedAt: "2026-11-29T10:00:00Z",
    ...over,
  });

describe("isNameDone", () => {
  it("rejects the email default and empty names", () => {
    expect(isNameDone("user@example.com", "user@example.com")).toBe(false);
    expect(isNameDone("USER@example.com ", "user@example.com")).toBe(false);
    expect(isNameDone("", "a@b.c")).toBe(false);
    expect(isNameDone(null, "a@b.c")).toBe(false);
    expect(isNameDone("   ", null)).toBe(false);
  });
  it("accepts a real name", () => {
    expect(isNameDone("דנה", "dana@example.com")).toBe(true);
  });
});

describe("step completion", () => {
  it("walks the required steps in order", () => {
    let s = fresh();
    expect(firstIncompleteRequired(s, V)).toBe("name");
    s = { ...s, displayName: "דנה" };
    expect(firstIncompleteRequired(s, V)).toBe("consent");
    s = { ...s, consentVersions: ["c-2"] };
    expect(firstIncompleteRequired(s, V)).toBe("profile");
    s = { ...s, settings };
    expect(firstIncompleteRequired(s, V)).toBe("declaration");
    s = { ...s, declarationVersions: ["d-2"] };
    expect(firstIncompleteRequired(s, V)).toBeNull();
  });

  it("profile needs birth year, both weights and a start date", () => {
    const s = fresh({ displayName: "דנה", consentVersions: ["c-2"] });
    expect(
      firstIncompleteRequired({ ...s, settings: { ...settings, birth_year: null } }, V),
    ).toBe("profile");
    expect(
      firstIncompleteRequired({ ...s, settings: { ...settings, goal_weight: null } }, V),
    ).toBe("profile");
  });

  it("only the CURRENT consent / declaration version counts", () => {
    const s = fresh({
      displayName: "דנה",
      consentVersions: ["c-1"],
      declarationVersions: ["d-1"],
      settings,
    });
    expect(firstIncompleteRequired(s, V)).toBe("consent");
    expect(firstIncompleteRequired({ ...s, consentVersions: ["c-1", "c-2"] }, V)).toBe(
      "declaration",
    );
  });
});

describe("needsOnboarding (the app gate)", () => {
  it("gates a brand-new user", () => {
    expect(needsOnboarding(fresh(), V)).toBe(true);
  });
  it("gates until the completion marker is set, even with all data present", () => {
    expect(needsOnboarding(complete({ completedAt: null }), V)).toBe(true);
  });
  it("lets a fully onboarded user through", () => {
    expect(needsOnboarding(complete(), V)).toBe(false);
  });
  it("re-gates a completed user when the consent version is bumped", () => {
    expect(needsOnboarding(complete({ consentVersions: ["c-1"] }), V)).toBe(true);
  });
  it("re-gates a completed user when the declaration version is bumped", () => {
    expect(needsOnboarding(complete({ declarationVersions: ["d-1"] }), V)).toBe(true);
  });
  it("does not trust the completion marker for the legal parts", () => {
    // e.g. onboarding_completed_at set by hand without consent on record
    expect(needsOnboarding(complete({ consentVersions: [] }), V)).toBe(true);
  });
});

describe("resolveStep / navigation", () => {
  it("sends a new user to the first step", () => {
    expect(resolveStep(null, fresh(), V)).toBe("name");
  });
  it("cannot skip ahead of an incomplete required step", () => {
    const s = fresh({ displayName: "דנה" });
    expect(resolveStep("declaration", s, V)).toBe("consent");
    expect(resolveStep("done", s, V)).toBe("consent");
  });
  it("can go back to an earlier step", () => {
    const s = fresh({ displayName: "דנה", consentVersions: ["c-2"] });
    expect(resolveStep("name", s, V)).toBe("name");
    expect(resolveStep("consent", s, V)).toBe("consent");
  });
  it("lands on the optional photo step once required steps are done", () => {
    const s = complete({ completedAt: null });
    expect(resolveStep(null, s, V)).toBe("photo");
    expect(resolveStep("done", s, V)).toBe("done");
  });
  it("resumes the exact step from the URL after a refresh", () => {
    const s = complete({ completedAt: null, hasPendingInvite: true });
    expect(resolveStep("invite", s, V)).toBe("invite");
  });
  it("exits to the app when fully onboarded and no step is requested", () => {
    expect(resolveStep(null, complete(), V)).toBe("exit");
  });
  it("routes a version bump straight to the stale legal step", () => {
    expect(resolveStep(null, complete({ consentVersions: ["c-1"] }), V)).toBe("consent");
  });
  it("hides the invite step when there is no pending invite", () => {
    const s = complete({ completedAt: null });
    expect(visibleSteps(s)).not.toContain("invite");
    // e.g. a refresh on ?step=invite after the last invite was answered
    expect(resolveStep("invite", s, V)).toBe("done");
    expect(nextStep("photo", s)).toBe("done");
    expect(prevStep("done", s)).toBe("photo");
  });
  it("shows the invite step between photo and done when one is pending", () => {
    const s = complete({ completedAt: null, hasPendingInvite: true });
    expect(nextStep("photo", s)).toBe("invite");
    expect(nextStep("invite", s)).toBe("done");
    expect(prevStep("done", s)).toBe("invite");
  });
  it("has no back step on the first step", () => {
    expect(prevStep("name", fresh())).toBeNull();
  });
  it("parseStep accepts only known steps", () => {
    expect(parseStep("consent")).toBe("consent");
    expect(parseStep("admin")).toBeNull();
    expect(parseStep(undefined)).toBeNull();
    expect(parseStep(["name"])).toBeNull();
  });
});

describe("parseDisplayName", () => {
  it("trims and collapses whitespace", () => {
    expect(parseDisplayName("  דנה   כהן ")).toEqual({ ok: true, value: "דנה כהן" });
  });
  it("rejects too short, too long, emails and non-strings", () => {
    expect(parseDisplayName("a").ok).toBe(false);
    expect(parseDisplayName("x".repeat(61)).ok).toBe(false);
    expect(parseDisplayName("me@example.com").ok).toBe(false);
    expect(parseDisplayName(null).ok).toBe(false);
  });
});

describe("parseProfileAnswers", () => {
  const good = {
    birth_year: "1990",
    start_weight: "82.5",
    goal_weight: "70",
    start_date: "2026-11-29",
    water_goal_ml: "2500",
  };
  it("parses valid answers", () => {
    expect(parseProfileAnswers(good, 2026)).toEqual({
      ok: true,
      value: {
        birth_year: 1990,
        start_weight: 82.5,
        goal_weight: 70,
        start_date: "2026-11-29",
        water_goal_ml: 2500,
      },
    });
  });
  it.each([
    ["birth_year", ""],
    ["birth_year", "1990.5"],
    ["birth_year", "2030"],
    ["birth_year", "1800"],
    ["start_weight", ""],
    ["start_weight", "5"],
    ["goal_weight", "abc"],
    ["goal_weight", "1000"],
    ["start_date", "29/11/2026"],
    ["start_date", "2026-13-45"],
    ["start_date", "2026-02-31"],
    ["water_goal_ml", "0"],
    ["water_goal_ml", "99999"],
  ])("rejects %s = %j", (key, value) => {
    expect(parseProfileAnswers({ ...good, [key]: value }, 2026).ok).toBe(false);
  });
  it("derives age from birth year", () => {
    expect(ageFromBirthYear(1990, 2026)).toBe(36);
  });
});

describe("parseDeclaration", () => {
  const keys = ["a", "b"];
  it("parses yes/no answers, checkbox and signature", () => {
    expect(
      parseDeclaration(
        { answers: { a: "yes", b: "no" }, signature: " דנה  כהן ", confirmed: "on" },
        keys,
      ),
    ).toEqual({ ok: true, value: { answers: { a: true, b: false }, signature: "דנה כהן" } });
  });
  it("requires every item answered", () => {
    expect(
      parseDeclaration({ answers: { a: "yes" }, signature: "דנה", confirmed: "on" }, keys).ok,
    ).toBe(false);
    expect(
      parseDeclaration(
        { answers: { a: "yes", b: "maybe" }, signature: "דנה", confirmed: "on" },
        keys,
      ).ok,
    ).toBe(false);
  });
  it("requires the checkbox and a signature", () => {
    const answers = { a: "no", b: "no" };
    expect(parseDeclaration({ answers, signature: "דנה", confirmed: null }, keys).ok).toBe(false);
    expect(parseDeclaration({ answers, signature: " ", confirmed: "on" }, keys).ok).toBe(false);
  });
  it("ignores answers for keys outside the current version", () => {
    const res = parseDeclaration(
      { answers: { a: "no", b: "no", injected: "yes" }, signature: "דנה", confirmed: "on" },
      keys,
    );
    expect(res.ok && Object.keys(res.value.answers)).toEqual(["a", "b"]);
  });
  it("hasAnyYes", () => {
    expect(hasAnyYes({ a: false, b: true })).toBe(true);
    expect(hasAnyYes({ a: false })).toBe(false);
  });
});

describe("onboarding texts", () => {
  it("are versioned and still marked as drafts (until EC-5)", () => {
    expect(HEALTH_CONSENT_VERSION).toMatch(/draft/);
    expect(HEALTH_DECLARATION_VERSION).toMatch(/draft/);
    expect(TEXTS_ARE_DRAFT).toBe(true);
  });
  it("versions fit the DB check (1..64 chars)", () => {
    for (const v of [HEALTH_CONSENT_VERSION, HEALTH_DECLARATION_VERSION]) {
      expect(v.length).toBeGreaterThan(0);
      expect(v.length).toBeLessThanOrEqual(64);
    }
  });
  it("declaration item keys are unique", () => {
    const keys = HEALTH_DECLARATION_ITEMS.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
