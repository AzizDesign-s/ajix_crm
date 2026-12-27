import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  process.env.AJIX_DISPOSABLE_QUOTATIONS === "1" &&
  target &&
  ["127.0.0.1", "[::1]"].includes(target.hostname) &&
  target.pathname === "/ajix_quotation_access_qa" &&
  !target.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("disposable quotation read access", () => {
  it("preserves safe own summaries with restrictive grants and blocks hidden raw pricing", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const employee = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev");
    await withSetup(
      async (db) => {
        // Model a restrictive hosted Data API. All role/data changes are rolled back by withSetup.
        const tables =
          "public.quotations,public.quotation_versions,public.quotation_items,public.quotation_approvals,public.quotation_responses";
        await db.query(
          `revoke all on ${tables} from public,anon,authenticated; grant select on ${tables} to authenticated;`,
        );
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'quotations.read','own' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict (role_id,permission_key) do update set scope='own'",
          [org, employee],
        );
        await db.query(
          "delete from public.role_permissions where permission_key='quotations.approve' and role_id=(select role_id from public.organization_memberships where organization_id=$1 and user_id=$2)",
          [org, employee],
        );
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'product','unit_price','hidden' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict (role_id,entity,field) do update set access='hidden'",
          [org, employee],
        );
        await db.query(
          "insert into public.quotations(organization_id,quote_number,title,owner_id) values($1,'DISPOSABLE-QA-OWN','Internal label',$2),($1,'DISPOSABLE-QA-PEER','Other employee',$3)",
          [org, employee, peer],
        );
        await db.query(
          "insert into public.quotation_versions(organization_id,quotation_id,version_no,total) select organization_id,id,1,125 from public.quotations where organization_id=$1 and quote_number='DISPOSABLE-QA-OWN'",
          [org],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const raw = await db.query("select total from public.quotation_versions where organization_id=$1", [org]);
        expect(raw.rows).toEqual([]);
        const { rows } = await db.query(
          "select public.workspace_quotation_summary($1,0,10,'DISPOSABLE-QA') as result",
          [org],
        );
        expect(rows[0]?.result.total).toBe(1);
        expect(rows[0]?.result.rows[0]).toMatchObject({ quote_number: "DISPOSABLE-QA-OWN" });
        for (const key of ["total", "title", "contact_id", "company_id", "deal_id", "internal_notes"])
          expect(rows[0]?.result.rows[0]).not.toHaveProperty(key);
        await expectDbError(db, "select public.workspace_quotation_summary($1)", [foreign], /permission/i);
      },
    );
  });
});
