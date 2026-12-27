import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" && url.port === "55439" && url.pathname === "/ajix_generic_lead_tag_qa" && !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("reviewed generic own-lead tagging", () => {
  it("holds foreign and malformed tags, adds one authorized tag, dedupes, caps, audits, and checks current actor/record", async () => {
    const [org, other, actor, sara, outsider] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
      userId("sara@falcon.dev"),
      userId("omar@oasis.dev"),
    ]);
    const db = await getPool().connect();
    try {
      await db.query("begin");
      await db.query("update public.automation_workflows set is_active=false");
      await db.query(
        "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
      );
      await db.query("insert into auth.mfa_factors(id,user_id,status) values(gen_random_uuid(),$1,'verified')", [
        actor,
      ]);
      const lead = (
        await db.query(
          "insert into public.leads(organization_id,first_name,status_id,owner_id) select $1,'Synthetic tag QA',id,$2 from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id",
          [org, actor],
        )
      ).rows[0].id;
      const otherLead = (
        await db.query(
          "insert into public.leads(organization_id,first_name,status_id,owner_id) select $1,'Synthetic peer tag QA',id,$2 from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id",
          [org, sara],
        )
      ).rows[0].id;
      const foreignLead = (
        await db.query(
          "insert into public.leads(organization_id,first_name,status_id,owner_id) select $1,'Synthetic other workspace tag QA',id,$2 from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id",
          [other, outsider],
        )
      ).rows[0].id;
      const insertTag = async (tenant: string, name: string) =>
        (await db.query("insert into public.tags(organization_id,name) values($1,$2) returning id", [tenant, name]))
          .rows[0].id;
      const tag = await insertTag(org, "Synthetic reviewed tag"),
        foreignTag = await insertTag(other, "Synthetic foreign tag"),
        extraTag = await insertTag(org, "Synthetic bounded tag"),
        deletedTag = await insertTag(org, "Synthetic deleted tag");
      const auth = async (sub = actor, aal = "aal2") => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub, role: "authenticated", aal }),
        ]);
      };
      const reset = async () => {
        await db.query("reset role");
        await db.query("select set_config('request.jwt.claims','{}',true)");
      };
      const worker = async () => {
        await db.query("set local role service_role");
        await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ role: "service_role" })]);
        await db.query("select public.process_automation(500)");
        await reset();
      };
      const activate =
        "insert into public.automation_workflows(organization_id,name,trigger_event,actions,is_active) values($1,'Tag action QA','lead.created',$2,true) returning id";
      const actions = (tag_id: string) => JSON.stringify([{ type: "add_tag", tag_id }]);
      await auth();
      await expectDbError(db, activate, [org, actions(foreignTag)], /current tag|permission/i);
      await expectDbError(db, activate, [org, actions("not-a-uuid")], /reviewed activation|permission/i);
      await expectDbError(db, activate, [org, actions(randomUUID())], /current tag|permission/i);
      await expectDbError(db, "select * from public.record_tags", [], /permission/i);
      const rule = (await db.query(activate, [org, actions(tag)])).rows[0].id;
      await reset();
      const queue = async (flow: string, entity = lead) =>
        (
          await db.query(
            "insert into public.automation_executions(organization_id,workflow_id,trigger_event,entity_type,entity_id) values($1,$2,'lead.created','lead',$3) returning id",
            [org, flow, entity],
          )
        ).rows[0].id;
      const status = async (id: string) =>
        (await db.query("select status,error,result from public.automation_executions where id=$1", [id])).rows[0];
      const list = async (tenant = org, entity = lead) =>
        (await db.query("select public.workspace_lead_tag_list($1,$2) tags", [tenant, entity])).rows[0].tags;
      const good = await queue(rule),
        peer = await queue(rule, otherLead),
        cross = await queue(rule, foreignLead);
      await worker();
      expect(await status(good)).toMatchObject({
        status: "succeeded",
        result: [{ type: "add_tag", ok: true, changed: true }],
      });
      for (const id of [peer, cross])
        expect(await status(id)).toMatchObject({
          status: "skipped",
          error: "Current automation activation authority or record unavailable",
        });
      const repeated = await queue(rule);
      await worker();
      expect(await status(repeated)).toMatchObject({
        status: "succeeded",
        result: [{ type: "add_tag", ok: true, changed: false }],
      });
      const audit = async () =>
        (
          await db.query(
            "select actor_type,actor_id,changes from public.audit_logs where organization_id=$1 and entity_type='lead' and entity_id=$2 and action='record.tag_added'",
            [org, lead],
          )
        ).rows;
      expect(await audit()).toEqual([
        {
          actor_type: "system",
          actor_id: null,
          changes: { tag_id: tag, authorized_actor_id: actor, workflow_id: rule, execution_id: good },
        },
      ]);
      await auth();
      expect(await list()).toEqual([{ id: tag, name: "Synthetic reviewed tag" }]);
      expect(await list(other, foreignLead)).toBeNull();
      await reset();
      await auth(outsider, "aal1");
      expect(await list()).toBeNull();
      await reset();
      await auth(sara, "aal1");
      expect(await list()).toBeNull();
      expect(await list(org, otherLead)).toEqual([]);
      await reset();

      // Within the disposable transaction, create associations up to the same
      // 30-record cap used by the hardened directory tag mutation.
      await db
        .query(
          "with t as (insert into public.tags(organization_id,name) select $1,'Synthetic cap '||i from generate_series(1,29) i returning id) insert into public.record_tags(organization_id,tag_id,entity_type,entity_id) select $1,t.id,'lead',$2 from t",
          [org, lead],
        )
        .catch(async () => {
          throw new Error("Unexpected synthetic cap setup");
        });
      await auth();
      const over = (await db.query(activate, [org, actions(extraTag)])).rows[0].id;
      await reset();
      const capped = await queue(over);
      await worker();
      expect(await status(capped)).toMatchObject({ status: "failed", error: "record_tag_limit" });
      expect(
        (
          await db.query(
            "select count(*)::int n from public.record_tags where organization_id=$1 and entity_type='lead' and entity_id=$2",
            [org, lead],
          )
        ).rows[0].n,
      ).toBe(30);
      expect(await audit()).toHaveLength(1);
      await auth();
      const deletedRule = (await db.query(activate, [org, actions(deletedTag)])).rows[0].id;
      await reset();
      const deleted = await queue(deletedRule);
      await db.query("delete from public.tags where id=$1 and organization_id=$2", [deletedTag, org]);
      await worker();
      expect(await status(deleted)).toMatchObject({
        status: "skipped",
        error: "Current automation activation authority or record unavailable",
      });
      const stale = await queue(rule);
      await db.query("update public.leads set owner_id=$1 where id=$2 and organization_id=$3", [sara, lead, org]);
      await worker();
      expect(await status(stale)).toMatchObject({
        status: "skipped",
        error: "Current automation activation authority or record unavailable",
      });
      await auth(sara, "aal1");
      expect(await list()).toHaveLength(30);
      await reset();
      const role = (
        await db.query(
          "select m.role_id,r.is_superuser from public.organization_memberships m join public.organization_roles r on r.id=m.role_id where m.organization_id=$1 and m.user_id=$2",
          [org, sara],
        )
      ).rows[0];
      expect(role.is_superuser).toBe(false);
      const field =
        "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','tags',$3) on conflict(role_id,entity,field) do update set access=excluded.access";
      await db.query(field, [org, role.role_id, "hidden"]);
      await auth(sara, "aal1");
      expect(await list()).toBeNull();
      await reset();
      await db.query(field, [org, role.role_id, "read"]);
      await auth(sara, "aal1");
      expect(await list()).toHaveLength(30);
      await expectDbError(
        db,
        "select public.update_workspace_directory_tag($1,'lead',$2,$3,true)",
        [org, lead, extraTag],
        /permission/i,
      );
    } finally {
      await db.query("rollback");
      db.release();
    }
  });
});
