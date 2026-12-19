/**
 * EC-48 — a coach's personal invite link (`<origin>/join/<code>`).
 * Pure, side-effect-free helpers. Authorization lives in the SECURITY DEFINER
 * RPCs of migration 0013 (`join_coach_by_code`, `ensure_my_invite_code`,
 * `rotate_my_invite_code`); these helpers only shape input and output.
 */

/** Codes are 20 lowercase hex chars (80 random bits) — see migration 0013. */
const CODE_RE = /^[0-9a-f]{20}$/;

/**
 * Normalize an untrusted code from the URL. Returns the canonical code, or null
 * when it cannot possibly be valid (so we skip the RPC and show "invalid").
 * Case-insensitive to survive apps that upper-case links.
 */
export function normalizeInviteCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toLowerCase();
  return CODE_RE.test(code) ? code : null;
}

/** The public join path for a code. */
export function joinPath(code: string): string {
  return `/join/${encodeURIComponent(code)}`;
}

/** The absolute link the coach shares. `origin` has no trailing slash. */
export function inviteUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}${joinPath(code)}`;
}

/** Pre-filled WhatsApp share text for the invite link. */
export function inviteShareText(url: string): string {
  return `היי! זה הקישור להצטרפות לליווי שלי ב-Elasticoach:\n${url}`;
}

/** `wa.me` link that opens WhatsApp with the share text, recipient chosen there. */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Result codes returned by `join_coach_by_code`. */
export type JoinResult = "joined" | "already" | "invalid" | "self";

export function parseJoinResult(raw: unknown): JoinResult | null {
  return raw === "joined" ||
    raw === "already" ||
    raw === "invalid" ||
    raw === "self"
    ? raw
    : null;
}

/**
 * Where the join page sends the user. Success (new or existing link) goes to
 * `/client`, where the pending invite is shown (or onboarding, which shows it).
 * Failures stay on the join page with a friendly message.
 */
export function joinOutcome(
  result: JoinResult | null,
): { redirect: "/client" } | { message: string } {
  switch (result) {
    case "joined":
    case "already":
      return { redirect: "/client" };
    case "self":
      return {
        message:
          "זה קישור ההזמנה שלך עצמך. שלחו אותו למתאמנים כדי שיצטרפו אליכם.",
      };
    case "invalid":
      return {
        message:
          "הקישור לא תקין או שכבר אינו בתוקף. בקשו מהמאמן/ת קישור עדכני.",
      };
    default:
      return { message: "משהו השתבש. נסו לפתוח את הקישור שוב." };
  }
}

/**
 * Post-login destination guard: only same-origin relative paths are allowed,
 * so `next` can never become an open redirect. Rejects protocol-relative
 * (`//host`) and backslash tricks (`/\host`, which browsers treat as `//host`).
 */
export function safeNextPath(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string") return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (raw.includes("\\")) return fallback;
  // Control chars (incl. tab/newline, which URL parsers strip) have no place here.
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  return raw;
}

/** `/login?next=<path>` — the login page passes `next` through the magic link. */
export function loginUrlWithNext(next: string): string {
  return `/login?next=${encodeURIComponent(next)}`;
}

/**
 * Fallback carrier for `next`: if Supabase's Redirect URLs allowlist rejects
 * the callback URL with its `?next=` query, GoTrue falls back to the Site URL
 * and drops it. The login page also stores `next` in this short-lived cookie
 * (scoped to /auth/callback), and the callback uses it when the query is
 * missing.
 */
export const NEXT_COOKIE = "ec_next";

/** `document.cookie` string that stores (or, for the default, clears) `next`. */
export function nextCookie(next: unknown, secure: boolean): string {
  const safe = safeNextPath(next);
  const attrs = `Path=/auth/callback; SameSite=Lax${secure ? "; Secure" : ""}`;
  return safe === "/"
    ? `${NEXT_COOKIE}=; Max-Age=0; ${attrs}`
    : `${NEXT_COOKIE}=${encodeURIComponent(safe)}; Max-Age=3600; ${attrs}`;
}

/** Resolve `next` in the callback: query param first, then the cookie. */
export function resolveCallbackNext(
  queryNext: string | null,
  cookieNext: string | undefined,
): string {
  if (queryNext) return safeNextPath(queryNext);
  if (!cookieNext) return "/";
  try {
    return safeNextPath(decodeURIComponent(cookieNext));
  } catch {
    return "/";
  }
}

/**
 * The magic link's `emailRedirectTo`: the auth callback, carrying a safe `next`.
 * `next` is ALWAYS present: the email template appends `&token_hash=...` to this
 * URL, which is only valid if it already has a query string.
 */
export function authCallbackUrl(origin: string, next: unknown): string {
  const base = `${origin.replace(/\/+$/, "")}/auth/callback`;
  return `${base}?next=${encodeURIComponent(safeNextPath(next))}`;
}

/** What a magic link carries: a device-independent hash, or a PKCE code. */
export type LoginCredential = { kind: "token_hash" | "code"; value: string };

/** Reads the credential from the callback query; `token_hash` wins over `code`. */
export function parseLoginCredential(
  params: URLSearchParams,
): LoginCredential | null {
  const hash = params.get("token_hash");
  if (hash) return { kind: "token_hash", value: hash };
  const code = params.get("code");
  if (code) return { kind: "code", value: code };
  return null;
}

/**
 * The site origin as the browser sees it, from request headers (Vercel sets
 * x-forwarded-host / x-forwarded-proto). Only used to DISPLAY the coach's own
 * link to the coach, so a spoofed Host header only affects the spoofer's view.
 */
export function originFromHeaders(get: (name: string) => string | null): string {
  const host = (get("x-forwarded-host") ?? get("host") ?? "")
    .split(",")[0]
    .trim();
  if (!host) return "";
  const forwardedProto = get("x-forwarded-proto")?.split(",")[0].trim();
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const proto =
    forwardedProto === "http" || forwardedProto === "https"
      ? forwardedProto
      : isLocal
        ? "http"
        : "https";
  return `${proto}://${host}`;
}
