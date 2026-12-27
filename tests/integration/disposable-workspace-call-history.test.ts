import { Client } from "pg";
import { describe, expect, it } from "vitest";

const suite = process.env.AJIX_DISPOSABLE_CALL_HISTORY_TEST === "1" ? describe : describe.skip;

suite("completed call history (disposable loopback)", () => {
  it("returns only the authenticated activity owner's completed non-deleted calls in their active tenant", async () => {
    const db = new Client({
      host: "127.0.0.1",
      port: 55439,
      user: "postgres",
      database: "ajix_call_history_qa",
      connectionTimeoutMillis: 4000,
      statement_timeout: 5000,
    });
    await db.connect();
    try {
      await db.query("begin");
      const {
        rows: [seed],
      } = await db.query<{ workspace: string; foreign: string; actor: string; colleague: string; role: string }>(`
        select f.id as workspace,o.id as foreign,
          (select u.user_id from public.organization_memberships u join public.organization_roles r on r.id=u.role_id where u.organization_id=f.id and r.name='Standard User' order by u.user_id limit 1) as actor,
          (select u.role_id from public.organization_memberships u join public.organization_roles r on r.id=u.role_id where u.organization_id=f.id and r.name='Standard User' order by u.user_id limit 1) as role,
          (select u.user_id from public.organization_memberships u join public.organization_roles r on r.id=u.role_id where u.organization_id=f.id and r.is_superuser limit 1) as colleague
        from public.organizations f, public.organizations o where f.slug='falcon-interiors' and o.slug='oasis-realty'`);
      if (!seed?.actor || !seed.colleague) throw Error("Synthetic fixtures missing");
      await db.query(
        `
        insert into public.role_permissions(organization_id,role_id,permission_key,scope) values
        ($1,$2,'activities.read','own'),($1,$2,'communication.read','own')
        on conflict (role_id,permission_key) do update set scope=excluded.scope
      `,
        [seed.workspace, seed.role],
      );
      await db.query(
        `
        insert into public.activities(organization_id,owner_id,subject,type,status,direction,deleted_at) values
        ($1,$3,'Call history QA own','call','completed','inbound',null),
        ($1,$4,'Call history QA colleague','call','completed','inbound',null),
        ($2,$3,'Call history QA other tenant','call','completed','inbound',null),
        ($1,$3,'Call history QA open','call','open','inbound',null),
        ($1,$3,'Call history QA deleted','call','completed','inbound',now()),
        ($1,$3,'Call history QA unrelated','task','completed','inbound',null)
      `,
        [seed.workspace, seed.foreign, seed.actor, seed.colleague],
      );
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: seed.actor, role: "authenticated", aal: "aal2" }),
      ]);
      const scoped = (org: string) =>
        db.query<{ subject: string }>(
          `
        select subject from public.activities where organization_id=$1
          and type='call' and status='completed' and deleted_at is null and subject like 'Call history QA %'
      `,
          [org],
        );
      expect((await scoped(seed.workspace)).rows).toEqual([{ subject: "Call history QA own" }]);
      expect((await scoped(seed.foreign)).rows).toEqual([]);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
