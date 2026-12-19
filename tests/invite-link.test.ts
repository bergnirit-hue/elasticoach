import { describe, expect, it } from "vitest";
import {
  authCallbackUrl,
  inviteShareText,
  inviteUrl,
  joinOutcome,
  joinPath,
  loginUrlWithNext,
  NEXT_COOKIE,
  nextCookie,
  parseLoginCredential,
  resolveCallbackNext,
  normalizeInviteCode,
  originFromHeaders,
  parseJoinResult,
  safeNextPath,
  whatsappShareUrl,
} from "@/lib/invite-link";

const CODE = "0123456789abcdef0123";

describe("EC-48 — normalizeInviteCode", () => {
  it("accepts a 20-char lowercase hex code", () => {
    expect(normalizeInviteCode(CODE)).toBe(CODE);
  });

  it("tolerates case and surrounding whitespace", () => {
    expect(normalizeInviteCode(`  ${CODE.toUpperCase()}\n`)).toBe(CODE);
  });

  it("rejects anything that cannot be a code", () => {
    for (const bad of [
      "",
      "abc",
      CODE.slice(1),
      `${CODE}0`,
      "g123456789abcdef0123",
      "0123456789abcdef012-",
      "../../etc/passwd",
      null,
      undefined,
      42,
      [CODE],
    ]) {
      expect(normalizeInviteCode(bad)).toBeNull();
    }
  });
});

describe("EC-48 — invite URL + WhatsApp share", () => {
  it("builds the absolute join link", () => {
    expect(joinPath(CODE)).toBe(`/join/${CODE}`);
    expect(inviteUrl("https://app.example", CODE)).toBe(
      `https://app.example/join/${CODE}`,
    );
    expect(inviteUrl("https://app.example/", CODE)).toBe(
      `https://app.example/join/${CODE}`,
    );
  });

  it("encodes the share text into a wa.me link", () => {
    const url = inviteUrl("https://app.example", CODE);
    const wa = whatsappShareUrl(inviteShareText(url));
    expect(wa.startsWith("https://wa.me/?text=")).toBe(true);
    const text = decodeURIComponent(wa.slice("https://wa.me/?text=".length));
    expect(text).toContain(url);
    expect(text).toBe(inviteShareText(url));
    // No raw spaces/newlines leak into the URL.
    expect(wa).not.toMatch(/\s/);
  });
});

describe("EC-48 — join result handling", () => {
  it("parses only the four RPC result codes", () => {
    for (const ok of ["joined", "already", "invalid", "self"]) {
      expect(parseJoinResult(ok)).toBe(ok);
    }
    for (const bad of ["linked", "not_found", "", null, undefined, 1]) {
      expect(parseJoinResult(bad)).toBeNull();
    }
  });

  it("joined/already → /me (where the pending invite is accepted)", () => {
    expect(joinOutcome("joined")).toEqual({ redirect: "/client" });
    expect(joinOutcome("already")).toEqual({ redirect: "/client" });
  });

  it("invalid/self/unknown → stay with a Hebrew message", () => {
    for (const r of ["invalid", "self", null] as const) {
      const outcome = joinOutcome(r);
      expect("message" in outcome).toBe(true);
      if ("message" in outcome) expect(outcome.message).toMatch(/[֐-׿]/);
    }
    const self = joinOutcome("self");
    const invalid = joinOutcome("invalid");
    expect(self).not.toEqual(invalid);
  });
});

describe("EC-48 — safeNextPath (no open redirect)", () => {
  it("keeps same-origin relative paths", () => {
    expect(safeNextPath(`/join/${CODE}`)).toBe(`/join/${CODE}`);
    expect(safeNextPath("/client?x=1")).toBe("/client?x=1");
  });

  it("falls back for anything that could leave the origin", () => {
    for (const bad of [
      "https://evil.com",
      "//evil.com",
      "/\\evil.com",
      "\\\\evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "evil.com",
      "javascript:alert(1)",
      "",
      null,
      undefined,
      42,
    ]) {
      expect(safeNextPath(bad)).toBe("/");
    }
  });

  it("supports a custom fallback", () => {
    expect(safeNextPath("//x", "/coach")).toBe("/coach");
  });
});

