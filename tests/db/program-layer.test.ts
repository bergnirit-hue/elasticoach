/**
 * EC-58 — program layer: RLS isolation between programs and businesses,
 * enrollment sync from coach_client, and the backfill of existing data.
 * Runs the real migrations in PGlite (see ./harness).
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { as, asCommit, createUser, freshDb, migrateRest, uuid } from "./harness";

const A = uuid(1); // coach, business A
const B = uuid(2); // coach, business B
const C = uuid(3); // client of A
const D = uuid(4); // client of B
const M = uuid(5); // mentor in business A
const X = uuid(6); // nobody

const one = async <T>(tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query<T>(sql, params)).rows[0];
const count = async (tx: Transaction | PGlite, sql: string, params: unknown[] = []) =>
  (await tx.query(sql, params)).rows.length;
const programOf = async (db: PGlite, user: string) =>
  (await one<{ id: string }>(
    db,
    `select p.id from public.programs p join public.business_members bm
       on bm.business_id = p.business_id
     where bm.user_id = $1 and bm.role = 'admin' and p.is_default`,
    [user],
  ))!.id;

/** As `coach`: a meal and a menu (published today unless `publish` given). */
async function seedMenu(db: PGlite, coach: string, name: string, publish = "2000-01-01") {
  return asCommit(db, coach, async (tx) => {
    const meal = await one<{ id: string }>(
      tx,
      `insert into public.meal_library (coach_id, type, text) values ($1, 'breakfast', $2) returning id`,
      [coach, `${name}-meal`],
    );
    const menu = await one<{ id: string }>(
      tx,
      `insert into public.menu (coach_id, name, publish_date) values ($1, $2, $3) returning id`,
      [coach, name, publish],
    );
    await tx.query(`insert into public.menu_meal (menu_id, meal_id) values ($1, $2)`, [
      menu!.id,
      meal!.id,
    ]);
    return { mealId: meal!.id, menuId: menu!.id };
  });
}

