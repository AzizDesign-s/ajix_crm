import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
afterAll(closePool);
describe.skipIf(!TEST_DATABASE_URL)("explicit lead recycling", () => {
  it("reopens only own authorized unqualified record into an active open status and preserves reason", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty"),
      sara = await userId("sara@falcon.dev"),
      rahul = await userId("rahul@falcon.dev");
    let open = "",
      unqualified = "",
      qualified = "",
      lead = "",
      peer = "";
    await withSetup(
      async (db) => {
        const { rows } = await db.query<{ id: string; category: string }>(
          "select distinct on(category) id,category from public.lead_statuses where organization_id=$1 and is_active order by category,is_default desc",
          [org],
        );
        open = rows.find((r) => r.category === "open")?.id ?? "";
        unqualified = rows.find((r) => r.category === "unqualified")?.id ?? "";
        qualified = rows.find((r) => r.category === "qualified")?.id ?? "";
        if (!open || !unqualified || !qualified) throw Error("Missing synthetic statuses");
        const inserted = await db.query<{ id: string }>(
          "insert into public.leads(organization_id,owner_id,first_name,status_id) values($1,$2,'Recycle fixture',$4),($1,$3,'Other fixture',$4) returning id",
          [org, sara, rahul, open],
        );
        lead = inserted.rows[0]?.id ?? "";
        peer = inserted.rows[1]?.id ?? "";
        if (!lead || !peer) throw Error("Missing synthetic leads");
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        const recycle = async (id: string, target: string, expected: string) =>
          (await db.query("select public.workspace_recycle_lead($1,$2,$3,$4) ok", [org, id, target, expected])).rows[0]
            ?.ok;
        expect(await recycle(lead, open, open)).toBe(false);
        expect(
          (
            await db.query("select public.workspace_move_lead_status($1,$2,$3,$4,'not_a_fit','en') moved", [
              org,
              lead,
              open,
              unqualified,
            ])
          ).rows[0]?.moved,
        ).toBe(true);
        expect(await recycle(lead, qualified, unqualified)).toBe(false);
        expect(await recycle(lead, open, qualified)).toBe(false);
        expect(await recycle(peer, open, unqualified)).toBe(false);
        await expectDbError(
          db,
          "select public.workspace_recycle_lead($1,$2,$3,$4)",
          [foreign, lead, open, unqualified],
          /forbid|permission/i,
        );
        expect(await recycle(lead, open, unqualified)).toBe(true);
        expect(await recycle(lead, open, unqualified)).toBe(false);
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select status_id,owner_id,disqualified_reason,converted_at,archived_at from public.leads where id=$1",
              [lead],
            )
          ).rows[0],
        ).toMatchObject({
          status_id: open,
          owner_id: sara,
          disqualified_reason: "Not a fit",
          converted_at: null,
          archived_at: null,
        });
      },
    );
  });
});
