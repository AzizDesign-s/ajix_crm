import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_quotation_title_qa" ||
    Boolean(target.search),
)("restricted quotation title", () => {
  it("uses number-only summaries for hidden titles, prevents raw and direct protected writes, and preserves draft customer notes", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      admin = await userId("owner@falcon.dev");
    const q = randomUUID(),
      v = randomUUID(),
      number = "QA-QUOTE-NUMBER-ONLY",
      title = "QA confidential quote title";
    let role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, actor],
          )
        ).rows[0].role_id;
        for (const key of [
          "quotations.read",
          "quotations.update",
          "quotations.create",
          "quotations.approve",
          "reports.read",
        ])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, role, key],
          );
        await db.query(
          "insert into public.quotations(id,organization_id,quote_number,title,owner_id) values($1,$2,$3,$4,$5)",
          [q, org, number, title, actor],
        );
        await db.query(
          "insert into public.quotation_versions(id,organization_id,quotation_id,version_no,customer_notes,internal_notes) values($1,$2,$3,1,'QA public unchanged','QA private metadata')",
          [v, org, q],
        );
        await db.query("select private.allow_workflow('quotation')");
        await db.query("update public.quotations set current_version_id=$1 where id=$2", [v, q]);
        await db.query("select private.end_workflow('quotation')");
        await db.query(
          "insert into public.quotation_approvals(organization_id,quotation_id,version_id,requested_by) values($1,$2,$3,$4)",
          [org, q, v, actor],
        );
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        const setAccess = async (access: string) => {
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: admin, role: "authenticated", aal: "aal2" }),
          ]);
          await db.query("select public.save_field_permissions($1,$2,$3)", [
            org,
            role,
            JSON.stringify([{ entity: "quotation", field: "title", access }]),
          ]);
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
          ]);
        };
        const visible = "select title from public.quotations where organization_id=$1 and id=$2";
        const search = "select public.global_search($1,$2) d";
        const save = "select public.save_quotation_draft($1,$2)";
        const create = "select public.create_quotation($1,$2)";
        const preflight = "select public.workspace_quotation_internal_note($1,$2,$3) d";
        const summary = "select public.workspace_quotation_summary($1,0,10,$2) d";
        const newQuote = JSON.stringify({
          title: "QA allowed new",
          items: [{ name: "QA Item", quantity: 1, unit_price: 10 }],
        });
        await setAccess("hidden");
        expect((await db.query(visible, [org, q])).rows).toEqual([]);
        expect(
          (
            await db.query(
              "select customer_notes,total from public.quotation_versions where organization_id=$1 and id=$2",
              [org, v],
            )
          ).rows,
        ).toEqual([]);
        expect((await db.query(preflight, [org, q, v])).rows[0].d).toBeNull();
        expect((await db.query(summary, [org, number])).rows[0].d.rows).toEqual([
          expect.objectContaining({ id: q, quote_number: number }),
        ]);
        expect((await db.query(summary, [org, title])).rows[0].d.rows).toEqual([]);
        expect((await db.query(search, [org, title])).rows[0].d.quotations).toEqual([]);
        expect((await db.query(search, [org, number])).rows[0].d.quotations).toEqual([
          { id: q, label: number, sublabel: null },
        ]);
        expect(
          (await db.query("select public.workspace_approval_inbox_page($1,'submitted',1) d", [org])).rows[0].d.rows,
        ).toContainEqual(
          expect.objectContaining({ quotation_id: q, quote_number: number, title: null, can_open: false }),
        );
        await expectDbError(db, summary, [foreign, number], /permission/i);
        await expectDbError(db, create, [org, newQuote], /permission/i);
        await expectDbError(db, save, [q, JSON.stringify({ title })], /permission/i);
        await db.query(save, [q, JSON.stringify({ customer_notes: "QA changed customer note without title" })]);
        await setAccess("read");
        expect((await db.query(visible, [org, q])).rows).toEqual([{ title }]);
        expect((await db.query("select customer_notes from public.quotation_versions where id=$1", [v])).rows).toEqual([
          { customer_notes: "QA changed customer note without title" },
        ]);
        await expectDbError(db, create, [org, newQuote], /permission/i);
        await expectDbError(db, save, [q, JSON.stringify({ title: "QA unauthorized rename" })], /permission/i);
        await expectDbError(
          db,
          "update public.quotations set title='QA raw unauthorized rename' where id=$1",
          [q],
          /permission/i,
        );
        await db.query(save, [q, JSON.stringify({ title, customer_notes: "QA public note still editable" })]);
        await setAccess("edit");
        await db.query(save, [q, JSON.stringify({ title: "QA authorized rename" })]);
        expect((await db.query(visible, [org, q])).rows).toEqual([{ title: "QA authorized rename" }]);
        expect((await db.query(create, [org, newQuote])).rows[0].create_quotation).toBeTruthy();
      },
    );
  });
});
