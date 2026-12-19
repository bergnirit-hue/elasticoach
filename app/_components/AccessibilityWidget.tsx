"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  A11Y_STORAGE_KEY,
  DEFAULT_PREFS,
  MAX_TEXT_STEP,
  TEXT_SCALE_STEPS,
  applyPrefs,
  clampStep,
  isDefault,
  parsePrefs,
  type A11yPrefs,
  type A11yToggle,
} from "@/lib/a11y/prefs";

/**
 * Floating accessibility menu shown on every page (mounted in the root layout).
 * Our own code, no third-party script: choices are stored only in this
 * browser's localStorage and applied as data-* attributes on <html>, which
 * globals.css reads. Complements (does not replace) the app's built-in
 * accessibility: semantic markup, focus styles, reduced-motion support.
 */

const TOGGLES: { key: A11yToggle; label: string; hint: string }[] = [
  { key: "contrast", label: "ניגודיות גבוהה", hint: "טקסט כהה על רקע בהיר עם מסגרות ברורות" },
  { key: "links", label: "הדגשת קישורים", hint: "קו תחתון ורקע צהוב לכל קישור" },
  { key: "stopMotion", label: "עצירת אנימציות", hint: "מבטל תנועה ומעברים במסך" },
  { key: "readableFont", label: "גופן קריא", hint: "גופן פשוט עם ריווח שורות רחב" },
];

function readStored(): A11yPrefs {
  try {
    return parsePrefs(window.localStorage.getItem(A11Y_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function persist(p: A11yPrefs) {
  applyPrefs(p, document.documentElement);
  try {
    if (isDefault(p)) window.localStorage.removeItem(A11Y_STORAGE_KEY);
    else window.localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Storage blocked (private mode etc.) — the choice still applies to this page.
  }
}

export function AccessibilityWidget() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<A11yPrefs>(DEFAULT_PREFS);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const panelId = useId();
  const headingId = useId();

  function update(next: A11yPrefs) {
    setPrefs(next);
    persist(next);
  }

  function openPanel() {
    // Read on open (not on mount) so server and client render the same markup.
    setPrefs(readStored());
    setOpen(true);
  }

  function closePanel(returnFocus = true) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  // Move focus into the panel when it opens.
  useEffect(() => {
    if (open) headingRef.current?.focus();
  }, [open]);

  // Close on outside click (focus stays where the user clicked).
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const percent = TEXT_SCALE_STEPS[prefs.textStep];

  return (
    <div className="ec-a11y" data-ec-a11y-widget>
      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-labelledby={headingId}
          className="ec-a11y-panel"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              closePanel();
            }
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id={headingId}
              ref={headingRef}
              tabIndex={-1}
              className="font-display text-lg"
            >
              נגישות
            </h2>
            <button
              type="button"
              onClick={() => closePanel()}
              className="ec-a11y-icon-btn"
              aria-label="סגירת תפריט הנגישות"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>

          <div role="group" aria-labelledby={`${headingId}-text`} className="ec-a11y-row">
            <span id={`${headingId}-text`} className="whitespace-nowrap font-semibold">
              גודל טקסט
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="ec-a11y-icon-btn"
                aria-label="הקטנת טקסט"
                disabled={prefs.textStep === 0}
                onClick={() => update({ ...prefs, textStep: clampStep(prefs.textStep - 1) })}
              >
                <span aria-hidden="true">א−</span>
              </button>
              <output aria-live="polite" className="min-w-12 text-center tabular-nums">
                {percent}%
              </output>
              <button
                type="button"
                className="ec-a11y-icon-btn"
                aria-label="הגדלת טקסט"
                disabled={prefs.textStep === MAX_TEXT_STEP}
                onClick={() => update({ ...prefs, textStep: clampStep(prefs.textStep + 1) })}
              >
                <span aria-hidden="true">א+</span>
              </button>
            </div>
          </div>

          <ul className="flex flex-col gap-2">
            {TOGGLES.map(({ key, label, hint }) => {
              const on = prefs[key];
              const hintId = `${headingId}-${key}`;
              return (
                <li key={key}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-describedby={hintId}
                    className="ec-a11y-toggle"
                    onClick={() => update({ ...prefs, [key]: !on })}
                  >
                    <span className="flex flex-col items-start text-start">
                      <span className="font-semibold">{label}</span>
                      <span id={hintId} className="text-sm text-ink-soft">
                        {hint}
                      </span>
                    </span>
                    <span className="ec-a11y-switch" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            className="ec-a11y-reset"
            disabled={isDefault(prefs)}
            onClick={() => update({ ...DEFAULT_PREFS })}
          >
            איפוס הגדרות נגישות
          </button>
        </div>
      )}

      <button
        ref={triggerRef}
        type="button"
        className="ec-a11y-trigger"
        aria-label="תפריט נגישות"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? closePanel(false) : openPanel())}
      >
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false">
          <circle cx="12" cy="4" r="2" fill="currentColor" />
          <path
            d="M4 8.5c2.6.8 5.3 1.2 8 1.2s5.4-.4 8-1.2M12 9.7V15m0 0-3 6m3-6 3 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}
