"use client";

import { useEffect, useRef } from "react";
import { coachLabel } from "@/lib/invites";
import {
  FEEDBACK_SEEN_EVENT,
  isMealKey,
  isUnseen,
  targetLabel,
  type Feedback,
} from "@/lib/feedback";
import { markFeedbackSeen } from "./feedbackActions";

/** A feedback row as the client sees it: plus the writing coach's name. */
export type ClientFeedback = Feedback & { coach_name: string | null };

/*
 * Batch "seen" marks: several notes usually scroll into view together, so
 * collect ids for a moment and send one request. `sent` dedupes across
 * re-renders / strict-mode double effects for the lifetime of the page.
 */
const pending = new Set<string>();
const sent = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function queueSeen(id: string) {
  if (sent.has(id)) return;
  sent.add(id);
  pending.add(id);
  if (timer) return;
  timer = setTimeout(async () => {
    timer = null;
    const ids = [...pending];
    pending.clear();
    const count = await markFeedbackSeen(ids).catch(() => 0);
    // Release the ids either way: on failure the next view retries, and on
    // success a later view only re-queues if the coach edited the note (the
    // DB then resets seen_at, so it is genuinely new again).
    for (const x of ids) sent.delete(x);
    if (count > 0) {
      window.dispatchEvent(new CustomEvent(FEEDBACK_SEEN_EVENT, { detail: { count } }));
    }
  }, 600);
}

/**
 * EC-16 — one coach note on the client's day. Unseen notes carry a "חדש"
 * badge; once at least half the note has been on screen it is marked seen in
 * the DB. The badge stays for this view and is gone on the next one.
 */
export function FeedbackNote({ item }: { item: ClientFeedback }) {
  const ref = useRef<HTMLDivElement>(null);
  const unseen = isUnseen(item);

  useEffect(() => {
    if (!unseen) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      queueSeen(item.id);
      return;
    }
    // "Viewed" = half the note is on screen, or (for a note taller than two
    // screens, which can never be 50% visible) it fills half the viewport.
    const io = new IntersectionObserver(
      (entries) => {
        const viewed = entries.some(
          (e) =>
            e.isIntersecting &&
            (e.intersectionRatio >= 0.5 ||
              (e.rootBounds !== null &&
                e.intersectionRect.height >= e.rootBounds.height / 2)),
        );
        if (viewed) {
          queueSeen(item.id);
          io.disconnect();
        }
      },
      { threshold: [0, 0.1, 0.25, 0.5] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [item.id, unseen]);

  return (
    <div
      ref={ref}
      className="flex flex-col gap-1 rounded-sm border border-line border-s-4 border-s-brand bg-brand-soft p-3"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <span className="font-medium text-ink">
          משוב מ{coachLabel(item.coach_name)}
          {item.meal_key !== null &&
            isMealKey(item.meal_key) &&
            ` · ${targetLabel(item.meal_key)}`}
        </span>
        {unseen && (
          <span className="rounded-pill bg-ink px-2 py-0.5 text-[11px] font-semibold text-surface">
            חדש
          </span>
        )}
      </div>
      <p className="whitespace-pre-wrap text-sm">{item.body}</p>
    </div>
  );
}
