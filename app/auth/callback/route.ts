import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { NEXT_COOKIE, resolveCallbackNext } from "@/lib/invite-link";

/**
 * Exchanges the magic-link `code` for a session, then redirects into the app.
 *
 * The session cookies set by `exchangeCodeForSession` must be written onto the
 * SAME response object that is returned. Building a Supabase client that writes
 * via `next/headers` cookies() and then returning a separately-constructed
 * NextResponse.redirect drops the Set-Cookie headers, so the session never
 * persists and the middleware bounces the user back to /login (EC-46).
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  const cookieStore = await cookies();

  // Only allow same-origin relative paths as the post-login destination,
  // so `next` can never be used as an open redirect. EC-48: falls back to the
  // `ec_next` cookie set by the login page if the query was dropped.
  const next = resolveCallbackNext(
    searchParams.get("next"),
    cookieStore.get(NEXT_COOKIE)?.value,
  );

  if (code) {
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

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return response;
    }
    // Surface the cause in server logs — a silent failure here is what made
    // EC-46 invisible until auth.sessions had to be inspected by hand.
    console.error("[auth/callback] exchangeCodeForSession failed:", error.message);
  }

  return NextResponse.redirect(`${origin}/login?error=auth`);
}
