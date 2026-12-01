import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  NEXT_COOKIE,
  parseLoginCredential,
  resolveCallbackNext,
} from "@/lib/invite-link";

/**
 * Turns a magic link into a session, then redirects into the app.
 *
 * Two link formats are accepted (see `parseLoginCredential`):
 * - `token_hash` (email template built on {{ .TokenHash }}): verified with
 *   Supabase directly, so it works from ANY browser or device.
 * - `code` (default template, {{ .ConfirmationURL }}): needs the PKCE verifier
 *   cookie, so it only works in the browser that asked for the link. Kept for
 *   links already sent and until the template is switched.
 *
 * The session cookies must be written onto the SAME response object that is
 * returned. Building a Supabase client that writes via `next/headers` cookies()
 * and then returning a separately-constructed NextResponse.redirect drops the
 * Set-Cookie headers, so the session never persists and the middleware bounces
 * the user back to /login (EC-46).
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const credential = parseLoginCredential(searchParams);

  const cookieStore = await cookies();

  // Only allow same-origin relative paths as the post-login destination,
  // so `next` can never be used as an open redirect. EC-48: falls back to the
  // `ec_next` cookie set by the login page if the query was dropped.
  const next = resolveCallbackNext(
    searchParams.get("next"),
    cookieStore.get(NEXT_COOKIE)?.value,
  );

  if (credential) {
    const response = NextResponse.redirect(`${origin}${next}`);
    response.cookies.set(NEXT_COOKIE, "", { path: "/auth/callback", maxAge: 0 });

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options),
            );
          },
        },
      },
    );

    const { error } =
      credential.kind === "token_hash"
        ? await supabase.auth.verifyOtp({
            type: "email",
            token_hash: credential.value,
          })
        : await supabase.auth.exchangeCodeForSession(credential.value);
    if (!error) {
      return response;
    }
    // Surface the cause in server logs — a silent failure here is what made
    // EC-46 invisible until auth.sessions had to be inspected by hand.
    console.error(`[auth/callback] ${credential.kind} failed:`, error.message);
  }

  // Keep `next`, so a retry from an invite link still ends up on the invite.
  const login = new URL("/login", origin);
  login.searchParams.set("error", "auth");
  if (next !== "/me") login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}

/**
 * Next.js answers HEAD with GET by default, so a mail scanner that only probes
 * the link would use up the one-time token. Answer HEAD without touching it.
 */
export function HEAD() {
  return new Response(null, { status: 200 });
}
