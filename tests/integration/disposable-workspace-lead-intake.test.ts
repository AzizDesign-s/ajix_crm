import { Client } from "pg";
import { describe, expect, it } from "vitest";

const suite = process.env.AJIX_DISPOSABLE_LEAD_INTAKE_TEST === "1" ? describe : describe.skip;
type Health = {
  website: { forms: number; active_forms: number; lifetime_submissions: number };
  meta: { total: number; processed: number; needs_review: number; last_received_at: string | null };
  recent_meta_events: { status: string; received_at: string; processed_at: string | null }[];
};

suite("workspace Lead Intake (disposable loopback)", () => {
  it("bounds metadata and enforces tenant, marketing permission and entitlement without exposing payloads", async () => {
    const db = new Client({
      host: "127.0.0.1",
      port: 55439,
      user: "postgres",
      database: "ajix_lead_intake_qa",
      connectionTimeoutMillis: 4000,
      statement_timeout: 5000,
    });
    await db.connect();
    try {
      await db.query("begin");
      const {
        rows: [seed],
      } = await db.query<{ workspace: string; other: string; actor: string; colleague: string; role: string }>(`
        select f.id as workspace,o.id as other,
          (select u.user_id from public.organization_memberships u join public.organization_roles r on r.id=u.role_id where u.organization_id=f.id and r.name='Standard User' order by u.user_id limit 1) as actor,
          (select u.role_id from public.organization_memberships u join public.organization_roles r on r.id=u.role_id where u.organization_id=f.id and r.name='Standard User' order by u.user_id limit 1) as role,
          (select u.user_id from public.organization_memberships u join public.organization_roles r on r.id=u.role_id where u.organization_id=f.id and r.name='Manager' limit 1) as colleague
        from public.organizations f, public.organizations o where f.slug='falcon-interiors' and o.slug='oasis-realty'`);
      if (!seed?.actor || !seed.colleague) throw Error("Synthetic fixtures missing");
      await db.query(
        "insert into public.organization_module_entitlements(organization_id,module_key,grant_type) values($1,'marketing','grant') on conflict(organization_id,module_key) do update set grant_type='grant',expires_at=null",
        [seed.workspace],
      );
      await db.query(
        "insert into public.organization_module_activations(organization_id,module_key,is_active) values($1,'marketing',true) on conflict(organization_id,module_key) do update set is_active=true",
        [seed.workspace],
      );
      await db.query(
        "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'marketing.read','all') on conflict(role_id,permission_key) do nothing",
        [seed.workspace, seed.role],
      );
      await db.query(
        "delete from public.role_permissions p using public.organization_memberships m where m.organization_id=$1 and m.user_id=$2 and m.role_id=p.role_id and p.permission_key='marketing.read'",
        [seed.workspace, seed.colleague],
      );
      const login = async (user: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: user, role: "authenticated", aal: "aal2" }),
        ]);
      };
      const read = async (id = seed.workspace) => {
        const {
          rows: [row],
        } = await db.query<{ result: Health }>("select public.workspace_lead_intake_health($1) as result", [id]);
        if (!row) throw Error("Missing intake result");
        return row.result;
      };
      const deny = async (id = seed.workspace) => {
        await db.query("savepoint denial");
        await expect(read(id)).rejects.toMatchObject({ code: "42501" });
        await db.query("rollback to savepoint denial");
      };
      await login(seed.actor);
      const before = await read();
      await deny(seed.other);

      await db.query("reset role");
      await db.query(
        "insert into public.web_forms(organization_id,name,is_active,submissions_count) values ($1,'Synthetic website active',true,3),($1,'Synthetic website inactive',false,4),($2,'Excluded tenant',true,100)",
        [seed.workspace, seed.other],
      );
      await db.query(
        `
        insert into public.webhook_events(provider,event_id,organization_id,signature_valid,status,payload,error,received_at)
        select 'meta','lead-intake-qa-'||i,$1,true,
          case when i=1 then 'failed' when i=2 then 'received' else 'processed' end,
          '{"email":"private@example.test","credential":"private-token"}','private failure',now()-i*interval '1 second'
        from generate_series(1,28) as i
      `,
        [seed.workspace],
      );
      await db.query(
        `
        insert into public.webhook_events(provider,event_id,organization_id,signature_valid,status,received_at) values
        ('meta','lead-intake-qa-foreign',$2,true,'failed',now()),
        ('meta','lead-intake-qa-unknown',null,true,'rejected',now()),
        ('meta','lead-intake-qa-old',$1,true,'failed',now()-interval '31 days'),
        ('other','lead-intake-qa-other-provider',$1,true,'failed',now())
      `,
        [seed.workspace, seed.other],
      );
      await login(seed.actor);
      const after = await read();
      expect(after.website).toEqual({
        forms: before.website.forms + 2,
        active_forms: before.website.active_forms + 1,
        lifetime_submissions: before.website.lifetime_submissions + 7,
      });
      expect(after.meta).toMatchObject({
        total: before.meta.total + 28,
        processed: before.meta.processed + 26,
        needs_review: before.meta.needs_review + 1,
      });
      expect(after.recent_meta_events).toHaveLength(25);
      expect(after.recent_meta_events[0]?.status).toBe("failed");
      expect(Object.keys(after.recent_meta_events[0] ?? {}).sort()).toEqual(["processed_at", "received_at", "status"]);
      expect(JSON.stringify(after)).not.toMatch(/private@example|private-token|private failure|lead-intake-qa-/);

      await login(seed.colleague);
      await deny();
      await db.query("reset role");
      await db.query(
        "update public.organization_module_activations set is_active=false where organization_id=$1 and module_key='marketing'",
        [seed.workspace],
      );
      await login(seed.actor);
      await deny();
      await db.query("set local role anon");
      await deny();
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
