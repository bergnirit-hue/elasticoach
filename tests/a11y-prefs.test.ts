import { describe, expect, it } from "vitest";
import {
  A11Y_BOOT_SCRIPT,
  A11Y_STORAGE_KEY,
  DEFAULT_PREFS,
  MAX_TEXT_STEP,
  clampStep,
  isDefault,
  parsePrefs,
  prefsToAttributes,
  type A11yPrefs,
} from "@/lib/a11y/prefs";

describe("parsePrefs", () => {
  it("returns defaults for empty or malformed storage", () => {
    for (const raw of [null, undefined, "", "not json", "null", "42", '"x"', "[]"]) {
      expect(parsePrefs(raw)).toEqual(DEFAULT_PREFS);
    }
  });

  it("keeps only valid booleans and clamps the text step", () => {
    expect(
      parsePrefs(
        JSON.stringify({ textStep: 99, contrast: true, links: "yes", stopMotion: 1, readableFont: true }),
      ),
    ).toEqual({ textStep: MAX_TEXT_STEP, contrast: true, links: false, stopMotion: false, readableFont: true });
  });

  it("round-trips a saved value", () => {
    const p: A11yPrefs = { textStep: 2, contrast: false, links: true, stopMotion: true, readableFont: false };
    expect(parsePrefs(JSON.stringify(p))).toEqual(p);
  });
});

describe("clampStep", () => {
  it("clamps and rounds", () => {
    expect(clampStep(-3)).toBe(0);
    expect(clampStep(1.4)).toBe(1);
    expect(clampStep(NaN)).toBe(0);
    expect(clampStep("2")).toBe(0);
    expect(clampStep(MAX_TEXT_STEP + 5)).toBe(MAX_TEXT_STEP);
  });
});

describe("isDefault / prefsToAttributes", () => {
  it("defaults map to no attributes", () => {
    expect(isDefault(DEFAULT_PREFS)).toBe(true);
    expect(Object.values(prefsToAttributes(DEFAULT_PREFS)).every((v) => v === null)).toBe(true);
  });

  it("each option maps to its attribute", () => {
    const attrs = prefsToAttributes({ textStep: 3, contrast: true, links: true, stopMotion: true, readableFont: true });
    expect(attrs).toEqual({
      "data-a11y-text": "3",
      "data-a11y-contrast": "on",
      "data-a11y-links": "on",
      "data-a11y-motion": "off",
      "data-a11y-font": "readable",
    });
  });
});

/** Run the inline boot script against a fake document + localStorage. */
function runBoot(stored: string | null): Record<string, string> {
  const set: Record<string, string> = {};
  const document = { documentElement: { setAttribute: (k: string, v: string) => (set[k] = v) } };
  const localStorage = { getItem: (k: string) => (k === A11Y_STORAGE_KEY ? stored : null) };
  new Function("document", "localStorage", A11Y_BOOT_SCRIPT)(document, localStorage);
  return set;
}

describe("A11Y_BOOT_SCRIPT", () => {
  const cases: (string | null)[] = [
    null,
    "garbage",
    JSON.stringify({ textStep: 2, contrast: true }),
    JSON.stringify({ textStep: 99, links: true, stopMotion: true, readableFont: true }),
    JSON.stringify({ textStep: "3", contrast: "true" }),
  ];

  it.each(cases)("matches parsePrefs + prefsToAttributes for %s", (raw) => {
    const expected = Object.fromEntries(
      Object.entries(prefsToAttributes(parsePrefs(raw))).filter(([, v]) => v !== null),
    );
    expect(runBoot(raw)).toEqual(expected);
  });
});
