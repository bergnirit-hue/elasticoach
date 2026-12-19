"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { FEEDBACK_SEEN_EVENT } from "@/lib/feedback";
import type { Area } from "@/lib/areas";
import {
  CalendarIcon,
  ClientsIcon,
  ClipboardIcon,
  PlateIcon,
  SettingsIcon,
  TodayIcon,
  type IconProps,
} from "./icons";

/**
 * EC-53 — the navigation of one area. Wide screens: a side rail (rendered by
 * AreaShell around this list). Phones: a fixed bottom tab bar. Items are plain
 * data (icon by key) because they come from a server layout.
 */
export type IconKey = "today" | "calendar" | "settings" | "clients" | "plate" | "rules";

export type NavItem = {
  href: string;
  label: string;
  icon: IconKey;
  /** Also active on these path prefixes (e.g. /coach/clients under /coach). */
  alsoActive?: string[];
  /** Show a "something new" dot (EC-16: unseen coach feedback). */
  feedbackDot?: boolean;
};

const ICONS: Record<IconKey, (p: IconProps) => React.ReactElement> = {
  today: TodayIcon,
  calendar: CalendarIcon,
  settings: SettingsIcon,
  clients: ClientsIcon,
  plate: PlateIcon,
  rules: ClipboardIcon,
};

/** Area homes (/coach, /client) match exactly; other items match a prefix. */
function isActive(item: NavItem, pathname: string, areaHome: string): boolean {
  const prefixes = [item.href, ...(item.alsoActive ?? [])];
  return prefixes.some((p) =>
    p === areaHome ? pathname === p : pathname === p || pathname.startsWith(`${p}/`),
  );
}

/**
 * Unseen coach feedback count. Seeded from the server; the layout is not
 * re-rendered on client navigation, so it is decremented live when the client
 * views feedback (FeedbackNote dispatches FEEDBACK_SEEN_EVENT).
 */
function useUnseenFeedback(initial: number): number {
  const [state, setState] = useState({ initial, seen: 0 });
  if (state.initial !== initial) setState({ initial, seen: 0 });
  useEffect(() => {
    const onSeen = (e: Event) => {
      const n = (e as CustomEvent<{ count?: number }>).detail?.count ?? 0;
      setState((s) => ({ ...s, seen: s.seen + n }));
    };
    window.addEventListener(FEEDBACK_SEEN_EVENT, onSeen);
    return () => window.removeEventListener(FEEDBACK_SEEN_EVENT, onSeen);
  }, []);
  return Math.max(0, initial - state.seen);
}

function NewDot({ ring }: { ring: string }) {
  return (
    <>
      <span
        aria-hidden="true"
        className={`absolute -top-0.5 -end-0.5 h-2.5 w-2.5 rounded-full border-2 bg-coral ${ring}`}
      />
      <span className="sr-only"> (יש משוב חדש)</span>
    </>
  );
}

export function AreaNav({
  area,
  areaHome,
  items,
  unseenFeedback = 0,
  variant,
}: {
  area: Area;
  areaHome: string;
  items: NavItem[];
  unseenFeedback?: number;
  variant: "rail" | "tabs";
}) {
  const pathname = usePathname();
  const hasNewFeedback = useUnseenFeedback(unseenFeedback) > 0;
  const coach = area === "coach";

  if (variant === "rail") {
    return (
      <nav className="flex flex-col gap-1" aria-label="ניווט ראשי">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const active = isActive(item, pathname, areaHome);
          const tone = active
            ? coach
              ? "bg-rail-on text-rail-ink"
              : "bg-brand-soft text-brand-strong"
            : coach
              ? "text-rail-soft hover:text-rail-ink"
              : "text-ink-soft hover:text-ink";
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-sm p-2.5 font-semibold transition-colors ${tone}`}
            >
              <span className="relative">
                <Icon className="h-5 w-5" />
                {item.feedbackDot && hasNewFeedback && (
                  <NewDot ring={coach ? "border-rail" : "border-surface"} />
                )}
              </span>
              {item.label}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      aria-label="ניווט ראשי"
    >
      <div className="flex items-stretch justify-around gap-1 px-2 py-1.5">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const active = isActive(item, pathname, areaHome);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-0.5 rounded-sm py-1.5 text-xs font-semibold transition-colors ${
                active ? "bg-brand-soft text-brand-strong" : "text-ink-soft"
              }`}
            >
              <span className="relative">
                <Icon className="h-6 w-6" />
                {item.feedbackDot && hasNewFeedback && <NewDot ring="border-surface" />}
              </span>
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
