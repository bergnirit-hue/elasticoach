"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { WaterGoalField } from "@/app/(app)/settings/WaterGoalField";
import { uploadMeasurePhoto } from "@/app/(app)/me/actions";
import { validatePhotoFile } from "@/app/(app)/me/photo";
import { respondToInvite, type InviteActionState } from "@/app/(app)/me/inviteActions";
import { coachLabel, type PendingInvite } from "@/lib/invites";
import { PROFILE_LIMITS, ageFromBirthYear } from "@/lib/onboarding/steps";
import {
  DRAFT_NOTICE,
  HEALTH_CONSENT_BODY,
  HEALTH_CONSENT_CHECKBOX,
  HEALTH_CONSENT_TITLE,
  HEALTH_DECLARATION_DOCTOR_NOTE,
  HEALTH_DECLARATION_INTRO,
  HEALTH_DECLARATION_ITEMS,
  HEALTH_DECLARATION_SIGNATURE_LABEL,
  HEALTH_DECLARATION_STATEMENT,
  HEALTH_DECLARATION_TITLE,
  HEALTH_DECLARATION_YES_NOTE,
  TEXTS_ARE_DRAFT,
} from "@/lib/onboarding/texts";
import {
  acceptConsent,
  finishOnboarding,
  saveName,
  saveProfile,
  signDeclaration,
  type StepState,
} from "./actions";

const field = "flex flex-col gap-1 text-sm";
const input = "rounded-sm border border-line bg-background p-2.5 text-start";
const secondary =
  "rounded-sm border border-line px-4 py-2.5 text-center font-medium hover:bg-surface-2";

/* ------------------------------------------------------------------------- */
/* Shared bits                                                               */
/* ------------------------------------------------------------------------- */

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="btn-brand px-5 py-2.5"
    >
      {pending ? "שומר…" : label}
    </button>
  );
}

function ErrorText({ state }: { state: StepState }) {
  if (!state) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {state.error}
    </p>
  );
}

/** Visible "draft text" marker (EC-5). Neutral ink on a warning rule — AA contrast. */
function DraftNotice() {
  if (!TEXTS_ARE_DRAFT) return null;
  return (
    <p
      role="note"
      className="rounded-sm border-s-4 border-warning bg-surface-2 px-3 py-2 text-sm font-medium"
    >
      {DRAFT_NOTICE}
    </p>
  );
}

