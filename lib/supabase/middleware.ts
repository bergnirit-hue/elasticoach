import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/invite-link";
import { AREA_COOKIE, AREA_COOKIE_MAX_AGE, areaOfPath } from "@/lib/areas";

/**
 * Refreshes the Supabase session cookie on every request and guards routes:
 * unauthenticated users are sent to /login, authenticated users are kept out
 * of the auth pages.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: do not run any code between createServerClient and getUser().
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isAuthRoute =
    pathname.startsWith("/login") || pathname.startsWith("/auth");
  // EC-48: the invite link page handles the signed-out case itself (it sends
  // the visitor to /login?next=/join/<code>), so it must not be bounced here.
  const isPublicRoute = pathname.startsWith("/join/");

  if (!user && !isAuthRoute && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && pathname === "/login") {
    // Already signed in: honour a safe `next` (e.g. an invite link) or go home.
    const next = safeNextPath(request.nextUrl.searchParams.get("next"));
    return NextResponse.redirect(new URL(next, request.nextUrl.origin));
  }

  // EC-53: remember the area the user entered, so `/` (and the installed
  // app) reopens it next time.
  const area = user ? areaOfPath(pathname) : null;
  if (area && request.cookies.get(AREA_COOKIE)?.value !== area) {
    supabaseResponse.cookies.set(AREA_COOKIE, area, {
      path: "/",
      maxAge: AREA_COOKIE_MAX_AGE,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
    });
  }

  return supabaseResponse;
}
