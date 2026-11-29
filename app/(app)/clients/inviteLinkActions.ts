"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type RotateState = { ok: boolean; message: string } | null;

/**
 * EC-48 — replace the coach's invite code. The SECURITY DEFINER RPC
 * `rotate_my_invite_code` only ever touches auth.uid()'s own row and generates
 * the code itself; the old link stops working immediately.
 */
export async function rotateInviteLink(): Promise<RotateState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("rotate_my_invite_code");
  if (error) {
    console.error("[clients] rotate_my_invite_code failed:", error.message);
    return { ok: false, message: "לא הצלחנו לחדש את הקישור. נסי שוב." };
  }

  revalidatePath("/clients");
  return {
    ok: true,
    message: "נוצר קישור חדש. הקישור הקודם כבר לא עובד.",
  };
}
