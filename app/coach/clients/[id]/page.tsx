import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { addDays, hebrewLongDate, isValidYmd, today } from "@/lib/date";
import { MEAL_SLOTS, type Feedback } from "@/lib/feedback";
import { hasMeasurement } from "@/app/client/measures";
import { CoachFeedback } from "./CoachFeedback";

const card =
  "rounded-card border border-line bg-surface shadow-card p-4 flex flex-col gap-3";

type Journal = Record<string, string>;

type Workout = {
  id: string;
  type: string;
  note: string | null;
  scheduled_time: string | null;
  done: boolean;
};

type Measure = {
  date: string;
  weight: number | null;
  body_fat_pct: number | null;
  muscle_pct: number | null;
  circumferences: Record<string, number | string> | null;
};

export default async function ClientDayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ d?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const date = isValidYmd(sp.d) ? sp.d : today();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Confirm this user actively coaches the requested client (defense in depth —
  // RLS already scopes every query below to linked clients only).
  const { data: link } = await supabase
    .from("coach_client")
    .select("client_id")
    .eq("coach_id", user!.id)
    .eq("client_id", id)
    .eq("status", "active")
    .maybeSingle();

  if (!link) notFound();

  const [
    { data: client },
    { data: day },
    { data: workoutRows },
    { data: measureRows },
    { data: feedbackRows },
  ] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", id).single(),
    supabase
      .from("days")
      .select("water_ml, steps, journal")
      .eq("user_id", id)
      .eq("date", date)
      .maybeSingle(),
    supabase
      .from("workouts")
      .select("id, type, note, scheduled_time, done")
      .eq("user_id", id)
      .eq("scheduled_date", date),
    // Measurements are weekly: show the most recent one on or before this day.
    // Fetch a small window and pick the latest that is an actual measurement,
    // so a photo-only row (no numbers) never masquerades as "latest".
    supabase
      .from("measures")
      .select("date, weight, body_fat_pct, muscle_pct, circumferences")
      .eq("user_id", id)
      .lte("date", date)
      .order("date", { ascending: false })
      .limit(14),
    supabase
      .from("coach_feedback")
      .select("id, coach_id, client_id, date, meal_key, body, seen_at")
      .eq("coach_id", user!.id)
      .eq("client_id", id)
      .eq("date", date)
      .order("created_at", { ascending: false }),
  ]);

  const isToday = date === today();
  const journal = (day?.journal ?? {}) as Journal;
  const workouts = (workoutRows ?? []) as Workout[];
  const measure =
    ((measureRows ?? []) as Measure[]).find(hasMeasurement) ?? null;
  const feedback = (feedbackRows ?? []) as Feedback[];
  const journalSlots = MEAL_SLOTS.filter((s) => (journal[s.key] ?? "").trim());

  return (
    <section className="flex flex-col gap-4">
      <Link href="/coach" className="text-sm text-ink-soft hover:underline">
        → חזרה למתאמנים
      </Link>
      <h1 className="text-xl font-bold">{client?.display_name ?? "מתאמן/ת"}</h1>

      <div className="flex items-center justify-between">
        {/* RTL: next day on the left, previous day on the right. */}
        <Link
          href={`/coach/clients/${id}?d=${addDays(date, 1)}`}
          className="rounded-sm border border-line px-3 py-2 hover:bg-surface-2"
          aria-label="יום הבא"
        >
          ‹
        </Link>
        <div className="text-center">
          <div className="font-medium">
            {isToday ? "היום" : hebrewLongDate(date)}
          </div>
          {!isToday && (
            <Link
              href={`/coach/clients/${id}`}
              className="text-xs text-brand hover:underline"
            >
              חזרה להיום
            </Link>
          )}
        </div>
        <Link
          href={`/coach/clients/${id}?d=${addDays(date, -1)}`}
          className="rounded-sm border border-line px-3 py-2 hover:bg-surface-2"
          aria-label="יום קודם"
        >
          ›
        </Link>
      </div>

      {/* Water + steps */}
      <div className={card}>
        <h2 className="font-bold">מים וצעדים</h2>
        <div className="flex gap-6">
          <div>
            <div className="text-sm text-ink-soft">מים</div>
            <div className="text-lg font-medium tabular-nums">
              {((day?.water_ml ?? 0) / 1000).toFixed(2)} ליטר
            </div>
          </div>
          <div>
            <div className="text-sm text-ink-soft">צעדים</div>
            <div className="text-lg font-medium tabular-nums">
              {(day?.steps ?? 0).toLocaleString("he-IL")}
            </div>
          </div>
        </div>
      </div>

      {/* Eating journal (read-only) */}
      <div className={card}>
        <h2 className="font-bold">יומן אכילה</h2>
        {journalSlots.length === 0 ? (
          <p className="text-sm text-ink-soft">אין דיווח אכילה ליום הזה.</p>
        ) : (
          <dl className="flex flex-col gap-2">
            {journalSlots.map((slot) => (
              <div key={slot.key}>
                <dt className="text-sm text-ink-soft">{slot.label}</dt>
                <dd className="whitespace-pre-wrap">{journal[slot.key]}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {/* Workouts (read-only) */}
      <div className={card}>
        <h2 className="font-bold">אימונים</h2>
        {workouts.length === 0 ? (
          <p className="text-sm text-ink-soft">אין אימון מתוכנן ליום הזה.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {workouts.map((w) => (
              <li
                key={w.id}
                className={`flex items-center gap-3 rounded-sm border p-2.5 ${
                  w.done ? "border-good bg-good/10" : "border-line"
                }`}
              >
                <span
                  className={`h-6 w-6 flex-none rounded-md border-2 text-center font-bold leading-5 ${
                    w.done
                      ? "border-good bg-good text-white"
                      : "border-line"
                  }`}
                  aria-label={w.done ? "בוצע" : "לא בוצע"}
                >
                  {w.done ? "✓" : ""}
                </span>
                <div className="min-w-0 flex-1">
                  <strong>{w.type}</strong>
                  {w.scheduled_time && (
                    <span className="text-ink-soft tabular-nums">
                      {" "}
                      {w.scheduled_time.slice(0, 5)}
                    </span>
                  )}
                  {w.note && <div className="text-sm text-ink-soft">{w.note}</div>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Latest measurement (read-only) */}
      <div className={card}>
        <h2 className="font-bold">מדדים אחרונים</h2>
        {!measure ? (
          <p className="text-sm text-ink-soft">עדיין אין מדידות.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-ink-soft">
              נמדד ב־{hebrewLongDate(measure.date)}
            </p>
            <div className="flex flex-wrap gap-6">
              {measure.weight != null && (
                <div>
                  <div className="text-sm text-ink-soft">משקל</div>
                  <div className="text-lg font-medium tabular-nums">
                    {measure.weight} ק״ג
                  </div>
                </div>
              )}
              {measure.body_fat_pct != null && (
                <div>
                  <div className="text-sm text-ink-soft">אחוז שומן</div>
                  <div className="text-lg font-medium tabular-nums">
                    {measure.body_fat_pct}%
                  </div>
                </div>
              )}
              {measure.muscle_pct != null && (
                <div>
                  <div className="text-sm text-ink-soft">אחוז שריר</div>
                  <div className="text-lg font-medium tabular-nums">
                    {measure.muscle_pct}%
                  </div>
                </div>
              )}
            </div>
            {measure.circumferences &&
              Object.keys(measure.circumferences).length > 0 && (
                <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                  {Object.entries(measure.circumferences).map(([k, v]) => (
                    <div key={k} className="flex gap-1">
                      <dt className="text-ink-soft">{k}</dt>
                      <dd className="tabular-nums">{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              )}
          </div>
        )}
      </div>

      <CoachFeedback
        coachId={user!.id}
        clientId={id}
        date={date}
        initial={feedback}
      />
    </section>
  );
}