describe("EC-48 — next survives login → magic link → callback", () => {
  it("login URL carries the encoded join path", () => {
    const login = loginUrlWithNext(joinPath(CODE));
    expect(login).toBe(`/login?next=${encodeURIComponent(`/join/${CODE}`)}`);
    const next = new URL(login, "https://app.example").searchParams.get("next");
    expect(safeNextPath(next)).toBe(`/join/${CODE}`);
  });

  it("emailRedirectTo includes a safe next, and the callback reads it back", () => {
    const cb = authCallbackUrl("https://app.example", `/join/${CODE}`);
    const parsed = new URL(cb);
    expect(parsed.origin + parsed.pathname).toBe(
      "https://app.example/auth/callback",
    );
    expect(safeNextPath(parsed.searchParams.get("next"))).toBe(`/join/${CODE}`);
  });

  it("always has a query (the template appends &token_hash), default when unsafe", () => {
    for (const n of [null, "/", "//evil.com"]) {
      expect(authCallbackUrl("https://app.example/", n)).toBe(
        "https://app.example/auth/callback?next=%2F",
      );
    }
  });

  it("the email link built from it keeps both next and the token hash", () => {
    const link = `${authCallbackUrl("https://app.example", `/join/${CODE}`)}&token_hash=pkce_abc`;
    const q = new URL(link).searchParams;
    expect(resolveCallbackNext(q.get("next"), undefined)).toBe(`/join/${CODE}`);
    expect(parseLoginCredential(q)).toEqual({ kind: "token_hash", value: "pkce_abc" });
  });
});

describe("magic link credential", () => {
  const parse = (q: string) => parseLoginCredential(new URLSearchParams(q));

  it("prefers token_hash, accepts code, rejects missing or empty", () => {
    expect(parse("code=c&token_hash=h")).toEqual({ kind: "token_hash", value: "h" });
    expect(parse("code=c")).toEqual({ kind: "code", value: "c" });
    expect(parse("token_hash=&code=")).toBeNull();
    expect(parse("")).toBeNull();
  });
});

describe("EC-48 — originFromHeaders", () => {
  const from = (h: Record<string, string>) => (n: string) => h[n] ?? null;

  it("prefers Vercel's forwarded headers", () => {
    expect(
      originFromHeaders(
        from({
          host: "internal:3000",
          "x-forwarded-host": "app.example",
          "x-forwarded-proto": "https",
        }),
      ),
    ).toBe("https://app.example");
  });

  it("uses the first value of a forwarded list", () => {
    expect(
      originFromHeaders(
        from({ "x-forwarded-host": "a.example, b.example", "x-forwarded-proto": "https,http" }),
      ),
    ).toBe("https://a.example");
  });

  it("defaults to http for localhost and https elsewhere", () => {
    expect(originFromHeaders(from({ host: "localhost:3000" }))).toBe(
      "http://localhost:3000",
    );
    expect(originFromHeaders(from({ host: "app.example" }))).toBe(
      "https://app.example",
    );
  });

  it("ignores a bogus proto and handles a missing host", () => {
    expect(
      originFromHeaders(from({ host: "app.example", "x-forwarded-proto": "javascript" })),
    ).toBe("https://app.example");
    expect(originFromHeaders(from({}))).toBe("");
  });
});

describe("EC-48 — next cookie fallback (redirect allowlist strips the query)", () => {
  it("stores a safe next, scoped to the callback, short-lived", () => {
    const c = nextCookie(`/join/${CODE}`, true);
    expect(c.startsWith(`${NEXT_COOKIE}=${encodeURIComponent(`/join/${CODE}`)};`)).toBe(true);
    expect(c).toContain("Max-Age=3600");
    expect(c).toContain("Path=/auth/callback");
    expect(c).toContain("SameSite=Lax");
    expect(c).toContain("Secure");
    expect(nextCookie(`/join/${CODE}`, false)).not.toContain("Secure");
  });

  it("clears the cookie for the default or an unsafe next", () => {
    for (const n of [null, "/", "//evil.com"]) {
      expect(nextCookie(n, true)).toContain("Max-Age=0");
    }
  });

  it("callback prefers the query, then the cookie, and re-validates both", () => {
    const enc = encodeURIComponent(`/join/${CODE}`);
    expect(resolveCallbackNext("/client/settings", enc)).toBe("/client/settings");
    expect(resolveCallbackNext(null, enc)).toBe(`/join/${CODE}`);
    expect(resolveCallbackNext("", enc)).toBe(`/join/${CODE}`);
    expect(resolveCallbackNext(null, undefined)).toBe("/");
    expect(resolveCallbackNext("//evil.com", enc)).toBe("/");
    expect(resolveCallbackNext(null, encodeURIComponent("//evil.com"))).toBe("/");
    expect(resolveCallbackNext(null, "%E0%A4%A")).toBe("/"); // malformed
  });
});
