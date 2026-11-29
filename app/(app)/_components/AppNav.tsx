"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { FEEDBACK_SEEN_EVENT } from "@/lib/feedback";
import {
  CalendarIcon,
  ClientsIcon,
  PlateIcon,
  SettingsIcon,
  TodayIcon,
  type IconProps,
} from "./icons";

/**
 * Primary navigation for the authed app. Phone-first: a sticky bottom tab bar
 * on small screens (the pattern Israeli users expect on mobile), an inline row
 * in the header from `sm` up. Active route is highlighted with the brand token,
 * so it re-skins with a coach's --brand. Icons are inline SVG (currentColor).
 */
type NavItem = {
  href: string;
  label: string;
  Icon: (p: IconProps) => React.ReactElement;
  isActive: (pathname: string) => boolean;
  /** Show a "something new here" dot (EC-16: unseen coach feedback). */
  dot?: boolean;
};

/**
 * Unseen coach feedback count. Seeded from the server; the layout is not
 * re-rendered on client navigation, so it is decremented live when the client
 * views feedback (FeedbackNote dispatches FEEDBACK_SEEN_EVENT).
 */
function useUnseenFeedback(initial: number): number {
  // `seen` counts marks since the server last sent `initial`; a fresh server
  // count (e.g. after a refresh) resets it.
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

function NewDot() {
  return (
    <>
      <span
        aria-hidden="true"
        className="absolute -top-0.5 -end-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-coral"
      />
      <span className="sr-only"> (יש משוב חדש)</span>
    </>
  );
}

export function AppNav({
  isCoach,
  unseenFeedback = 0,
}: {
  isCoach: boolean;
  unseenFeedback?: number;
}) {
  const pathname = usePathname();
  const hasNewFeedback = useUnseenFeedback(unseenFeedback) > 0;

  const items: NavItem[] = [
    {
      href: "/me",
      label: "המעקב שלי",
      Icon: TodayIcon,
      isActive: (p) => p === "/me",
      dot: hasNewFeedback,
    },
    ...(isCoach
      ? [
          {
            href: "/clients",
            label: "המתאמנים שלי",
            Icon: ClientsIcon,
            isActive: (p: string) => p.startsWith("/clients"),
          },
          {
            href: "/menus",
            label: "תפריטים",
            Icon: PlateIcon,
            isActive: (p: string) => p.startsWith("/menus"),
          },
        ]
      : []),
    { href: "/calendar", label: "לוח שנה", Icon: CalendarIcon, isActive: (p) => p.startsWith("/calendar") },
    { href: "/settings", label: "הגדרות", Icon: SettingsIcon, isActive: (p) => p.startsWith("/settings") },
  ];

  return (
    <>
      {/* Desktop / tablet: inline row inside the header */}
      <nav className="hidden items-center gap-1 sm:flex" aria-label="ניווט ראשי">
        {items.map(({ href, label, Icon, isActive, dot }) => {
          const active = isActive(pathname);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`relative flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-sm transition-colors ${
                active
                  ? "bg-brand-soft font-medium text-brand"
                  : "text-ink-soft hover:bg-surface-2 hover:text-ink"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
              {dot && <NewDot />}
            </Link>
          );
        })}
      </nav>

      {/* Mobile: fixed bottom tab bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur sm:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        aria-label="ניווט ראשי"
      >
        <div className="mx-auto flex max-w-2xl items-stretch justify-around">
          {items.map(({ href, label, Icon, isActive, dot }) => {
            const active = isActive(pathname);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-1 flex-col items-center gap-1 py-2 text-[11px] transition-colors ${
                  active ? "font-medium text-brand" : "text-ink-soft"
                }`}
              >
                <span className="relative">
                  <Icon className="h-6 w-6" />
                  {dot && <NewDot />}
                </span>
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
