/**
 * Accessibility widget preferences (IS 5568 / WCAG 2.0 AA complement).
 *
 * Pure, framework-free logic so it can be unit-tested and reused by the
 * pre-paint inline script in the root layout. Preferences live only in the
 * browser's localStorage: nothing is sent to a server or a third party.
 */

export const A11Y_STORAGE_KEY = "ec-a11y-prefs";

/** 0 = default size; each step enlarges the root font size. */
export const TEXT_SCALE_STEPS = [100, 112.5, 125, 150] as const;
export const MAX_TEXT_STEP = TEXT_SCALE_STEPS.length - 1;

export type A11yPrefs = {
  textStep: number;
  contrast: boolean;
  links: boolean;
  stopMotion: boolean;
  readableFont: boolean;
};

export const DEFAULT_PREFS: A11yPrefs = {
  textStep: 0,
  contrast: false,
  links: false,
  stopMotion: false,
  readableFont: false,
};

export type A11yToggle = Exclude<keyof A11yPrefs, "textStep">;

/** Parse whatever is in storage; anything malformed falls back to defaults. */
export function parsePrefs(raw: string | null | undefined): A11yPrefs {
  if (!raw) return { ...DEFAULT_PREFS };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_PREFS };
  }
  if (!data || typeof data !== "object") return { ...DEFAULT_PREFS };
  const d = data as Record<string, unknown>;
  return {
    textStep: clampStep(d.textStep),
    contrast: d.contrast === true,
    links: d.links === true,
    stopMotion: d.stopMotion === true,
    readableFont: d.readableFont === true,
  };
}

export function clampStep(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(MAX_TEXT_STEP, Math.max(0, Math.round(value)));
}

export function isDefault(p: A11yPrefs): boolean {
  return (
    p.textStep === 0 && !p.contrast && !p.links && !p.stopMotion && !p.readableFont
  );
}

/**
 * The data-* attributes to set on <html>. A value of null means "remove".
 * CSS in globals.css keys off these attributes.
 */
export function prefsToAttributes(p: A11yPrefs): Record<string, string | null> {
  return {
    "data-a11y-text": p.textStep > 0 ? String(p.textStep) : null,
    "data-a11y-contrast": p.contrast ? "on" : null,
    "data-a11y-links": p.links ? "on" : null,
    "data-a11y-motion": p.stopMotion ? "off" : null,
    "data-a11y-font": p.readableFont ? "readable" : null,
  };
}

export function applyPrefs(p: A11yPrefs, root: HTMLElement): void {
  for (const [name, value] of Object.entries(prefsToAttributes(p))) {
    if (value === null) root.removeAttribute(name);
    else root.setAttribute(name, value);
  }
}

/**
 * Tiny script inlined in <head> so saved choices apply before first paint
 * (no flash of small text / low contrast). Mirrors parsePrefs +
 * prefsToAttributes; kept in sync by a unit test.
 */
export const A11Y_BOOT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(
  A11Y_STORAGE_KEY,
)})||"null");if(!p||typeof p!=="object")return;var r=document.documentElement;var s=Math.round(p.textStep);if(typeof p.textStep==="number"&&s>0)r.setAttribute("data-a11y-text",String(Math.min(${MAX_TEXT_STEP},s)));if(p.contrast===true)r.setAttribute("data-a11y-contrast","on");if(p.links===true)r.setAttribute("data-a11y-links","on");if(p.stopMotion===true)r.setAttribute("data-a11y-motion","off");if(p.readableFont===true)r.setAttribute("data-a11y-font","readable");}catch(e){}})();`;
