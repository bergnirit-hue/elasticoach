import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  joinOutcome,
  joinPath,
  loginUrlWithNext,
  normalizeInviteCode,
  parseJoinResult,
  type JoinResult,
} from "@/lib/invite-link";

/**
 * EC-48 — public join link `/join/<code>`.
 *
 * Deliberately OUTSIDE the `/client` and `/coach` areas so the first-run gate there does
 * not intercept it; middleware lets `/join` through unauthenticated.
 *  - Not signed in → /login?next=/join/<code> (the magic link brings them back).
 *  - Signed in     → join_coach_by_code creates an 'invited' link (never
 *                    'active'), then /client, where the pending invite is accepted.
 */
export const dynamic = "force-dynamic";

export default async function JoinPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: rawCode } = await params;
  const code = normalizeInviteCode(rawCode);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    // Keep the original code in `next` even if malformed, so the user sees the
    // friendly "invalid" message after signing in rather than losing context.
    redirect(loginUrlWithNext(joinPath(code ?? rawCode)));
  }

  let result: JoinResult | null = "invalid";
  if (code) {
    const { data, error } = await supabase.rpc("join_coach_by_code", {
      p_code: code,
    });
    if (error) console.error("[join] join_coach_by_code failed:", error.message);
    result = error ? null : parseJoinResult(data);
  }

  const outcome = joinOutcome(result);
  if ("redirect" in outcome) redirect(outcome.redirect);
  const { message } = outcome;

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <header className="text-center">
        <h1 className="bg-[image:var(--brand-grad)] bg-clip-text text-2xl font-bold text-transparent">
          Elasticoach
        </h1>
        <p className="mt-1 text-sm text-ink-soft">ליווי תזונה ואימון</p>
      </header>

      <p
        role="alert"
        className="rounded-sm border border-line bg-surface p-4 text-center text-sm"
      >
        {message}
      </p>

      <Link href="/client" className="btn-brand p-3 text-center">
        למעקב שלי
      </Link>
    </main>
  );
}
