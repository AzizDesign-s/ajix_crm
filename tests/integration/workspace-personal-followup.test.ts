import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("personal follow-up activity performance", () => {
  it("counts actual own completed and due follow-ups and withholds metrics without activity read access", async () => {
    const org = await orgId("oasis-realty"),
      other = await orgId("falcon-interiors");
    const actor = await userId("omar@oasis.dev"),
      peer = await userId("owner@oasis.dev");
    let role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "insert into public.organization_roles(organization_id,key,name,rank) values($1,'qa_followup_performance','QA follow-up performance',5) returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'activities.read','own')",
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
        const act = async () => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
          ]);
        };
        const before = await read();
        expect(before.followups_due).toBeTypeOf("number");
        await db.query("reset role");
        await db.query(
          `insert into public.activities(organization_id,owner_id,type,status,subject,due_at,completed_at,deleted_at) values
        ($1,$2,'follow_up','completed','QA on time',now()-interval '1 day',now()-interval '2 days',null),
        ($1,$2,'follow_up','completed','QA late',now()-interval '2 days',now()-interval '1 day',null),
        ($1,$2,'follow_up','open','QA overdue',now()-interval '1 day',null,null),
        ($1,$2,'follow_up','cancelled','QA cancelled',now()-interval '1 day',null,null),
        ($1,$2,'follow_up','open','QA future',now()+interval '1 day',null,null),
        ($1,$2,'follow_up','completed','QA due earlier',now()-interval '60 days',now()-interval '1 day',null),
        ($1,$3,'follow_up','completed','QA peer',now()-interval '1 day',now()-interval '2 days',null),
        ($1,$2,'task','completed','QA task',now()-interval '1 day',now()-interval '2 days',null),
        ($1,$2,'follow_up','open','QA deleted',now()-interval '1 day',null,now())`,
          [org, actor, peer],
        );
        await act();
        const after = await read();
        expect(after.followups_completed - before.followups_completed).toBe(3);
        expect(after.followups_due - before.followups_due).toBe(3);
        expect(after.followups_on_time - before.followups_on_time).toBe(1);
        await expectDbError(db, "select public.workspace_personal_performance($1,30)", [other], /permission/i);
        await db.query("reset role");
        await db.query(
          "delete from public.role_permissions where organization_id=$1 and role_id=$2 and permission_key='activities.read'",
          [org, role],
        );
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'leads.read','own')",
          [org, role],
        );
        await act();
        expect(await read()).toMatchObject({ followups_completed: null, followups_due: null, followups_on_time: null });
      },
    );
  });
});
