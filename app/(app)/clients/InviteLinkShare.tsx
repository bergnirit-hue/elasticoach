"use client";

import { useActionState, useRef, useState } from "react";
import { inviteShareText, whatsappShareUrl } from "@/lib/invite-link";
import { rotateInviteLink, type RotateState } from "./inviteLinkActions";

/**
 * EC-48 — show / copy / share the coach's invite link, and rotate it.
 * Whoever opens the link and signs in becomes a PENDING ('invited') client;
 * the coach sees nothing until that person accepts (EC-45).
 */
export function InviteLinkShare({ url }: { url: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [rotateState, rotate, rotating] = useActionState<RotateState, FormData>(
    rotateInviteLink,
    null,
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("הקישור הועתק.");
    } catch {
      // Clipboard API unavailable (e.g. non-secure context): select the text
      // so the coach can copy it manually.
      inputRef.current?.select();
      setCopyStatus("סמני את הקישור והעתיקי אותו ידנית.");
    }
  }

  function confirmRotate(e: React.FormEvent<HTMLFormElement>) {
    if (
      !window.confirm(
        "לחדש את הקישור? הקישור הנוכחי יפסיק לעבוד, גם אצל מי שכבר קיבל/ה אותו.",
      )
    ) {
      e.preventDefault();
    } else {
      setCopyStatus(null);
    }
  }

  // The most recent action wins: copying sets copyStatus; rotating clears it.
  const status = copyStatus ? { ok: true, message: copyStatus } : rotateState;

  return (
    <div className="rounded-card border border-line bg-surface shadow-card p-4 flex flex-col gap-3">
      <h2 className="font-bold">קישור הזמנה אישי</h2>
      <p className="text-sm text-ink-soft">
        שלחי את הקישור למתאמנים. מי שנכנס/ת דרכו ונרשמ/ת יופיע/תופיע אצלך
        ב&quot;ממתינים לאישור&quot;, ותוכלי לראות את הנתונים רק אחרי שיאשר/תאשר.
      </p>

      <label className="flex flex-col gap-1 text-sm">
        הקישור שלך
        <input
          ref={inputRef}
          type="text"
          readOnly
          dir="ltr"
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="rounded-sm border border-line bg-background p-2.5 text-start text-sm"
        />
      </label>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={copy}
          className="btn-brand px-4 py-2.5"
        >
          העתקת הקישור
        </button>
        <a
          href={whatsappShareUrl(inviteShareText(url))}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-sm border border-line px-4 py-2.5 font-medium hover:bg-surface-2"
        >
          שליחה בוואטסאפ
          <span className="sr-only"> (נפתח בחלון חדש)</span>
        </a>
        <form action={rotate} onSubmit={confirmRotate}>
          <button
            type="submit"
            disabled={rotating}
            className="rounded-sm border border-line px-4 py-2.5 font-medium hover:bg-surface-2 disabled:opacity-50"
          >
            {rotating ? "מחדשת…" : "חדשי קישור"}
          </button>
        </form>
      </div>

      <p
        role="status"
        className={`text-sm ${status && !status.ok ? "text-danger" : "text-good"}`}
      >
        {status?.message ?? ""}
      </p>
    </div>
  );
}
