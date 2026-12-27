import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.search);
afterAll(closePool);

describe.skipIf(!enabled)("workspace lead projection", () => {
  it("redacts hidden fields without widening row scope", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev");
    const peer = await userId("rahul@falcon.dev");
    const foreign = await asUser(
      { email: "owner@oasis.dev" },
      async (db) =>
        (await db.query("select id from public.leads where organization_id=$1 and deleted_at is null limit 1", [other]))
          .rows[0]?.id,
    );
    expect(foreign).toBeTruthy();
    let owned: string;
    let peerLead: string;
    await withSetup(
      async (db) => {
        owned = (
          await db.query(
            "select id from public.leads where organization_id=$1 and owner_id=$2 and deleted_at is null limit 1",
            [org, actor],
          )
        ).rows[0].id;
        peerLead = (
          await db.query(
            "select id from public.leads where organization_id=$1 and owner_id=$2 and deleted_at is null limit 1",
            [org, peer],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.field_permissions (organization_id,role_id,entity,field,access) select organization_id,role_id,'lead',v.field,v.access from public.organization_memberships cross join (values ('email','hidden'),('phone','read'),('first_name','hidden')) v(field,access) where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
          [org, actor],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const project = async (target: string | null, orgId: string = org) =>
          (await db.query("select public.workspace_lead_projection($1,$2,0,100) result", [orgId, target])).rows[0]
            .result;
        const detail = await project(owned);
        expect(detail.rows).toHaveLength(1);
        expect(detail.rows[0]).toMatchObject({ id: owned, owner_id: actor });
        expect(detail.rows[0]).toHaveProperty("phone");
        for (const key of [
          "email",
          "email_normalized",
          "phone_normalized",
          "custom_fields",
          "external_ref",
          "description",
          "full_name",
          "first_name",
          "last_name",
        ]) {
          expect(detail.rows[0]).not.toHaveProperty(key);
        }
        const list = await project(null);
        expect(list.rows.length).toBeGreaterThan(0);
        expect(list.rows.every((row: { owner_id: string }) => row.owner_id === actor)).toBe(true);
        expect((await project(peerLead)).rows).toEqual([]);
        expect((await project(foreign)).rows).toEqual([]);
        await expectDbError(db, "select public.workspace_lead_projection($1)", [other], /permission/i);
      },
    );
  });

  it("preserves Full-admin visible email and bounds the output", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      const { result } = (await db.query("select public.workspace_lead_projection($1,null,0,1) result", [org])).rows[0];
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]).toHaveProperty("email");
      expect(result.hasMore).toBe(true);
    });
  });
});