function Heading({ title, lead }: { title: string; lead?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="font-display text-xl">{title}</h1>
      {lead && <p className="text-sm text-ink-soft">{lead}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* 1. Display name                                                           */
/* ------------------------------------------------------------------------- */

export function NameForm({ defaultName }: { defaultName: string }) {
  const [state, action] = useActionState<StepState, FormData>(saveName, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Heading
        title="ברוכים הבאים!"
        lead="כמה צעדים קצרים ומתחילים. קודם כול — איך לקרוא לך?"
      />
      <label className={field}>
        שם
        <input
          name="display_name"
          type="text"
          required
          minLength={2}
          maxLength={60}
          autoComplete="name"
          defaultValue={defaultName}
          className={input}
          placeholder="השם שיופיע באפליקציה"
        />
      </label>
      <ErrorText state={state} />
      <Submit label="המשך" />
    </form>
  );
}

/* ------------------------------------------------------------------------- */
/* 2. Health-data consent (EC-7)                                             */
/* ------------------------------------------------------------------------- */

export function ConsentForm({
  alreadyAccepted,
  nextHref,
}: {
  alreadyAccepted: boolean;
  nextHref: string;
}) {
  const [state, action] = useActionState<StepState, FormData>(acceptConsent, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Heading title={HEALTH_CONSENT_TITLE} />
      <DraftNotice />
      <div className="flex flex-col gap-3 text-sm leading-relaxed">
        {HEALTH_CONSENT_BODY.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>

      {alreadyAccepted ? (
        <>
          <p role="status" className="text-sm text-success">
            כבר אישרת את הנוסח הזה.
          </p>
          <Link href={nextHref} className="btn-brand self-start px-5 py-2.5">
            המשך
          </Link>
        </>
      ) : (
        <>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="agree"
              required
              className="mt-1 size-4 shrink-0 accent-[var(--brand)]"
            />
            <span>{HEALTH_CONSENT_CHECKBOX}</span>
          </label>
          <ErrorText state={state} />
          <Submit label="אני מסכים/ה, המשך" />
        </>
      )}
    </form>
  );
}

/* ------------------------------------------------------------------------- */
/* 3. Questionnaire → user_settings                                          */
/* ------------------------------------------------------------------------- */

export function ProfileForm({
  defaults,
  currentYear,
}: {
  defaults: {
    birth_year: number | null;
    start_weight: number | null;
    goal_weight: number | null;
    start_date: string;
    water_goal_ml: number;
  };
  currentYear: number;
}) {
  const [state, action] = useActionState<StepState, FormData>(saveProfile, null);
  const [birthYear, setBirthYear] = useState<string>(
    defaults.birth_year ? String(defaults.birth_year) : "",
  );
  const by = Number(birthYear);
  const age =
    birthYear && Number.isInteger(by) && by >= PROFILE_LIMITS.birthYearMin && by <= currentYear
      ? ageFromBirthYear(by, currentYear)
      : null;

  return (
    <form action={action} className="flex flex-col gap-4">
      <Heading
        title="קצת עלייך"
        lead="הנתונים עוזרים לעקוב אחרי ההתקדמות. אפשר לשנות אותם אחר כך בהגדרות."
      />

      <label className={field}>
        שנת לידה
        <input
          name="birth_year"
          type="number"
          inputMode="numeric"
          required
          min={PROFILE_LIMITS.birthYearMin}
          max={currentYear}
          step={1}
          value={birthYear}
          onChange={(e) => setBirthYear(e.target.value)}
          className={input}
          aria-describedby="age-hint"
        />
        <span id="age-hint" className="text-xs text-ink-soft" aria-live="polite">
          {age !== null ? `גיל: ${age} (בערך)` : " "}
        </span>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className={field}>
          משקל התחלתי (ק״ג)
          <input
            name="start_weight"
            type="number"
            step="0.1"
            inputMode="decimal"
            required
            min={PROFILE_LIMITS.weightMin}
            max={PROFILE_LIMITS.weightMax}
            defaultValue={defaults.start_weight ?? ""}
            className={input}
          />
        </label>
        <label className={field}>
          משקל יעד (ק״ג)
          <input
            name="goal_weight"
            type="number"
            step="0.1"
            inputMode="decimal"
            required
            min={PROFILE_LIMITS.weightMin}
            max={PROFILE_LIMITS.weightMax}
            defaultValue={defaults.goal_weight ?? ""}
            className={input}
          />
        </label>
      </div>

      <label className={field}>
        תאריך התחלה
        <input
          name="start_date"
          type="date"
          required
          defaultValue={defaults.start_date}
          className={input}
        />
      </label>

      <WaterGoalField defaultMl={defaults.water_goal_ml} />

      <ErrorText state={state} />
      <Submit label="המשך" />
    </form>
  );
}

/* ------------------------------------------------------------------------- */
/* 4. Health declaration + typed-name signature                              */
/* ------------------------------------------------------------------------- */

export function DeclarationForm({
  alreadySigned,
  nextHref,
}: {
  alreadySigned: boolean;
  nextHref: string;
}) {
  const [state, action] = useActionState<StepState, FormData>(signDeclaration, null);
  const [answers, setAnswers] = useState<Record<string, "yes" | "no">>({});
  const anyYes = Object.values(answers).includes("yes");

  return (
    <form action={action} className="flex flex-col gap-4">
      <Heading title={HEALTH_DECLARATION_TITLE} lead={HEALTH_DECLARATION_INTRO} />
      <DraftNotice />

      {alreadySigned && (
        <div className="flex flex-col gap-2 rounded-sm bg-surface-2 p-3 text-sm">
          <p role="status">כבר חתמת על הנוסח הזה. אפשר להמשיך, או לחתום מחדש אם משהו השתנה.</p>
          <Link href={nextHref} className="btn-brand self-start px-5 py-2">
            המשך בלי לשנות
          </Link>
        </div>
      )}

      <ul className="flex flex-col gap-3">
        {HEALTH_DECLARATION_ITEMS.map((item) => (
          <li key={item.key}>
            <fieldset className="flex flex-col gap-2 rounded-sm border border-line p-3">
              <legend className="float-start mb-2 w-full text-sm">{item.text}</legend>
              <div className="flex gap-2">
                {(["yes", "no"] as const).map((v) => (
                  <label
                    key={v}
                    className={`flex cursor-pointer items-center gap-2 rounded-pill border px-4 py-1.5 text-sm font-medium ${
                      answers[item.key] === v
                        ? "border-transparent bg-brand-soft text-brand-strong"
                        : "border-line hover:bg-surface-2"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`q_${item.key}`}
                      value={v}
                      required
                      checked={answers[item.key] === v}
                      onChange={() => setAnswers((a) => ({ ...a, [item.key]: v }))}
                      className="accent-[var(--brand)]"
                    />
                    {v === "yes" ? "כן" : "לא"}
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>

      <p
        role={anyYes ? "status" : undefined}
        className={`rounded-sm p-3 text-sm ${
          anyYes ? "border-s-4 border-warning bg-surface-2 font-medium" : "text-ink-soft"
        }`}
      >
        {anyYes ? HEALTH_DECLARATION_YES_NOTE : HEALTH_DECLARATION_DOCTOR_NOTE}
      </p>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="confirmed"
          required
          className="mt-1 size-4 shrink-0 accent-[var(--brand)]"
        />
        <span>{HEALTH_DECLARATION_STATEMENT}</span>
      </label>

      <label className={field}>
        {HEALTH_DECLARATION_SIGNATURE_LABEL}
        <input
          name="signature"
          type="text"
          required
          minLength={2}
          maxLength={120}
          autoComplete="name"
          className={`${input} font-display text-lg`}
          placeholder="שם פרטי ושם משפחה"
        />
      </label>

      <ErrorText state={state} />
      <Submit label={alreadySigned ? "חתימה מחדש" : "חתימה והמשך"} />
    </form>
  );
}

/* ------------------------------------------------------------------------- */
/* 5. Optional "before" photo (EC-41 private bucket, owner-only)             */
/* ------------------------------------------------------------------------- */

export function PhotoStep({ date, nextHref }: { date: string; nextHref: string }) {
  const [error, setError] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState(false);
  const [pending, startTransition] = useTransition();

  function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const valid = validatePhotoFile({ type: file.type, size: file.size });
    if (!valid.ok) {
      setError(valid.error);
      return;
    }
    setError(null);
    const data = new FormData();
    data.set("date", date);
    data.set("file", file);
    startTransition(async () => {
      const res = await uploadMeasurePhoto(data);
      if (res.ok) setUploaded(true);
      else setError(res.error);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Heading
        title="תמונת ״לפני״ (לא חובה)"
        lead="תמונה מהיום עוזרת לראות את השינוי לאורך הזמן. היא נשמרת באופן פרטי ונראית רק לך."
      />

      <label className={`${secondary} cursor-pointer self-start`}>
        {pending ? "מעלה…" : uploaded ? "החלפת התמונה" : "בחירת תמונה"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={onChange}
          disabled={pending}
          className="sr-only"
        />
      </label>
      <p className="text-xs text-ink-soft">JPG, PNG או WEBP, עד 5MB.</p>

      {uploaded && (
        <p role="status" className="text-sm text-success">
          התמונה נשמרה.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <Link
        href={nextHref}
        aria-disabled={pending}
        className={uploaded ? "btn-brand self-start px-5 py-2.5" : `${secondary} self-start`}
      >
        {uploaded ? "המשך" : "דילוג"}
      </Link>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* 6. Pending coach invite (EC-45 accept / decline)                          */
/* ------------------------------------------------------------------------- */

export function InviteStep({
  invites,
  nextHref,
}: {
  invites: PendingInvite[];
  nextHref: string;
}) {
  const [handled, setHandled] = useState<Record<string, string>>({});
  const allHandled = invites.every((i) => handled[i.id]);

  return (
    <div className="flex flex-col gap-4">
      <Heading
        title="הזמנת ליווי"
        lead="מאמן/ת מבקש/ת ללוות אותך. רק אחרי שתאשר/י, המאמן/ת יוכל/תוכל לראות את המעקב שלך. אפשר גם להחליט אחר כך."
      />
      <ul className="flex flex-col gap-3">
        {invites.map((invite) => (
          <InviteRow
            key={invite.id}
            invite={invite}
            result={handled[invite.id]}
            onDone={(msg) => setHandled((h) => ({ ...h, [invite.id]: msg }))}
          />
        ))}
      </ul>
      <Link
        href={nextHref}
        className={allHandled ? "btn-brand self-start px-5 py-2.5" : `${secondary} self-start`}
      >
        {allHandled ? "המשך" : "אחליט אחר כך"}
      </Link>
    </div>
  );
}

function InviteRow({
  invite,
  result,
  onDone,
}: {
  invite: PendingInvite;
  result: string | undefined;
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState<InviteActionState, FormData>(
    async (prev, formData) => {
      const res = await respondToInvite(prev, formData);
      if (res?.ok) onDone(res.message);
      return res;
    },
    null,
  );

  return (
    <li className="flex flex-col gap-2 rounded-sm border border-line p-3">
      <span className="font-medium">{coachLabel(invite.coachName)} מבקש/ת ללוות אותך</span>
      {result ? (
        <p role="status" className="text-sm text-success">
          {result}
        </p>
      ) : (
        <form action={action} className="flex flex-wrap gap-2">
          <input type="hidden" name="id" value={invite.id} />
          <button
            type="submit"
            name="action"
            value="accept"
            disabled={pending}
            className="btn-brand px-4 py-2"
          >
            {pending ? "רגע…" : "אישור"}
          </button>
          <button
            type="submit"
            name="action"
            value="decline"
            disabled={pending}
            className="rounded-sm border border-line px-4 py-2 font-medium hover:bg-surface-2 disabled:opacity-50"
          >
            דחייה
          </button>
        </form>
      )}
      {state && !state.ok && (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------------- */
/* 7. Done                                                                   */
/* ------------------------------------------------------------------------- */

export function FinishForm() {
  const [state, action] = useActionState<StepState, FormData>(
    () => finishOnboarding(),
    null,
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <Heading
        title="הכול מוכן!"
        lead="אפשר להתחיל לעקוב. את הפרטים אפשר לעדכן בכל זמן בהגדרות."
      />
      <ErrorText state={state} />
      <Submit label="למעקב שלי" />
    </form>
  );
}
