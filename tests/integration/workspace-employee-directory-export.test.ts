import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
import { employeeDirectoryExportRows } from "@/features/team/workspace-employee-directory-export-model";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("employee directory CSV data boundary", () => {
  it("requires explicit permission, MFA and confirmation, intersects employee scope, and returns business fields only", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty"),
      actor = await userId("sara@falcon.dev");
    let role = "";
    let expectedName = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "insert into public.organization_roles(organization_id,key,name,rank) values($1,'qa_employee_export','QA directory export',9) returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'team.read','all'),($1,$2,'team.export','own')",
          [org, role],
        );
        await db.query(
          "update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3",
          [role, org, actor],
        );
        expectedName = (
          await db.query("select coalesce(full_name,'') as name from public.profiles where id=$1", [actor])
        ).rows[0].name;
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        const sql = "select public.workspace_export_employee_directory($1,$2) as rows";
        await expectDbError(db, sql, [org, false], /permission/i);
        await expectDbError(db, sql, [foreign, true], /permission/i);
        const rows = (await db.query(sql, [org, true])).rows[0].rows;
        expect(employeeDirectoryExportRows.safeParse(rows).success).toBe(true);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ name: expectedName, role: "QA directory export" });
        expect(Object.keys(rows[0]).sort()).toEqual(["job_title", "license", "name", "role", "status", "team"]);
        await db.query("reset role");
        const audit = (
          await db.query(
            "select changes from public.audit_logs where organization_id=$1 and actor_id=$2 and action='workspace.employee.directory_export' order by created_at desc limit 1",
            [org, actor],
          )
        ).rows[0];
        expect(audit.changes).toEqual({ count: 1 });
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal1" }),
        ]);
        await expectDbError(db, sql, [org, true], /permission/i);
        await db.query("reset role");
        await db.query(
          "delete from public.role_permissions where organization_id=$1 and role_id=$2 and permission_key='team.export'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
        ]);
        await expectDbError(db, sql, [org, true], /permission/i);
      },
    );
  });
});
