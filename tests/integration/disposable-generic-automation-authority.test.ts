import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  ["/ajix_generic_authority_qa", "/ajix_generic_lead_tag_qa"].includes(url.pathname) &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("reviewed generic automation authority", () => {
  it("rejects foreign recipient/assignment, rechecks generation and actor, preserves real self effects", async () => {
    const [org, other, actor, outsider] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
      userId("omar@oasis.dev"),
    ]);
    const db = await getPool().connect();
    try {
      await db.query("begin");
      await db.query("update public.automation_workflows set is_active=false");
      await db.query(
        "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
      );
      const factor = (
        await db.query(
          "insert into auth.mfa_factors(id,user_id,status) values(gen_random_uuid(),$1,'verified') returning id",
          [actor],
        )
      ).rows[0].id;
      const lead = (
        await db.query(
          "insert into public.leads(organization_id,first_name,status_id,owner_id) select $1,'Synthetic authority QA',id,$2 from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id",
          [org, actor],
        )
      ).rows[0].id;
      const foreign = (
        await db.query("select id from public.leads where organization_id=$1 and deleted_at is null limit 1", [other])
      ).rows[0].id;
      const edit = (
        await db.query(
          "select id from public.leads where organization_id=$1 and owner_id<>$2 and deleted_at is null limit 1",
          [org, actor],
        )
      ).rows[0].id;
      const auth = async (aal: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal }),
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
      const rule =
        "insert into public.automation_workflows(organization_id,name,trigger_event,actions,is_active,created_by) values($1,'Authorization QA','lead.created',$2,true,$3) returning id";
      const actions = [
        { type: "notify", title: "Synthetic authority notice" },
        { type: "create_task", subject: "Synthetic authority follow-up" },
        { type: "update_field", field: "priority", value: "urgent" },
      ];
      await auth("aal1");
      await expectDbError(db, rule, [org, JSON.stringify(actions), actor], /reviewed activation|permission/i);
      await auth("aal2");
      for (const action of [
        { type: "notify", recipient: outsider },
        { type: "create_task", assign_to: outsider },
        { type: "assign_owner", user_id: outsider },
        { type: "send_email", template_id: randomUUID() },
        { type: "update_field", field: "score", value: 100 },
      ])
        await expectDbError(db, rule, [org, JSON.stringify([action]), actor], /reviewed activation|permission/i);
      const w = (await db.query(rule, [org, JSON.stringify(actions), outsider])).rows[0].id;
      await expectDbError(db, "select * from private.workspace_generic_automation_activations", [], /permission/i);
      await reset();
      // A forged created_by never becomes the activating actor.
      expect(
        (
          await db.query("select actor_id from private.workspace_generic_automation_activations where workflow_id=$1", [
            w,
          ])
        ).rows[0].actor_id,
      ).toBe(actor);
      const queue = async (entity: string, flow = w) =>
        (
          await db.query(
            "insert into public.automation_executions(organization_id,workflow_id,trigger_event,entity_type,entity_id) values($1,$2,'lead.created','lead',$3) returning id",
            [org, flow, entity],
          )
        ).rows[0].id;
      const status = async (id: string) =>
        (await db.query("select status,error from public.automation_executions where id=$1", [id])).rows[0];
      const yes = await queue(lead),
        wrong = await queue(edit),
        cross = await queue(foreign);
      await worker();
      expect(await status(yes)).toMatchObject({ status: "succeeded" });
      for (const id of [wrong, cross])
        expect(await status(id)).toMatchObject({
          status: "skipped",
          error: "Current automation activation authority or record unavailable",
        });
      expect(
        (
          await db.query(
            "select user_id,organization_id from public.notifications where title='Synthetic authority notice'",
          )
        ).rows,
      ).toEqual([{ user_id: actor, organization_id: org }]);
      expect(
        (await db.query("select owner_id,lead_id from public.activities where subject='Synthetic authority follow-up'"))
          .rows,
      ).toEqual([{ owner_id: actor, lead_id: lead }]);
      expect((await db.query("select priority from public.leads where id=$1", [lead])).rows[0].priority).toBe("urgent");
      const stale = await queue(lead);
      await auth("aal2");
      await db.query("update public.automation_workflows set is_active=false where id=$1", [w]);
      await db.query("update public.automation_workflows set is_active=true where id=$1", [w]);
      await reset();
      await worker();
      expect(await status(stale)).toMatchObject({
        status: "skipped",
        error: "Current automation activation authority or record unavailable",
      });
      const expired = await queue(lead);
      await db.query(
        "update private.workspace_generic_automation_activations set expires_at=now()-interval '1 second' where workflow_id=$1",
        [w],
      );
      await worker();
      expect(await status(expired)).toMatchObject({
        status: "skipped",
        error: "Current automation activation authority or record unavailable",
      });
      await auth("aal2");
      await db.query("update public.automation_workflows set is_active=false where id=$1", [w]);
      await db.query("update public.automation_workflows set is_active=true where id=$1", [w]);
      await reset();
      const revoked = await queue(lead);
      await db.query("delete from auth.mfa_factors where id=$1", [factor]);
      await worker();
      expect(await status(revoked)).toMatchObject({
        status: "skipped",
        error: "Current automation activation authority or record unavailable",
      });
      const legacy = (
        await db.query(rule, [
          org,
          JSON.stringify([{ type: "notify", recipient: outsider, title: "Unapproved external notice" }]),
          actor,
        ])
      ).rows[0].id;
      const old = await queue(lead, legacy);
      await worker();
      expect(await status(old)).toMatchObject({
        status: "skipped",
        error: "Current automation activation authority or record unavailable",
      });
      expect(
        (await db.query("select count(*)::int n from public.notifications where title='Unapproved external notice'"))
          .rows[0].n,
      ).toBe(0);
      expect(
        (await db.query("select count(*)::int n from public.notifications where title='Synthetic authority notice'"))
          .rows[0].n,
      ).toBe(1);
    } finally {
      await db.query("rollback");
      db.release();
    }
  });

  it("holds only exact generic-origin email jobs and leaves other sources and history intact", async () => {
    const db = await getPool().connect();
    try {
      await db.query("begin");
      const template = randomUUID(),
        execution = randomUUID(),
        old = randomUUID(),
        other = randomUUID(),
        done = randomUUID();
      const payload = JSON.stringify({ template_id: template, synthetic: true });
      const insert =
        "insert into public.background_jobs(id,type,payload,idempotency_key,status,attempts,run_at) values($1,'email.send',$2,$3,$4,$5,now()-interval '1 hour')";
      await db.query(insert, [old, payload, "automation:" + execution + ":" + template, "queued", 1]);
      await db.query(insert, [other, payload, "independent:" + execution, "queued", 1]);
      await db.query(insert, [done, payload, "automation:" + randomUUID() + ":" + template, "succeeded", 1]);
      await db.query("set local role service_role");
      await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ role: "service_role" })]);
      const claimed = (await db.query("select id from public.claim_jobs('synthetic-qa',50)")).rows.map((r) => r.id);
      expect(claimed).not.toContain(old);
      expect(claimed).toContain(other);
      expect(claimed).not.toContain(done);
      await db.query("select public.complete_job($1,false,'synthetic independent failure')", [other]);
      await db.query("reset role");
      const state = async (id: string) =>
        (await db.query("select status,last_error,attempts,payload from public.background_jobs where id=$1", [id]))
          .rows[0];
      expect(await state(old)).toMatchObject({
        status: "dead",
        last_error: "Generic automation email held: reviewed activation authority unavailable",
        attempts: 1,
        payload: JSON.parse(payload),
      });
      expect(await state(other)).toMatchObject({
        status: "failed",
        last_error: "synthetic independent failure",
        attempts: 2,
      });
      expect(await state(done)).toMatchObject({ status: "succeeded", attempts: 1 });
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: await userId("admin@ajix.dev"), role: "authenticated", aal: "aal2" }),
      ]);
      await expectDbError(db, "select public.retry_job($1)", [old], /reviewed activation/);
      await db.query("reset role");
      expect(await state(old)).toMatchObject({ status: "dead", attempts: 1 });
    } finally {
      await db.query("rollback");
      db.release();
    }
  });
});
