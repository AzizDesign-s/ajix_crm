import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("employee assigned records and recent performance", () => {
  it("intersects authorized employee-card access with each business record scope and current ownership", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty"),
      manager = await userId("manager@falcon.dev"),
      target = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev");
    let role = "",
      member = "";
    let expectedLeads = 0,
      expectedRecent = 0,
      expectedActivities = 0,
      expectedTasks = 0;
    await withSetup(
      async (db) => {
        member = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            target,
          ])
        ).rows[0].id;
        role = (
          await db.query(
            "insert into public.organization_roles(organization_id,key,name,rank) values($1,'qa_employee_record_summary','QA record summary',99) returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'team.read','all'),($1,$2,'team.manage','all'),($1,$2,'leads.read','all'),($1,$2,'activities.read','all'),($1,$2,'deals.read','own')",
          [org, role],
        );
        await db.query(
          "update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3",
          [role, org, manager],
        );
        await db.query(
          "insert into public.leads(organization_id,owner_id,first_name) values($1,$2,'QA target lead'),($1,$3,'QA peer lead')",
          [org, target, peer],
        );
        await db.query(
          "insert into public.activities(organization_id,owner_id,type,status,subject,completed_at) values($1,$2,'task','completed','QA target task',now()),($1,$3,'task','completed','QA peer task',now())",
          [org, target, peer],
        );
        const expected = (
          await db.query(
            `select (select count(*)::int from public.leads where organization_id=$1 and owner_id=$2 and deleted_at is null and archived_at is null) as leads,(select count(*)::int from public.leads where organization_id=$1 and owner_id=$2 and deleted_at is null and archived_at is null and created_at>=(((now() at time zone o.timezone)::date-29)::timestamp at time zone o.timezone) and created_at<=now()) as recent,(select count(*)::int from public.activities where organization_id=$1 and owner_id=$2 and deleted_at is null) as activities,(select count(*)::int from public.activities where organization_id=$1 and owner_id=$2 and deleted_at is null and type='task' and status='completed' and completed_at>=(((now() at time zone o.timezone)::date-29)::timestamp at time zone o.timezone) and completed_at<=now()) as tasks from public.organizations o where o.id=$1`,
            [org, target],
          )
        ).rows[0];
        expectedLeads = expected.leads;
        expectedRecent = expected.recent;
        expectedActivities = expected.activities;
        expectedTasks = expected.tasks;
      },
      { email: "manager@falcon.dev", aal: "aal2" },
      async (db) => {
        const read = async () =>
          (await db.query("select public.workspace_employee_record_summary($1,$2) as data", [org, member])).rows[0]
            .data;
        expect(await read()).toMatchObject({
          scope: "manager",
          assigned: {
            leads: expectedLeads,
            contacts: null,
            companies: null,
            deals: null,
            quotations: null,
            activities: expectedActivities,
          },
          performance: { new_leads: expectedRecent, won_deals: null, completed_tasks: expectedTasks },
        });
        await expectDbError(
          db,
          "select public.workspace_employee_record_summary($1,$2)",
          [foreign, member],
          /permission/i,
        );
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','owner_id','hidden')",
          [org, role],
        );
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: manager, role: "authenticated", aal: "aal2" }),
        ]);
        expect(await read()).toMatchObject({
          assigned: { leads: null, activities: expectedActivities },
          performance: { new_leads: null, completed_tasks: expectedTasks },
        });
      },
    );
  });
});
