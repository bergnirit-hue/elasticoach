import { redirect } from "next/navigation";
import { homePath } from "@/lib/areas";
import { loadAreaSession } from "./_shell/session";

/**
 * EC-53 — `/` (also the installed app's start URL) opens the right area:
 * one role → that area; both, or a new user with no link yet → the area
 * entered last, or the choice screen on first entry. Middleware sends
 * signed-out users to /login.
 */
export default async function Home() {
  const { roles, remembered } = await loadAreaSession();
  redirect(homePath(roles, remembered));
}
