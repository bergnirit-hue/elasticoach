import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { today } from "@/lib/date";
import { MenuBuilder } from "../MenuBuilder";
import { loadCoachLibrary, loadCoachClients } from "../data";
import { myProgramId } from "@/lib/programs";

export default async function NewMenuPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  // No "already a coach" gate (EC-49): see menus/page.tsx. RLS scopes all rows.

  const programId = await myProgramId(supabase);
  const [library, clients] = await Promise.all([
    loadCoachLibrary(supabase, programId),
    loadCoachClients(supabase, programId),
  ]);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">תפריט חדש</h1>
      <MenuBuilder
        menuId={null}
        library={library}
        clients={clients}
        defaults={{
          name: "",
          publishDate: today(),
          selectedMealIds: [],
          appliesToClientId: null,
        }}
      />
    </section>
  );
}
