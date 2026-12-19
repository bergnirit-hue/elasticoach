import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MenuBuilder } from "../../MenuBuilder";
import {
  loadCoachLibrary,
  loadCoachClients,
  loadMenuForEdit,
} from "../../data";
import { deleteMenu } from "../../actions";
import { myProgramId } from "@/lib/programs";

export default async function EditMenuPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  // No "already a coach" gate (EC-49): see menus/page.tsx. RLS scopes all rows.

  const programId = await myProgramId(supabase);
  const [menu, library, clients] = await Promise.all([
    loadMenuForEdit(supabase, programId, id),
    loadCoachLibrary(supabase, programId),
    loadCoachClients(supabase, programId),
  ]);
  if (!menu) notFound();

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">עריכת תפריט</h1>
      <MenuBuilder
        menuId={menu.id}
        library={library}
        clients={clients}
        defaults={{
          name: menu.name,
          publishDate: menu.publishDate,
          selectedMealIds: menu.selectedMealIds,
          appliesToClientId: menu.appliesToClientId,
        }}
      />

      <form action={deleteMenu} className="border-t border-line pt-4">
        <input type="hidden" name="menu_id" value={menu.id} />
        <button type="submit" className="text-sm text-danger underline">
          מחיקת התפריט
        </button>
      </form>
    </section>
  );
}
