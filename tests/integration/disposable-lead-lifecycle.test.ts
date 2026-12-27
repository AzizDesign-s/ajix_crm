import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !url ||
    url.hostname !== "127.0.0.1" ||
    url.port !== "55439" ||
    url.pathname !== "/ajix_lead_lifecycle_20261223_qa" ||
    process.env.AJIX_DISPOSABLE_LEAD_LIFECYCLE !== "1",
)("lead archive lifecycle boundary", () => {
  it("preserves active lists, authorized archive/restore and history while rejecting forged lifecycle markers and new archived references", async () => {
    const org = await orgId("falcon-interiors"),
      actor = await userId("owner@falcon.dev"),
      other = await orgId("oasis-realty");
    const id = randomUUID(),
      active = randomUUID(),
      label = "QA Lead Lifecycle " + randomUUID();
    let status: string;
    await withSetup(
      async (db) => {
        status = (
          await db.query(
            "select id from lead_statuses where organization_id=$1 and category='open' and is_active limit 1",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into leads(id,organization_id,owner_id,status_id,first_name) values($1,$2,$3,$4,$5),($6,$2,$3,$4,'QA lead lifecycle active')",
          [id, org, actor, status, label, active],
        );
        await db.query(
          "insert into contacts(organization_id,owner_id,source_lead_id,first_name) values($1,$2,$3,'QA before archive')",
          [org, actor, id],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        await expectDbError(db, "update leads set archived_at=now() where id=$1", [id], /lifecycle|policy/i);
        await expectDbError(db, "update leads set converted_at=now() where id=$1", [id], /conversion|permission/i);
        await expectDbError(
          db,
          "insert into leads(organization_id,owner_id,status_id,first_name,archived_at) values($1,$2,$3,'QA forged',now())",
          [org, actor, status],
          /lifecycle|permission/i,
        );
        const set = async (record: string, op: string, tenant = org) =>
          (await db.query("select public.workspace_set_lead_archive($1,array[$2::uuid],$3) n", [tenant, record, op]))
            .rows[0].n;
        expect(await set(id, "archive")).toBe(1);
        expect(await set(id, "archive")).toBe(0);
        expect(
          (await db.query("update leads set first_name='QA denied' where id=$1 returning id", [id])).rowCount,
        ).toBe(0);
        expect((await db.query("delete from leads where id=$1 returning id", [id])).rowCount).toBe(0);
        expect(
          (await db.query("select public.workspace_lead_projection($1,$2) d", [org, id])).rows[0].d.rows[0].id,
        ).toBe(id);
        expect(
          (await db.query("select public.workspace_lead_projection($1,null,0,100) d", [org])).rows[0].d.rows.map(
            (r: { id: string }) => r.id,
          ),
        ).not.toContain(id);
        expect(
          (
            await db.query("select public.workspace_lead_projection_view($1,null,0,100,'all') d", [org])
          ).rows[0].d.rows.map((r: { id: string }) => r.id),
        ).toContain(id);
        const search = JSON.stringify((await db.query("select public.global_search($1,$2) d", [org, label])).rows[0].d);
        expect(search).not.toContain(id);
        await expectDbError(
          db,
          "select public.workspace_safe_field_update($1,'lead',$2,'{\"first_name\":\"QA forbidden\"}')",
          [org, id],
          /permission/i,
        );
        await expectDbError(
          db,
          "insert into contacts(organization_id,owner_id,source_lead_id,first_name) values($1,$2,$3,'QA invalid')",
          [org, actor, id],
          /active lead/i,
        );
        expect(
          (
            await db.query(
              "update contacts set job_title='QA historical' where source_lead_id=$1 returning source_lead_id",
              [id],
            )
          ).rows[0].source_lead_id,
        ).toBe(id);
        await expectDbError(
          db,
          "select public.workspace_set_lead_archive($1,array[$2::uuid],'restore')",
          [other, id],
          /permission/i,
        );
        expect(await set(id, "restore")).toBe(1);
        expect(await set(id, "restore")).toBe(0);
        expect(
          JSON.stringify((await db.query("select public.global_search($1,$2) d", [org, label])).rows[0].d),
        ).toContain(id);
        const payload = JSON.stringify({ contact_mode: "new", company_mode: "none", create_deal: false });
        const converted = await db.query("select public.convert_lead($1,$2::jsonb) d", [active, payload]);
        expect(converted.rows[0].d.already_converted).toBe(false);
        expect(
          (await db.query("select public.convert_lead($1,$2::jsonb) d", [active, payload])).rows[0].d.contact_id,
        ).toBe(converted.rows[0].d.contact_id);
        expect(await set(active, "archive")).toBe(0);
        await expectDbError(db, "update leads set converted_at=null where id=$1", [active], /conversion/i);
        expect(
          (
            await db.query("select public.workspace_lead_projection_view($1,null,0,100,'converted') d", [org])
          ).rows[0].d.rows.map((r: { id: string }) => r.id),
        ).toContain(active);
      },
    );
  });
});
