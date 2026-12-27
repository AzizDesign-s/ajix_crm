import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("personal lead conversion cohort", () => {
  it("counts only the snapshot's own non-deleted creation cohort and withholds conversion when its field is hidden", async () => {
    const org = await orgId("oasis-realty"),
      other = await orgId("falcon-interiors");
    const actor = await userId("omar@oasis.dev"),
      peer = await userId("owner@oasis.dev");
    let role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "insert into public.organization_roles(organization_id,key,name,rank) values ($1,'qa_personal_conversion','QA conversion',5) returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'leads.read','own')",
          [org, role],
        );
        await db.query(
          "update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3",
          [role, org, actor],
        );
      },
      { email: "omar@oasis.dev", aal: "aal2" },
      async (db) => {
        const read = async (target = org) =>
          (await db.query("select public.workspace_personal_performance($1,30) as v", [target])).rows[0].v;
        const act = async (user = actor) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: user, role: "authenticated", aal: "aal2" }),
          ]);
        };
        const before = await read();
        expect(before.leads).toBeTypeOf("number");
        expect(before.cohort_converted).toBeTypeOf("number");
        await db.query("reset role");
        const fixture = await db.query<{ id: string; first_name: string }>(
          `insert into public.leads(organization_id,owner_id,first_name,created_at,deleted_at) values
          ($1,$2,'QA own converted',now()-interval '2 hours',null),
          ($1,$2,'QA own unconverted',now()-interval '2 hours',null),
          ($1,$3,'QA peer converted',now()-interval '2 hours',null),
          ($1,$2,'QA own deleted',now()-interval '2 hours',now()),
          ($1,$2,'QA earlier cohort',now()-interval '60 days',null) returning id,first_name`,
          [org, actor, peer],
        );
        await act(peer);
        for (const name of ["QA own converted", "QA peer converted", "QA earlier cohort"]) {
          const id = fixture.rows.find((row) => row.first_name === name)?.id;
          expect(id).toBeTruthy();
          const result = await db.query("select public.convert_lead($1,$2::jsonb) as v", [
            id,
            JSON.stringify({ contact_mode: "new", company_mode: "none", create_deal: false }),
          ]);
          expect(result.rows[0].v.already_converted).toBe(false);
        }
        await act();
        const after = await read();
        expect(after.leads - before.leads).toBe(2);
        expect(after.cohort_converted - before.cohort_converted).toBe(1);
        await expectDbError(db, "select public.workspace_personal_performance($1,30)", [other], /permission/i);
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','converted_at','hidden')",
          [org, role],
        );
        await act();
        expect(await read()).toMatchObject({ leads: after.leads, cohort_converted: null });
      },
    );
  });
});
