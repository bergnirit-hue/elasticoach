"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { AREA_HOME, AREA_LABEL, type Area } from "@/lib/areas";
import { SignOutButton } from "./SignOutButton";

/**
 * EC-53 — the profile button. Holds the switch to the other area (only for a
 * user who can use both) and sign-out. A native <details>, so it works with
 * the keyboard and closes on navigation / outside click.
 */
export function ProfileMenu({
  name,
  area,
  canSwitch,
  placement,
}: {
  name: string;
  area: Area;
  canSwitch: boolean;
  placement: "up" | "down";
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  const other: Area = area === "coach" ? "client" : "coach";
  const coach = area === "coach";

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const el = ref.current;
      if (el?.open && !el.contains(e.target as Node)) el.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      const el = ref.current;
      if (e.key === "Escape" && el?.open) {
        el.open = false;
        el.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <details ref={ref} className="relative">
      <summary
        className={`flex cursor-pointer list-none items-center gap-2 rounded-pill border px-3 py-1 text-sm font-semibold [&::-webkit-details-marker]:hidden ${
          coach ? "border-rail-soft" : "border-line"
        } ${placement === "up" ? "w-full rounded-sm py-2.5" : ""}`}
      >
        <span className="truncate">{name}</span>
        {placement === "up" && canSwitch && (
          <span className="ms-auto text-xs opacity-75">החלפת אזור</span>
        )}
      </summary>
      <div
        className={`absolute z-30 flex w-56 flex-col gap-2 rounded-card border border-line bg-surface p-3 text-ink shadow-pop ${
          placement === "up" ? "bottom-full mb-2 start-0" : "top-full mt-2 end-0"
        }`}
      >
        {canSwitch ? (
          <Link
            href={AREA_HOME[other]}
            className={`rounded-sm p-3 text-start font-display ${
              other === "coach" ? "bg-rail text-rail-ink" : "border border-line bg-surface-2"
            }`}
          >
            מעבר ל{AREA_LABEL[other]}
          </Link>
        ) : null}
        <div className="flex justify-end">
          <SignOutButton />
        </div>
      </div>
    </details>
  );
}
