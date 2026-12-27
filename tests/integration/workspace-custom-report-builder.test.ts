import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const u = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  u && u.hostname === "127.0.0.1" && !u.search && u.pathname === "/ajix_workspace_custom_report_builder_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("bounded real custom Report builder", () => {
  it("preserves own scope and fields, projects only chosen counts, and respects inclusive UTC dates", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      otherOwner = await userId("owner@oasis.dev"),
      outsider = await userId("manager@falcon.dev"),
      reader = await userId("sara@falcon.dev");
    const q = "select public.preview_workspace_custom_report($1,$2,$3,$4,$5) v";
    let role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, reader],
          )
        ).rows[0].role_id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,key,'own'::public.record_scope from public.permissions where key in ('reports.read','leads.read','activities.read') on conflict(role_id,permission_key) do update set scope='own'",
          [org, role],
        );
        const orgStatus = async (id: string) =>
          (
            await db.query(
              "select id from public.lead_statuses where organization_id=$1 and category='open' order by is_default desc,id limit 1",
              [id],
            )
          ).rows[0].id;
        const ownStatus = await orgStatus(org),
          otherStatus = await orgStatus(other);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        for (const [o, status, assigned, date] of [
          [org, ownStatus, reader, "2022-07-15T23:59:59.999999Z"],
          [org, ownStatus, reader, "2022-07-16T00:00:00Z"],
          [org, ownStatus, outsider, "2022-07-15T03:00:00Z"],
          [other, otherStatus, otherOwner, "2022-07-15T03:00:00Z"],
        ]) {
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: o === other ? otherOwner : owner, role: "authenticated", aal: "aal2" }),
          ]);
          await db.query(
            "insert into public.leads(organization_id,first_name,status_id,owner_id,created_at) values($1,'Synthetic private name',$2,$3,$4)",
            [o, status, assigned, date],
          );
        }
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        for (const [assigned, status] of [
          [reader, "open"],
          [reader, "completed"],
          [outsider, "open"],
        ])
          await db.query(
            "insert into public.activities(organization_id,type,subject,owner_id,created_at,due_at,status)values($1,'task','Synthetic private subject',$2,'2022-07-15T08:00:00Z','2022-07-16T00:00:00Z',$3)",
            [org, assigned, status],
          );
        await db.query("revoke select on public.leads,public.activities from authenticated");
      },
      { email: "sara@falcon.dev", aal: "aal1" },
      async (db) => {
        const run = async (dataset: string, metrics: string[]) =>
          (await db.query(q, [org, dataset, metrics, "2022-07-15", "2022-07-15"])).rows[0].v;
        const leads = await run("leads", ["count"]);
        expect(leads.rows.reduce((acc: number, r: { values: { count: number } }) => acc + r.values.count, 0)).toBe(1);
        expect(leads.truncated).toBe(false);
        expect(JSON.stringify(leads)).not.toContain("Synthetic private name");
        expect(await run("activities", ["completed", "overdue"])).toEqual({
          rows: [{ label: "task", values: { completed: 1, overdue: 1 } }],
          truncated: false,
        });
        await expectDbError(db, "select subject from public.activities", [], /permission/i);
        await expectDbError(db, q, [org, "leads", ["value"], "2022-07-15", "2022-07-15"], /invalid/i);
        await expectDbError(db, q, [org, "activities", ["total", "total"], "2022-07-15", "2022-07-15"], /invalid/i);
        await expectDbError(db, q, [org, "activities", ["total"], "2022-07-15", "2024-07-15"], /invalid/i);
        await expectDbError(db, q, [other, "activities", ["total"], "2022-07-15", "2022-07-15"], /permission/i);
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','status_id','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, q, [org, "leads", ["count"], "2022-07-15", "2022-07-15"], /permission/i);
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, q, [org, "activities", ["total"], "2022-07-15", "2022-07-15"], /permission/i);
      },
    );
  });
});
