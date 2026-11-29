import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { inviteUrl, originFromHeaders } from "@/lib/invite-link";
import { InviteLinkShare } from "./InviteLinkShare";

/**
 * EC-48 — the coach's personal invite link. Server part: fetches (or lazily
 * creates) the coach's code via `ensure_my_invite_code` and builds the absolute
 * URL; the interactive bits live in the client component.
 */
export async function InviteLinkCard() {
  const supabase = await createClient();
  const { data: code, error } = await supabase.rpc("ensure_my_invite_code");

  if (error || typeof code !== "string") {
    if (error) console.error("[clients] ensure_my_invite_code failed:", error.message);
    return (
      <div className="rounded-card border border-line bg-surface shadow-card p-4 text-sm text-ink-soft">
        לא הצלחנו לטעון את קישור ההזמנה כרגע. רענני את הדף בעוד רגע.
      </div>
    );
  }

  const h = await headers();
  const url = inviteUrl(originFromHeaders((n) => h.get(n)), code);

  return <InviteLinkShare url={url} />;
}
