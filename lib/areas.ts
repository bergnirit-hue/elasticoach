/**
 * EC-53 — the app has two separate areas: the coach area (/coach) and the
 * client area (/client). Roles are per relationship (CLAUDE.md), so a user's
 * roles are derived from the coach_client rows they can see.
 *
 * Pure logic (no Next / Supabase deps) so routing by role is unit-tested.
 */

import { needsOnboarding, type CurrentVersions, type OnboardingState } from "@/lib/onboarding/steps";

export type Area = "coach" | "client";

/** Remembers the last area the user entered, so the next launch opens it. */
export const AREA_COOKIE = "ec_area";
export const AREA_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const AREA_HOME: Record<Area, string> = {
  coach: "/coach",
  client: "/client",
};

/** The "where to?" screen for users who can enter both areas. */
export const CHOOSE_PATH = "/enter";

export const AREA_LABEL: Record<Area, string> = {
  coach: "אזור המאמנת",
  client: "אזור המתאמנת",
};

export interface AreaRoles {
  coach: boolean;
  client: boolean;
}

export interface LinkRow {
  coach_id: string;
  client_id: string;
  status: string;
}

/**
 * Any link counts, including `invited`: a coach with a pending client is
 * already a coach, and a client with a pending invite must reach the client
 * area to accept it.
 */
export function rolesFromLinks(links: readonly LinkRow[], userId: string): AreaRoles {
  return {
    coach: links.some((l) => l.coach_id === userId),
    client: links.some((l) => l.client_id === userId),
  };
}

export function parseArea(raw: unknown): Area | null {
  return raw === "coach" || raw === "client" ? raw : null;
}

/** Which area a path belongs to (`/coach`, `/coach/...`), if any. */
export function areaOfPath(pathname: string): Area | null {
  const m = /^\/(coach|client)(?:\/|$)/.exec(pathname);
  return m ? (m[1] as Area) : null;
}

/** Exactly one role: that area is the only door. */
export function singleArea(roles: AreaRoles): Area | null {
  if (roles.coach && !roles.client) return "coach";
  if (roles.client && !roles.coach) return "client";
  return null;
}

/**
 * The switch between areas is shown only to a user who can use both: one with
 * both roles, or a new user with no link yet (she hasn't got a role, so both
 * doors are open). A user with one role sees no switch.
 */
export function canSwitchArea(roles: AreaRoles): boolean {
  return singleArea(roles) === null;
}

/**
 * Where `/` (and the installed app's start URL) sends a signed-in user.
 * One role → that area. Both, or none yet → the remembered area, or the
 * choice screen on first entry.
 */
export function homePath(roles: AreaRoles, remembered: Area | null): string {
  const only = singleArea(roles);
  if (only) return AREA_HOME[only];
  return remembered ? AREA_HOME[remembered] : CHOOSE_PATH;
}

/**
 * The client area's gate (EC-27 / EC-7): no entry without completed
 * onboarding and consent for the CURRENT versions. Fails closed: an unknown
 * state (null) also goes to the wizard. The coach area has no such gate.
 */
export function clientAreaRedirect(
  state: OnboardingState | null,
  versions: CurrentVersions,
): "/onboarding" | null {
  if (!state || needsOnboarding(state, versions)) return "/onboarding";
  return null;
}
