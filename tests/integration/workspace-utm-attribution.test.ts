import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const u = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  u && u.hostname === "127.0.0.1" && !u.search && u.pathname === "/ajix_workspace_utm_attribution_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("workspace UTM attribution", () => {
  it("uses real tags, suppresses arbitrary values, and respects own record and hidden field scope", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      reader = await userId("sara@falcon.dev"),
      outsider = await userId("manager@falcon.dev");
    let role = "";
    let baseline: { source: string; medium: string; count: number }[] = [];
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, reader],
          )
        ).rows[0].role_id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,key,case when key='leads.read' then 'own'::public.record_scope else 'all'::public.record_scope end from public.permissions where key in ('marketing.read','leads.read') on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [org, role],
        );
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: reader, role: "authenticated", aal: "aal2" }),
        ]);
        baseline = (await db.query("select public.workspace_utm_attribution_summary($1) v", [org])).rows[0].v.rows;
        const status = (
          await db.query(
            "select id from public.lead_statuses where organization_id=$1 and category='open' order by is_default desc,id limit 1",
            [org],
          )
        ).rows[0].id;
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        const add = async (assignee: string, tag: object, day: number) =>
          db.query(
            "insert into public.leads(organization_id,first_name,status_id,owner_id,utm,created_at) values($1,'Synthetic lead',$2,$3,$4,now()+$5::int*interval '1 day')",
            [org, status, assignee, tag, day],
          );
        await add(
          reader,
          {
            utm_source: " GOOGLE ",
            source: "instagram",
            utm_medium: "CPC",
            private: "https://example.invalid/sensitive",
          },
          -1,
        );
        await add(reader, { source: "meta", ad_id: "SIMULATED-SECRET" }, -1);
        await add(
          reader,
          { utm_source: "https://example.invalid/invite", utm_medium: "fake.email@example.invalid" },
          -1,
        );
        await add(outsider, { utm_source: "facebook", utm_medium: "paid_social" }, -1);
        await add(reader, { utm_source: "Bing" }, -31);
        await add(reader, { utm_source: "linkedin" }, 1);
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const q = "select public.workspace_utm_attribution_summary($1) v";
        const read = async () => (await db.query(q, [org])).rows[0].v;
        const data = await read();
        expect(data).toMatchObject({
          from_day: expect.any(String),
          to_day: expect.any(String),
          truncated: false,
          rows: expect.any(Array),
        });
        const delta = data.rows
          .map((row: { source: string; medium: string; count: number }) => ({
            ...row,
            count:
              row.count -
              (baseline.find((prior) => prior.source === row.source && prior.medium === row.medium)?.count ?? 0),
          }))
          .filter((row: { count: number }) => row.count !== 0);
        expect(delta).toHaveLength(3);
        expect(delta).toEqual(
          expect.arrayContaining([
            { source: "google", medium: "paid_click", count: 1 },
            { source: "meta", medium: "unattributed", count: 1 },
            { source: "other", medium: "other", count: 1 },
          ]),
        );
        expect(
          delta.every((r: { source: string }) => !["facebook", "linkedin", "bing", "instagram"].includes(r.source)),
        ).toBe(true);
        expect(JSON.stringify(data)).not.toMatch(/example.invalid|SIMULATED-SECRET|utm_source|Synthetic lead/i);
        await expectDbError(db, q, [other], /permission/i);
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','utm','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, q, [org], /permission/i);
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, q, [org], /permission/i);
      },
    );
  });
});
