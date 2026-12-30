import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const become = async (db: PoolClient, sub: string) => {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
  ]);
};
const denied = /permission|denied|forbidden|not allowed/i;
const people = async (...emails: string[]) => (await Promise.all(emails.map(userId))) as string[];
const value = async (db: PoolClient, sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows[0].v;

describe.skipIf(!TEST_DATABASE_URL)("QA round improvements", () => {
  it("lets every default employee read the whole catalogue without widening edits or costs", async () => {
    const org = await orgId("falcon-interiors");
    const [owner, sara] = await people("owner@falcon.dev", "sara@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.products(organization_id,name,owner_id,unit_price) values($1,'QA owner product',$2,10)",
          [org, owner],
        );
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        await become(db, sara!);
        expect(await value(db, "select count(*)::int v from public.products where name='QA owner product'")).toBe(1);
        const changed = await db.query("update public.products set name='Changed' where name='QA owner product'");
        expect(changed.rowCount).toBe(0);
        await db.query("reset role");
        expect(
          await value(
            db,
            "select count(*)::int v from role_permissions rp join organization_roles r on r.id=rp.role_id where r.is_system and r.key='standard_user' and rp.permission_key like 'products.cost%'",
          ),
        ).toBe(0);
        expect(
          await value(
            db,
            "select count(*)::int v from role_permissions rp join organization_roles r on r.id=rp.role_id where r.is_system and r.key in ('standard_user','manager') and rp.permission_key='products.read' and rp.scope<>'all'",
          ),
        ).toBe(0);
      },
    );
  });

  it("tells support staff about a new customer ticket and each customer reply, and nobody else", async () => {
    const org = await orgId("falcon-interiors");
    const [staff, sara, rahul] = await people("admin@ajix.dev", "sara@falcon.dev", "rahul@falcon.dev");
    await withSetup(
      async () => {},
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        await become(db, sara!);
        const ticket = await value(
          db,
          "select public.create_support_ticket($1,'Printer','technical','urgent','Help') v",
          [org],
        );
        await db.query("select public.reply_workspace_support_ticket($1,$2,'More detail')", [org, ticket]);
        const inbox = async (who: string) => {
          await become(db, who);
          return (
            await db.query("select type from public.notifications where user_id=$1 and link=$2 order by type", [
              who,
              "/admin/support?ticket=" + ticket,
            ])
          ).rows.map((row) => row.type);
        };
        expect(await inbox(staff!)).toEqual(["support.customer_reply", "support.ticket_new"]);
        expect(await inbox(rahul!)).toEqual([]);
        await become(db, staff!);
        await db.query("select public.reply_support_ticket($1,'Answer',false)", [ticket]);
        expect(await inbox(staff!)).toHaveLength(2);
      },
    );
  });

  it("lets a read-only customer write to support while other writes stay closed", async () => {
    const org = await orgId("falcon-interiors");
    const [sara] = await people("sara@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query("update public.subscriptions set status='expired' where organization_id=$1", [org]);
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        await become(db, sara!);
        expect(await value(db, "select private.org_access_level($1) v", [org])).toBe("read");
        const ticket = await value(db, "select public.create_support_ticket($1,'Renew','billing','normal','Hello') v", [
          org,
        ]);
        await db.query("select public.reply_workspace_support_ticket($1,$2,'I want to renew')", [org, ticket]);
        await expectDbError(
          db,
          "insert into public.contacts(organization_id,first_name,owner_id) values($1,'No',$2)",
          [org, sara],
          /policy|permission|denied/i,
        );
      },
    );
  });

  it("gives a suspended customer their own status, invoices for administrators only, and a limited way to write", async () => {
    const org = await orgId("falcon-interiors");
    const [staff, owner, sara, outsider] = await people(
      "admin@ajix.dev",
      "owner@falcon.dev",
      "sara@falcon.dev",
      "owner@oasis.dev",
    );
    await withSetup(
      async (db) => {
        await db.query(
          "update public.subscriptions set status='suspended',suspended_at=now() where organization_id=$1",
          [org],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const mine = async (who: string) => {
          await become(db, who);
          return value(db, "select public.my_closed_workspaces() v");
        };
        expect((await mine(owner!))[0]).toMatchObject({ id: org, state: "suspended", ticket: null });
        expect(Array.isArray((await mine(owner!))[0].invoices)).toBe(true);
        expect((await mine(sara!))[0].invoices).toBeNull();
        expect(await mine(outsider!)).toEqual([]);
        await expectDbError(db, "select public.contact_ajix_from_closed_workspace($1,'Hello there')", [org], denied);
        await become(db, owner!);
        const first = await value(db, "select public.contact_ajix_from_closed_workspace($1,'Please help us') v", [org]);
        expect(await value(db, "select public.contact_ajix_from_closed_workspace($1,'One more thing') v", [org])).toBe(
          first,
        );
        await db.query("reset role");
        const sent = await value(db, "select count(*)::int v from public.support_messages where author_id=$1", [owner]);
        await become(db, owner!);
        for (let i = sent; i < 10; i++)
          await db.query("select public.contact_ajix_from_closed_workspace($1,'Another message')", [org]);
        await expectDbError(
          db,
          "select public.contact_ajix_from_closed_workspace($1,'Too many now')",
          [org],
          /many messages/i,
        );
        await become(db, staff!);
        expect(
          await value(db, "select count(*)::int v from public.support_tickets where ticket_number=$1", [first]),
        ).toBe(1);
        expect(
          await value(db, "select public.customer_state(o) v from public.organizations o where o.id=$1", [org]),
        ).toBe("suspended");
        const board = await value(db, "select public.platform_dashboard(now()-interval '30 days',now()) v");
        expect(board.organizations.active).toBeLessThan(board.organizations.total);
      },
    );
  });

  it("finds possible duplicate leads only among records the person can read", async () => {
    const org = await orgId("falcon-interiors");
    const [owner, sara, outsider] = await people("owner@falcon.dev", "sara@falcon.dev", "owner@oasis.dev");
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.leads(organization_id,owner_id,status_id,first_name,last_name,email,phone) select $1,o.id,s.id,'Dup',o.label,o.mail,'+971 50 111 2233' from (values($2::uuid,'Sara','mine@example.test'),($3::uuid,'Owner','other@example.test')) o(id,label,mail),(select id from public.lead_statuses where organization_id=$1 and category='open' limit 1) s",
          [org, sara, owner],
        );
        await db.query(
          "update public.role_permissions set scope='own' where organization_id=$1 and permission_key='leads.read' and role_id=(select role_id from public.organization_memberships where organization_id=$1 and user_id=$2)",
          [org, sara],
        );
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        const find = async (who: string, email: string | null, phone: string | null) => {
          await become(db, who);
          return (await value(db, "select public.workspace_lead_matches($1,$2,$3) v", [org, email, phone])).map(
            (row: { name: string }) => row.name,
          );
        };
        expect(await find(sara!, null, "0501112233")).toEqual(["Dup Sara"]);
        expect(await find(sara!, "OTHER@example.test", null)).toEqual([]);
        expect(await find(sara!, null, "123")).toEqual([]);
        expect((await find(owner!, null, "0501112233")).sort()).toEqual(["Dup Owner", "Dup Sara"]);
        await become(db, outsider!);
        await expectDbError(db, "select public.workspace_lead_matches($1,'a@b.test',null)", [org], denied);
      },
    );
  });

  it("names the one assigned record in the notice, but not when that field is hidden", async () => {
    const org = await orgId("falcon-interiors");
    const [owner, sara] = await people("owner@falcon.dev", "sara@falcon.dev");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const assign = async (name: string) => {
          await become(db, owner!);
          await db.query(
            "insert into public.leads(organization_id,first_name,owner_id,status_id) select $1,$2,$3,id from public.lead_statuses where organization_id=$1 and category='open' limit 1",
            [org, name, sara],
          );
          await db.query("reset role");
          return value(
            db,
            "select string_agg(title,'|') v from public.notifications where user_id=$1 and type='assignment.leads' and title like '%'||$2||'%'",
            [sara, name],
          );
        };
        expect(await assign("QaVisible")).toBe("A lead was assigned to you: QaVisible");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) select $1,role_id,'lead','first_name','hidden' from public.organization_memberships where organization_id=$1 and user_id=$2",
          [org, sara],
        );
        expect(await assign("QaHidden")).toBeNull();
      },
    );
  });

  it("shows module use to analytics staff only", async () => {
    const [staff, owner] = await people("admin@ajix.dev", "owner@falcon.dev");
    await withSetup(
      async () => {},
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        await become(db, staff!);
        const use = await value(db, "select public.platform_module_usage() v");
        expect(use.leads.customers).toBeGreaterThan(0);
        await become(db, owner!);
        await expectDbError(db, "select public.platform_module_usage()", [], denied);
      },
    );
  });

  it("saves the final value and the win together, and changes nothing when the move is refused", async () => {
    const org = await orgId("falcon-interiors");
    const [sara, rahul] = await people("sara@falcon.dev", "rahul@falcon.dev");
    let deal = "";
    let won = "";
    let open = "";
    await withSetup(
      async (db) => {
        const pipeline = await value(
          db,
          "select p.id v from public.pipelines p where p.organization_id=$1 and exists(select 1 from public.pipeline_stages s where s.pipeline_id=p.id and s.kind='won') limit 1",
          [org],
        );
        won = await value(db, "select id v from public.pipeline_stages where pipeline_id=$1 and kind='won' limit 1", [
          pipeline,
        ]);
        open = await value(
          db,
          "select id v from public.pipeline_stages where pipeline_id=$1 and kind='open' order by id limit 1",
          [pipeline],
        );
        deal = await value(
          db,
          "insert into public.deals(organization_id,name,pipeline_id,stage_id,owner_id,value) values($1,'QA final value',$2,$3,$4,100) returning id v",
          [org, pipeline, open, sara],
        );
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        await become(db, rahul!);
        await expectDbError(db, "select public.win_deal($1,$2,5)", [deal, won], denied);
      },
    );
    await withSetup(
      async (db) => {
        const pipeline = await value(db, "select pipeline_id v from public.pipeline_stages where id=$1", [won]);
        deal = await value(
          db,
          "insert into public.deals(organization_id,name,pipeline_id,stage_id,owner_id,value) values($1,'QA final value',$2,$3,$4,100) returning id v",
          [org, pipeline, open, sara],
        );
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        await become(db, sara!);
        await expectDbError(db, "select public.win_deal($1,$2,5)", [deal, open], /won stage/i);
        await db.query("select public.win_deal($1,$2,250.5)", [deal, won]);
        const saved = (await db.query("select value::float8,status from public.deals where id=$1", [deal])).rows[0];
        expect(saved).toEqual({ value: 250.5, status: "won" });
      },
    );
  });

  it("orders tickets by urgency and can leave automatic audit lines out", async () => {
    const [staff] = await people("admin@ajix.dev");
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.audit_logs(scope,action,actor_type) values('platform','qa_rows.insert','system')",
        );
        await db.query(
          "insert into public.audit_logs(scope,action,actor_type,actor_id) values('platform','qa_rows.update','user',$1)",
          [staff],
        );
      },
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const ranks = (
          await db.query("select priority,status,queue_rank from public.support_tickets where status='open'")
        ).rows;
        const rank = (priority: string) =>
          ranks.find((row) => row.priority === priority)?.queue_rank as number | undefined;
        if (rank("urgent") !== undefined && rank("low") !== undefined)
          expect(rank("urgent")!).toBeLessThan(rank("low")!);
        await become(db, staff!);
        const total = async (extra: object) =>
          (
            await value(db, "select public.platform_audit_read($1) v", [
              JSON.stringify({ q: "qa_rows", page: 1, ...extra }),
            ])
          ).total;
        expect(await total({})).toBe(2);
        expect(await total({ automatic: "hide" })).toBe(1);
      },
    );
  });
});
