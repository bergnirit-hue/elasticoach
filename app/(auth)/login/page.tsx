"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { authCallbackUrl, nextCookie, safeNextPath } from "@/lib/invite-link";

// useSearchParams needs a Suspense boundary for the static prerender.
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  // EC-48: `next` (e.g. /join/<code>) rides through the magic link to
  // /auth/callback, which re-validates it before redirecting.
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  // Set by /auth/callback when the link could not be turned into a session.
  const linkFailed = params.get("error") === "auth";
  const joining = next.startsWith("/join/");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    // Backup for `next` in case the redirect allowlist strips the query.
    document.cookie = nextCookie(next, window.location.protocol === "https:");

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: authCallbackUrl(window.location.origin, next),
      },
    });

    setLoading(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <header className="text-center">
        <h1 className="bg-[image:var(--brand-grad)] bg-clip-text text-2xl font-bold text-transparent">
          Elasticoach
        </h1>
        <p className="mt-1 text-sm text-ink-soft">ליווי תזונה ואימון</p>
      </header>

      {linkFailed && !sent && (
        <p
          role="alert"
          className="rounded-sm border border-danger bg-danger/10 p-4 text-center text-sm"
        >
          הקישור לא תקין, כבר נוצל או שפג תוקפו. הזינו את המייל ונשלח קישור חדש.
        </p>
      )}

      {joining && !sent && (
        <p className="rounded-sm border border-line bg-surface p-4 text-center text-sm">
          הוזמנת להצטרף לליווי. הזינו את המייל שלכם — נשלח קישור כניסה, ומיד
          אחריו תוכלו לאשר את ההצטרפות.
        </p>
      )}

      {sent ? (
        <p className="rounded-sm border border-good bg-good/10 p-4 text-center text-sm">
          שלחנו קישור כניסה למייל <strong>{email}</strong>. בדקו את תיבת הדואר
          והיכנסו דרך הקישור.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm">
            כתובת מייל
            <input
              type="email"
              required
              autoComplete="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-sm border border-line bg-surface p-3 text-start"
              placeholder="you@example.com"
            />
          </label>

          {error && <p className="text-sm text-danger">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="btn-brand p-3"
          >
            {loading ? "שולח..." : "שליחת קישור כניסה"}
          </button>
        </form>
      )}
    </main>
  );
}
