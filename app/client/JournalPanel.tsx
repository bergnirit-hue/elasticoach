"use client";

import { useState } from "react";
import { saveJournal } from "./actions";
import {
  MAX_MEALS,
  MAX_MEAL_TEXT,
  MAX_NOTES,
  MEAL_TYPES,
  MOODS,
  type Journal,
  type MealType,
  type Mood,
} from "./journal";
import { SaveStatus, useAutosave } from "./useAutosave";
import { placeInJournal } from "@/lib/feedback";
import { FeedbackNote, type ClientFeedback } from "./FeedbackNote";

const card = "rounded-card border border-line bg-surface shadow-card p-4 flex flex-col gap-3";
const field = "rounded-sm border border-line bg-background p-2.5 text-start";

export function JournalPanel({
  date,
  initial,
  feedback = [],
}: {
  date: string;
  initial: Journal;
  /** EC-16: the coach's meal / feelings notes for this day (whole-day notes live elsewhere). */
  feedback?: ClientFeedback[];
}) {
  const [journal, setJournal] = useState<Journal>(initial);
  const { state, schedule, flush } = useAutosave();
  // Re-placed on every render, so a note follows its meal as the client edits.
  const placed = placeInJournal(feedback, journal.meals);

  function update(next: Journal) {
    setJournal(next);
    schedule(() => saveJournal(date, next));
  }

  function addMeal() {
    if (journal.meals.length >= MAX_MEALS) return;
    update({
      ...journal,
      meals: [
        ...journal.meals,
        { id: crypto.randomUUID(), type: "breakfast", text: "" },
      ],
    });
  }

  function patchMeal(id: string, patch: { type?: MealType; text?: string }) {
    update({
      ...journal,
      meals: journal.meals.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    });
  }

  function removeMeal(id: string) {
    update({ ...journal, meals: journal.meals.filter((m) => m.id !== id) });
    void flush();
  }

  function setMood(mood: Mood) {
    update({ ...journal, mood: journal.mood === mood ? null : mood });
    void flush();
  }

  return (
    <div className={card}>
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">יומן אכילה ותחושות</h2>
        <SaveStatus state={state} />
      </div>
      <p className="text-sm text-ink-soft">
        רשמי מה אכלת, עם כמויות אם אפשר, ואיך הרגשת.
      </p>

      <ul className="flex flex-col gap-2">
        {journal.meals.map((m) => (
          <li key={m.id} className="flex flex-col gap-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={m.type}
                onChange={(e) => {
                  patchMeal(m.id, { type: e.target.value as MealType });
                  void flush();
                }}
                aria-label="סוג ארוחה"
                className={field}
              >
                {MEAL_TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={m.text}
                maxLength={MAX_MEAL_TEXT}
                onChange={(e) => patchMeal(m.id, { text: e.target.value })}
                onBlur={() => void flush()}
                placeholder="מה אכלת?"
                aria-label="מה אכלת"
                className={`${field} flex-1`}
              />
              <button
                type="button"
                onClick={() => removeMeal(m.id)}
                className="rounded-sm border border-line px-3 py-2 text-sm"
                aria-label="מחיקת ארוחה"
              >
                ✕
              </button>
            </div>
            {placed.afterMeal[m.id]?.map((f) => (
              <FeedbackNote key={f.id} item={f} />
            ))}
          </li>
        ))}
      </ul>

      {placed.unmatched.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="משוב על ארוחות">
          {placed.unmatched.map((f) => (
            <li key={f.id}>
              <FeedbackNote item={f} />
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={addMeal}
        disabled={journal.meals.length >= MAX_MEALS}
        className="self-start rounded-sm border border-line px-3 py-1.5 text-sm disabled:opacity-50"
      >
        + הוספת ארוחה
      </button>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm">איך הרגשת היום?</legend>
        <div className="flex gap-2" role="group" aria-label="מצב רוח">
          {MOODS.map((m) => (
            <button
              key={m.value}
              type="button"
              aria-pressed={journal.mood === m.value}
              aria-label={m.label}
              title={m.label}
              onClick={() => setMood(m.value)}
              className={`rounded-sm border px-3 py-1.5 text-xl ${
                journal.mood === m.value
                  ? "border-brand bg-brand-soft"
                  : "border-line"
              }`}
            >
              {m.emoji}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1 text-sm">
        תחושות, רעב ושובע
        <textarea
          rows={3}
          value={journal.notes}
          maxLength={MAX_NOTES}
          onChange={(e) => update({ ...journal, notes: e.target.value })}
          onBlur={() => void flush()}
          className={field}
        />
      </label>
      {placed.notes.map((f) => (
        <FeedbackNote key={f.id} item={f} />
      ))}
    </div>
  );
}
