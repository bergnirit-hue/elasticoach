"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { checklistHiddenCookie } from "./checklistData";

/**
 * EC-49 — "הסתר" for the first-steps checklist. Stored as a per-browser,
 * per-user cookie. No DB column / migration: hiding is a UI preference, and the
 * checklist disappears on its own once all four steps are done.
 */

async function currentUserId(): Promise<string> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return user.id;
}

export async function hideCoachChecklist(): Promise<void> {
  const userId = await currentUserId();
  const jar = await cookies();
  jar.set(checklistHiddenCookie(userId), "1", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/clients");
}

export async function showCoachChecklist(): Promise<void> {
  const userId = await currentUserId();
  const jar = await cookies();
  jar.delete(checklistHiddenCookie(userId));
  revalidatePath("/clients");
}
