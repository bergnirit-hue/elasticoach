import Link from "next/link";
import { hebrewLongDate } from "@/lib/date";
import { FeedbackNote, type ClientFeedback } from "./FeedbackNote";

/**
 * EC-16 — coach feedback on the whole day, at the top of the client's day,
 * plus links to other days that still have unseen feedback (so a note written
 * on yesterday's journal is not missed). Renders nothing when there is neither.
 * Per-meal notes are shown inside the journal, next to the meal (JournalPanel).
 */
export function DayFeedbackCard({
  dayNotes,
  otherDates,
}: {
  dayNotes: ClientFeedback[];
  otherDates: string[];
}) {
  if (dayNotes.length === 0 && otherDates.length === 0) return null;

  return (
    <section
      aria-labelledby="day-feedback-title"
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <h2 id="day-feedback-title" className="font-bold">
        משוב מהמאמן/ת
      </h2>

      {dayNotes.length > 0 && (
        <ul className="flex flex-col gap-2">
          {dayNotes.map((f) => (
            <li key={f.id}>
              <FeedbackNote item={f} />
            </li>
          ))}
        </ul>
      )}

      {otherDates.length > 0 && (
        <div className="flex flex-col gap-1 text-sm">
          <p className="text-ink-soft">יש לך משוב חדש גם בימים האלה:</p>
          <ul className="flex flex-wrap gap-2">
            {otherDates.map((d) => (
              <li key={d}>
                <Link
                  href={`/client?d=${d}`}
                  className="inline-block rounded-pill border border-line px-3 py-1 font-medium hover:bg-surface-2"
                >
                  {hebrewLongDate(d)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
