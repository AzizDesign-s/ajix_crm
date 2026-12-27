import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, userId, TEST_DATABASE_URL, withSetup, expectDbError } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "workspace global search permissions",
  () => {
    it("does not search hidden email or disclose it in a result, and refuses another workspace", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty"),
        actor = await userId("sara@falcon.dev");
      let id = "";
      await withSetup(
        async (db) => {
          id = (
            await db.query(
              "update leads set first_name='SyntheticSearchVisible',last_name=null,email='hidden-search-qa@example.invalid',phone=null,company_name=null where id=(select id from leads where organization_id=$1 and owner_id=$2 and deleted_at is null limit 1) returning id",
              [org, actor],
            )
          ).rows[0]!.id;
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'lead','email','hidden' from organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, actor],
          );
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const hidden = (await db.query("select global_search($1,$2) as result", [org, "hidden-search-qa"])).rows[0]!
            .result;
          expect(hidden.leads).toEqual([]);
          const visible = (await db.query("select global_search($1,$2) as result", [org, "SyntheticSearchVisible"]))
            .rows[0]!.result;
          expect(visible.leads).toEqual([{ id, label: "SyntheticSearchVisible", sublabel: null }]);
          await expectDbError(db, "select global_search($1,'anything')", [other], /permission|forbidden/i);
        },
      );
    });
    it("finds only authorized products and task checklists; hides SKU and out-of-scope tasks", async () => {
      const org = await orgId("falcon-interiors"),
        actor = await userId("sara@falcon.dev");
      const supervisor = await userId("owner@falcon.dev");
      let product = "",
        task = "";
      await withSetup(
        async (db) => {
          product = (
            await db.query(
              "update public.products set name='QA Search Product',sku='QA Hidden SKU',owner_id=$2 where id=(select id from public.products where organization_id=$1 and deleted_at is null limit 1) returning id",
              [org, actor],
            )
          ).rows[0].id;
          task = (
            await db.query(
              "update public.activities set subject='QA Search Task',type='task',owner_id=$2 where id=(select id from public.activities where organization_id=$1 and deleted_at is null limit 1) returning id",
              [org, supervisor],
            )
          ).rows[0].id;
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'product','sku','hidden' from organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, actor],
          );
          await db.query(
            "insert into role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'activities.read','own' from organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, actor],
          );
        },
        { email: "owner@falcon.dev" },
        async (db) => {
          const search = (await db.query("select global_search($1,'QA Search') result", [org])).rows[0].result;
          expect(search.products).toEqual(
            expect.arrayContaining([expect.objectContaining({ id: product, label: "QA Search Product" })]),
          );
          expect(search.tasks).toEqual(
            expect.arrayContaining([expect.objectContaining({ id: task, label: "QA Search Task" })]),
          );
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: actor, role: "authenticated", aal: "aal1" }),
          ]);
          expect(
            (await db.query("select global_search($1,'QA Hidden SKU') result", [org])).rows[0].result.products,
          ).toEqual([]);
          expect(
            (await db.query("select global_search($1,'QA Search Task') result", [org])).rows[0].result.tasks,
          ).toEqual([]);
        },
      );
    });
    it("searches only employee names an authorized MFA-verified manager may open", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty"),
        owner = await userId("owner@falcon.dev"),
        sara = await userId("sara@falcon.dev"),
        manager = await userId("manager@falcon.dev");
      let member = "";
      await withSetup(
        async (db) => {
          await db.query(
            "update public.profiles set full_name=case when id=$1 then 'QA Employee Higher' else 'QA Employee Lower' end where id in ($1,$2)",
            [owner, sara],
          );
          member = (
            await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              sara,
            ])
          ).rows[0].id;
        },
        { email: "owner@falcon.dev", aal: "aal2" },
        async (db) => {
          const search = "select public.global_search($1,$2) result";
          const detail = (await db.query("select public.workspace_employee_card($1,$2) result", [org, member])).rows[0]
            .result;
          const found = (await db.query(search, [org, "QA Employee Lower"])).rows[0].result.employees;
          expect(found).toEqual([{ id: member, label: detail.display_name, sublabel: null }]);
          await expectDbError(db, search, [other, "QA Employee Lower"], /forbid|permission/i);
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: owner, role: "authenticated", aal: "aal1" }),
          ]);
          expect((await db.query(search, [org, "QA Employee Lower"])).rows[0].result.employees).toEqual([]);
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: manager, role: "authenticated", aal: "aal2" }),
          ]);
          expect((await db.query(search, [org, "QA Employee Higher"])).rows[0].result.employees).toEqual([]);
        },
      );
    });
  },
);
