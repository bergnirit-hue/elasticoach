import { describe, expect, it } from "vitest";
import {
  areaOfPath,
  canSwitchArea,
  clientAreaRedirect,
  homePath,
  parseArea,
  rolesFromLinks,
  singleArea,
} from "@/lib/areas";
import type { OnboardingState } from "@/lib/onboarding/steps";

const ME = "me";
const link = (coach_id: string, client_id: string, status = "active") => ({
  coach_id,
  client_id,
  status,
});

describe("rolesFromLinks", () => {
  it("no links → no role", () => {
    expect(rolesFromLinks([], ME)).toEqual({ coach: false, client: false });
  });
  it("coach of someone", () => {
    expect(rolesFromLinks([link(ME, "a")], ME)).toEqual({ coach: true, client: false });
  });
  it("client of someone", () => {
    expect(rolesFromLinks([link("a", ME)], ME)).toEqual({ coach: false, client: true });
  });
  it("mutual coaching → both", () => {
    expect(rolesFromLinks([link(ME, "a"), link("a", ME)], ME)).toEqual({
      coach: true,
      client: true,
    });
  });
  it("a pending invite counts (the client must reach the area to accept it)", () => {
    expect(rolesFromLinks([link("a", ME, "invited")], ME).client).toBe(true);
    expect(rolesFromLinks([link(ME, "a", "invited")], ME).coach).toBe(true);
  });
  it("ignores other people's links", () => {
    expect(rolesFromLinks([link("a", "b")], ME)).toEqual({ coach: false, client: false });
  });
});

describe("homePath (where / sends the user)", () => {
  const both = { coach: true, client: true };
  const none = { coach: false, client: false };
  it("one role → straight to that area, whatever was remembered", () => {
    expect(homePath({ coach: true, client: false }, null)).toBe("/coach");
    expect(homePath({ coach: false, client: true }, null)).toBe("/client");
    expect(homePath({ coach: false, client: true }, "coach")).toBe("/client");
    expect(homePath({ coach: true, client: false }, "client")).toBe("/coach");
  });
  it("both roles → the choice screen first, then the remembered area", () => {
    expect(homePath(both, null)).toBe("/enter");
    expect(homePath(both, "coach")).toBe("/coach");
    expect(homePath(both, "client")).toBe("/client");
  });
  it("new user with no link → the choice screen, then the remembered area", () => {
    expect(homePath(none, null)).toBe("/enter");
    expect(homePath(none, "coach")).toBe("/coach");
  });
});

describe("switch between areas", () => {
  it("shown only to users who can use both areas", () => {
    expect(canSwitchArea({ coach: true, client: true })).toBe(true);
    expect(canSwitchArea({ coach: false, client: false })).toBe(true);
    expect(canSwitchArea({ coach: true, client: false })).toBe(false);
    expect(canSwitchArea({ coach: false, client: true })).toBe(false);
  });
  it("singleArea", () => {
    expect(singleArea({ coach: true, client: false })).toBe("coach");
    expect(singleArea({ coach: true, client: true })).toBe(null);
  });
});

describe("areaOfPath / parseArea", () => {
  it("matches only the area prefixes", () => {
    expect(areaOfPath("/coach")).toBe("coach");
    expect(areaOfPath("/coach/menus/new")).toBe("coach");
    expect(areaOfPath("/client")).toBe("client");
    expect(areaOfPath("/client/calendar")).toBe("client");
    expect(areaOfPath("/coach-rules")).toBe(null);
    expect(areaOfPath("/clients")).toBe(null);
    expect(areaOfPath("/")).toBe(null);
    expect(areaOfPath("/join/abc")).toBe(null);
  });
  it("parseArea accepts only known areas", () => {
    expect(parseArea("coach")).toBe("coach");
    expect(parseArea("client")).toBe("client");
    expect(parseArea("admin")).toBe(null);
    expect(parseArea(undefined)).toBe(null);
  });
});

describe("clientAreaRedirect (consent gate of the client area)", () => {
  const V = { consent: "c-2", declaration: "d-2" };
  const done: OnboardingState = {
    displayName: "נירית",
    email: "n@example.com",
    consentVersions: ["c-2"],
    declarationVersions: ["d-2"],
    settings: { birth_year: 1990, start_weight: 70, goal_weight: 65, start_date: "2026-12-01" },
    hasPendingInvite: false,
    completedAt: "2026-12-01T00:00:00Z",
  };
  it("lets a fully onboarded client in", () => {
    expect(clientAreaRedirect(done, V)).toBe(null);
  });
  it("blocks without current consent", () => {
    expect(clientAreaRedirect({ ...done, consentVersions: ["c-1"] }, V)).toBe("/onboarding");
  });
  it("blocks without the current health declaration", () => {
    expect(clientAreaRedirect({ ...done, declarationVersions: [] }, V)).toBe("/onboarding");
  });
  it("blocks before onboarding is completed", () => {
    expect(clientAreaRedirect({ ...done, completedAt: null }, V)).toBe("/onboarding");
  });
  it("fails closed when the state can't be read", () => {
    expect(clientAreaRedirect(null, V)).toBe("/onboarding");
  });
});