describe("EC-58 program layer (RLS)", () => {
  let db: PGlite;
  let menuA: { mealId: string; menuId: string };
  // Looked up up front: PGlite has one connection, so no db.query inside as().
  let pa: string;

  beforeAll(async () => {
    db = await freshDb();
    for (const [id, name] of [[A, "נירית"], [B, "רוני"], [C, "דנה"], [D, "מיכל"], [M, "יעל"], [X, "x"]])
      await createUser(db, id, name);
    // Coaches invite their clients, and the clients accept (EC-45 flow).
    for (const [coach, client] of [[A, C], [B, D]]) {
      await asCommit(db, coach, (tx) =>
        tx.query(`insert into public.coach_client (coach_id, client_id) values ($1, $2)`, [coach, client]),
      );
      const invited = await one<{ status: string }>(db, `select status from public.enrollments where client_id = $1`, [client]);
      expect(invited!.status).toBe("invited");
      await asCommit(db, client, (tx) =>
        tx.query(`update public.coach_client set status = 'active' where client_id = $1`, [client]),
      );
    }
    menuA = await seedMenu(db, A, "שבוע 1");
    await seedMenu(db, B, "B week");
    pa = await programOf(db, A);
  }, 60000);

  it("a single coach gets a business, an admin seat and a default program automatically", async () => {
    const pb = await programOf(db, B);
    expect(pa).toBeTruthy();
    expect(pb).not.toBe(pa);
    const biz = await one<{ name: string }>(
      db,
      `select b.name from public.businesses b join public.programs p on p.business_id = b.id where p.id = $1`,
      [pa],
    );
    expect(biz!.name).toBe("נירית");
  });

  it("content without a program goes to the author's default program", async () => {
    const row = await one<{ program_id: string }>(
      db,
      `select program_id from public.menu where id = $1`,
      [menuA.menuId],
    );
    expect(row!.program_id).toBe(pa);
  });

  it("an accepted link makes the enrollment active, in the coach's program in the coach's program", async () => {
    const e = await one<{ status: string; mentor_id: string; program_id: string }>(
      db,
      `select status, mentor_id, program_id from public.enrollments where client_id = $1`,
      [C],
    );
    expect(e).toMatchObject({ status: "active", mentor_id: A, program_id: pa });
  });

  it("isolation between businesses: a coach sees only her own program's content", async () => {
    await as(db, B, async (tx) => {
      expect(await count(tx, `select 1 from public.menu where program_id = $1`, [pa])).toBe(0);
      expect(await count(tx, `select 1 from public.meal_library where coach_id = $1`, [A])).toBe(0);
      expect(await count(tx, `select 1 from public.programs`)).toBe(1);
      expect(await count(tx, `select 1 from public.businesses`)).toBe(1);
      expect(await count(tx, `select 1 from public.enrollments`)).toBe(1);
    });
  });

  it("a coach cannot write into another business's program", async () => {
    await expect(
      as(db, B, (tx) =>
        tx.query(
          `insert into public.menu (coach_id, program_id, name, publish_date) values ($1, $2, 'x', '2000-01-01')`,
          [B, pa],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("a client reads the published menus of the program she is enrolled in, and only those", async () => {
    await as(db, C, async (tx) => {
      expect(await count(tx, `select 1 from public.menu`)).toBe(1);
      expect(await count(tx, `select 1 from public.meal_library`)).toBe(1);
      expect(await count(tx, `select 1 from public.menu_meal`)).toBe(1);
    });
    await as(db, X, async (tx) => {
      expect(await count(tx, `select 1 from public.menu`)).toBe(0);
      expect(await count(tx, `select 1 from public.meal_library`)).toBe(0);
    });
  });

  it("an unpublished menu stays hidden from the client", async () => {
    const future = await seedMenu(db, A, "עתידי", "2999-01-01");
    await as(db, C, async (tx) => {
      expect(await count(tx, `select 1 from public.menu where id = $1`, [future.menuId])).toBe(0);
      expect(await count(tx, `select 1 from public.meal_library where id = $1`, [future.mealId])).toBe(0);
    });
  });

  it("a single-client menu may only target a client of the same program", async () => {
    await expect(
      as(db, A, (tx) =>
        tx.query(
          `insert into public.menu (coach_id, name, publish_date, client_id) values ($1, 'for D', '2000-01-01', $2)`,
          [A, D],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    await as(db, A, (tx) =>
      tx.query(
        `insert into public.menu (coach_id, name, publish_date, client_id) values ($1, 'for C', '2000-01-01', $2)`,
        [A, C],
      ),
    );
  });

  it("a menu cannot include a meal from another program", async () => {
    const bMeal = await one<{ id: string }>(db, `select id from public.meal_library where coach_id = $1`, [B]);
    await expect(
      as(db, A, (tx) =>
        tx.query(`insert into public.menu_meal (menu_id, meal_id) values ($1, $2)`, [
          menuA.menuId,
          bMeal!.id,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("rules and policy overrides only for clients of the program", async () => {
    await as(db, A, async (tx) => {
      await tx.query(`insert into public.coach_rules (coach_id, water_goal_ml) values ($1, 2500)`, [A]);
      await tx.query(`insert into public.coach_rules (coach_id, client_id, water_goal_ml) values ($1, $2, 3000)`, [A, C]);
    });
    await expect(
      as(db, A, (tx) =>
        tx.query(`insert into public.coach_rules (coach_id, client_id, water_goal_ml) values ($1, $2, 3000)`, [A, D]),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      as(db, A, (tx) =>
        tx.query(`insert into public.client_menu_policy (coach_id, client_id, policy) values ($1, $2, 'fixed')`, [A, D]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  describe("mentors", () => {
    beforeAll(async () => {
      const biz = await one<{ business_id: string }>(db, `select business_id from public.programs where id = $1`, [pa]);
      await db.query(
        `insert into public.business_members (business_id, user_id, role) values ($1, $2, 'mentor')`,
        [biz!.business_id, M],
      );
    });

    it("read the program's content but cannot change it", async () => {
      await as(db, M, async (tx) => {
        expect(await count(tx, `select 1 from public.menu where program_id = $1`, [pa])).toBeGreaterThan(0);
        const upd = await tx.query(`update public.menu set name = 'x' where id = $1 returning id`, [menuA.menuId]);
        expect(upd.rows).toHaveLength(0);
      });
    });

    it("see only assigned clients by default, and all clients with scope 'all'", async () => {
      await as(db, M, async (tx) => {
        expect(await count(tx, `select 1 from public.enrollments`)).toBe(0);
      });
      await db.query(`update public.business_members set client_scope = 'all' where user_id = $1`, [M]);
      await as(db, M, async (tx) => {
        expect(await count(tx, `select 1 from public.enrollments`)).toBe(1);
      });
    });
  });

  it("removing the link ends the enrollment and the client loses access", async () => {
    await asCommit(db, A, (tx) =>
      tx.query(`delete from public.coach_client where coach_id = $1 and client_id = $2`, [A, C]),
    );
    const e = await one<{ status: string }>(db, `select status from public.enrollments where client_id = $1`, [C]);
    expect(e!.status).toBe("ended");
    await as(db, C, async (tx) => {
      expect(await count(tx, `select 1 from public.menu`)).toBe(0);
    });
  });

  it("ensure_my_program is idempotent; ensure_default_program is not exposed", async () => {
    const p1 = await as(db, X, async (tx) => (await one<{ p: string }>(tx, `select public.ensure_my_program() as p`))!.p);
    expect(p1).toBeTruthy();
    await expect(
      as(db, X, (tx) => tx.query(`select public.ensure_default_program($1)`, [A])),
    ).rejects.toThrow(/permission denied/);
    const a1 = await as(db, A, async (tx) => (await one<{ p: string }>(tx, `select public.ensure_my_program() as p`))!.p);
    expect(a1).toBe(pa);
  });
});

describe("EC-58 backfill of existing data", () => {
  it("moves menus, meals, rules and policies into a default program without loss", async () => {
    const db = await freshDb({ before: "0015" });
    await createUser(db, A, "נירית");
    await createUser(db, C, "דנה");
    await db.query(`insert into public.coach_client (coach_id, client_id, status) values ($1, $2, 'active')`, [A, C]);
    const meal = await one<{ id: string }>(
      db,
      `insert into public.meal_library (coach_id, type, text) values ($1, 'dinner', 'פשטידה') returning id`,
      [A],
    );
    const menu = await one<{ id: string }>(
      db,
      `insert into public.menu (coach_id, name, publish_date) values ($1, 'שבוע 1', '2000-01-01') returning id`,
      [A],
    );
    await db.query(`insert into public.menu_meal (menu_id, meal_id) values ($1, $2)`, [menu!.id, meal!.id]);
    await db.query(`insert into public.coach_rules (coach_id, water_goal_ml) values ($1, 2400)`, [A]);
    await db.query(`insert into public.coach_menu_policy (coach_id, policy) values ($1, 'cumulative')`, [A]);
    await db.query(`insert into public.client_menu_policy (coach_id, client_id, policy) values ($1, $2, 'full_pool')`, [A, C]);

    await migrateRest(db, "0015");

    const pa = await programOf(db, A);
    for (const t of ["meal_library", "menu", "coach_rules", "client_menu_policy"]) {
      const r = await one<{ n: number }>(db, `select count(*)::int as n from public.${t} where program_id = $1`, [pa]);
      expect(r!.n, t).toBe(1);
    }
    expect(
      (await one<{ policy: string }>(db, `select policy from public.program_menu_policy where program_id = $1`, [pa]))!.policy,
    ).toBe("cumulative");
    expect(
      (await one<{ status: string }>(db, `select status from public.enrollments where client_id = $1`, [C]))!.status,
    ).toBe("active");
    await as(db, C, async (tx) => {
      expect(await count(tx, `select 1 from public.menu`)).toBe(1);
      expect(await count(tx, `select 1 from public.meal_library`)).toBe(1);
    });
  }, 60000);
});
