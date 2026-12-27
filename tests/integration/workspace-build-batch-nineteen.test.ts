import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const value = async (db: PoolClient, sql: string, p: unknown[] = []) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const become = (db: PoolClient, sub: string, aal = "aal2") =>
  db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub, role: "authenticated", aal })]);
/** Runs a statement as the database owner, then returns to the signed-in person. */
const inspect = async (db: PoolClient, sql: string, p: unknown[] = []) => {
  await db.query("reset role");
  const result = await db.query(sql, p);
  await db.query("set local role authenticated");
  return result.rows;
};
type Deleted = { rows: { id: string; name: string; blocked: string | null }[] };

describe.skipIf(!TEST_DATABASE_URL)("build batch nineteen", () => {
  it("restores deleted records in scope and explains what prevents it", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const [sara, rahul] = [await userId("sara@falcon.dev"), await userId("rahul@falcon.dev")];
    const ids: Record<string, string> = {};
    await withSetup(
      async (db) => {
        const add = async (key: string, sql: string, p: unknown[]) => {
          ids[key] = (await db.query(sql, p)).rows[0].id;
        };
        await add(
          "company",
          "insert into public.companies(organization_id,name,owner_id,deleted_at) values($1,'QA B19 company',$2,now()) returning id",
          [org, sara],
        );
        const deal =
          "insert into public.deals(organization_id,pipeline_id,stage_id,name,currency,value,owner_id) select $1,pipeline_id,id,$2,'AED',10,$3 from public.pipeline_stages where organization_id=$1 and kind='open' order by sort_order limit 1 returning id";
        await add("deal", deal, [org, "QA B19 deal", sara]);
        await add("colleague", deal, [org, "QA B19 colleague", rahul]);
        await add(
          "product",
          "insert into public.products(organization_id,item_type,name,currency,unit_price) values($1,'product','QA B19 product','AED',5) returning id",
          [org],
        );
        await add(
          "task",
          "insert into public.activities(organization_id,type,subject,owner_id,company_id) values($1,'task','QA B19 task',$2,null) returning id",
          [org, sara],
        );
        await db.query("update public.deals set deleted_at=now() where id=any($1)", [[ids.deal, ids.colleague]]);
        await db.query("update public.products set deleted_at=now(),status='inactive' where id=$1", [ids.product]);
        await db.query("update public.activities set deleted_at=now() where id=$1", [ids.task]);
      },
      owner,
      async (db) => {
        const list = (table: string) =>
          value(db, "public.workspace_deleted_records($1,$2,0,100)", [org, table]) as Promise<Deleted>;
        const restore = "public.workspace_restore_record($1,$2,$3)";
        const find = async (table: string, id: string) => (await list(table)).rows.find((row) => row.id === id);
        expect(await find("deals", ids.deal!)).toMatchObject({ name: "QA B19 deal", blocked: null });
        expect(await value(db, restore, [org, "products", ids.product])).toBe(true);
        expect((await db.query("select status from public.products where id=$1", [ids.product])).rows).toEqual([
          { status: "inactive" },
        ]);
        await expectDbError(db, `select ${restore}`, [org, "leads", ids.deal], /Invalid record type/);
        await expectDbError(db, "select public.workspace_deleted_records($1,'deals',0,10)", [other], /permission/i);

        await become(db, sara);
        // Sara works with her own records only, so a colleague's deleted deal is neither listed nor restored.
        expect(await find("deals", ids.colleague!)).toBeUndefined();
        expect(await value(db, restore, [org, "deals", ids.colleague])).toBe(false);
        expect(await value(db, restore, [org, "deals", ids.deal])).toBe(true);
        expect(await value(db, restore, [org, "deals", ids.deal])).toBe(false);
        expect(await value(db, restore, [org, "activities", ids.task])).toBe(true);
        expect(
          await inspect(
            db,
            "select action from public.audit_logs where organization_id=$1 and entity_id::text=$2 and action='deal.restored'",
            [org, ids.deal],
          ),
        ).toHaveLength(1);
      },
    );
  });

  it("keeps a record deleted while something it belongs to is deleted", async () => {
    const org = await orgId("falcon-interiors");
    const sara = await userId("sara@falcon.dev");
    let task = "";
    let deal = "";
    await withSetup(
      async (db) => {
        deal = (
          await db.query(
            "insert into public.deals(organization_id,pipeline_id,stage_id,name,currency,value,owner_id) select $1,pipeline_id,id,'QA B19 parent','AED',1,$2 from public.pipeline_stages where organization_id=$1 and kind='open' order by sort_order limit 1 returning id",
            [org, sara],
          )
        ).rows[0].id;
        task = (
          await db.query(
            "insert into public.activities(organization_id,type,subject,owner_id,deal_id) values($1,'task','QA B19 child',$2,$3) returning id",
            [org, sara, deal],
          )
        ).rows[0].id;
        await db.query("update public.activities set deleted_at=now() where id=$1", [task]);
        await db.query("update public.deals set deleted_at=now() where id=$1", [deal]);
      },
      owner,
      async (db) => {
        const rows = ((await value(db, "public.workspace_deleted_records($1,'activities',0,100)", [org])) as Deleted)
          .rows;
        expect(rows.find((row) => row.id === task)?.blocked).toBe("linked");
        expect(await value(db, "public.workspace_restore_record($1,'activities',$2)", [org, task])).toBe(false);
        expect(await value(db, "public.workspace_restore_record($1,'deals',$2)", [org, deal])).toBe(true);
        expect(await value(db, "public.workspace_restore_record($1,'activities',$2)", [org, task])).toBe(true);
      },
    );
  });

  it("opens a role's standard dashboard until the person picks their own", async () => {
    const org = await orgId("falcon-interiors");
    const [sara, me] = [await userId("sara@falcon.dev"), await userId("owner@falcon.dev")];
    const layout = (hidden: string[]) => JSON.stringify({ order: ["agenda", "recent"], hidden });
    await withSetup(
      async (db) => {
        await db.query("delete from private.workspace_shared_presets where organization_id=$1 and kind='dashboard'", [
          org,
        ]);
        await db.query(
          "delete from private.workspace_preset_choices where organization_id=$1 and user_id=$2 and kind='dashboard'",
          [org, sara],
        );
        await db.query(
          "insert into private.workspace_shared_presets(organization_id,kind,name,settings,role_id,created_by) select $1,'dashboard','QA B19 role',$2,role_id,$4 from public.organization_memberships where organization_id=$1 and user_id=$3",
          [org, layout(["recent"]), sara, me],
        );
        await db.query(
          "insert into private.workspace_shared_presets(organization_id,kind,name,settings,created_by) values($1,'dashboard','QA B19 everyone',$2,$3)",
          [org, layout([]), me],
        );
      },
      owner,
      async (db) => {
        const call = "public.workspace_presets($1,'dashboard',$2,$3)";
        const shared = (await value(db, call, [org, "list", null])).shared as { id: string; name: string }[];
        const id = (name: string) => shared.find((row) => row.name === name)!.id;
        await become(db, sara);
        expect((await value(db, call, [org, "load_default", null])).status).toBe("none");
        await expectDbError(db, `select ${call}`, [org, "set_standard", id("QA B19 role")], /permission/i);
        await become(db, me);
        for (const name of ["QA B19 everyone", "QA B19 role"])
          expect((await value(db, call, [org, "set_standard", id(name)])).status).toBe("ok");
        await become(db, sara);
        expect((await value(db, call, [org, "load_default", null])).view.hidden).toEqual(["recent"]);
        expect((await value(db, call, [org, "default", id("QA B19 everyone")])).status).toBe("ok");
        expect((await value(db, call, [org, "load_default", null])).view.hidden).toEqual([]);
        await value(db, call, [org, "clear_default", null]);
        await become(db, me);
        await value(db, call, [org, "clear_standard", id("QA B19 role")]);
        await become(db, sara);
        expect((await value(db, call, [org, "load_default", null])).view.hidden).toEqual([]);
      },
    );
  });

  it("shows an invited meeting to the participant without opening the record", async () => {
    const org = await orgId("falcon-interiors");
    const [sara, rahul, me] = [
      await userId("sara@falcon.dev"),
      await userId("rahul@falcon.dev"),
      await userId("owner@falcon.dev"),
    ];
    let meeting = "";
    await withSetup(
      async (db) => {
        meeting = (
          await db.query(
            "insert into public.activities(organization_id,type,subject,owner_id,start_at,end_at) values($1,'meeting','QA B19 meeting',$2,now()+interval '1 day',now()+interval '25 hours') returning id",
            [org, me],
          )
        ).rows[0].id;
      },
      owner,
      async (db) => {
        const read = "public.workspace_my_meeting_invitations($1,now(),now()+interval '3 days')";
        await become(db, sara);
        expect(JSON.stringify(await value(db, read, [org]))).not.toContain(meeting);
        await become(db, me);
        await value(db, "public.workspace_meeting_participants($1,$2,'add',$3)", [org, meeting, sara]);
        await become(db, sara);
        const row = (await value(db, read, [org])).find((item: { id: string }) => item.id === meeting);
        expect(row).toMatchObject({ subject: "QA B19 meeting", can_open: false });
        expect((await db.query("select id from public.activities where id=$1", [meeting])).rows).toEqual([]);
        const notice = await inspect(
          db,
          "select link from public.notifications where user_id=$1 and type='meeting.invited' order by created_at desc limit 1",
          [sara],
        );
        expect(notice[0].link).toMatch(/^\/app\/calendar\?view=day&date=\d{4}-\d{2}-\d{2}$/);
        await become(db, rahul);
        expect(JSON.stringify(await value(db, read, [org]))).not.toContain(meeting);
        await expectDbError(
          db,
          "select public.workspace_my_meeting_invitations($1,now(),now()+interval '90 days')",
          [org],
          /Invalid period/,
        );
      },
    );
  });

  it("reminds administrators once about an unpaid invoice", async () => {
    const org = await orgId("falcon-interiors");
    const [me, sara] = [await userId("owner@falcon.dev"), await userId("sara@falcon.dev")];
    const numbers = ["QA-B19-DUE", "QA-B19-LATE", "QA-B19-FAR"];
    await withSetup(
      async (db) => {
        const today = "(now() at time zone 'Asia/Dubai')::date";
        for (const [number, days] of [
          [numbers[0], 3],
          [numbers[1], -2],
          [numbers[2], 20],
        ])
          await db.query(
            `insert into public.billing_invoices(organization_id,invoice_number,status,currency,issue_date,due_date,subtotal,total) values($1,$2,'issued','AED',${today}-10,${today}+$3::int,100,100)`,
            [org, number, days],
          );
      },
      owner,
      async (db) => {
        await expectDbError(db, "select public.emit_workspace_invoice_notices(500)", [], /permission denied/i);
        await inspect(db, "select public.emit_workspace_invoice_notices(500)");
        await inspect(db, "select public.emit_workspace_invoice_notices(500)");
        const seen = (who: string) =>
          inspect(db, "select type from public.notifications where user_id=$1 and title ~ 'QA-B19' order by type", [
            who,
          ]);
        expect((await seen(me)).map((row) => row.type)).toEqual([
          "subscription.invoice_due",
          "subscription.invoice_overdue",
        ]);
        expect(await seen(sara)).toEqual([]);
      },
    );
  });

  it("counts the last 30 days of runs for people who manage automations", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const sara = await userId("sara@falcon.dev");
    let flow = "";
    await withSetup(
      async (db) => {
        flow = (
          await db.query(
            "insert into public.automation_workflows(organization_id,name,trigger_event,actions,is_active) values($1,'QA B19 flow','lead.created',jsonb_build_array(jsonb_build_object('type','notify')),false) returning id",
            [org],
          )
        ).rows[0].id;
        for (const [status, days] of [
          ["succeeded", 1],
          ["succeeded", 2],
          ["failed", 3],
          ["succeeded", 40],
        ])
          await db.query(
            "insert into public.automation_executions(organization_id,workflow_id,trigger_event,entity_type,entity_id,status,created_at) values($1,$2,'lead.created','leads',gen_random_uuid(),$3,now()-make_interval(days=>$4))",
            [org, flow, status, days],
          );
      },
      owner,
      async (db) => {
        const read = "public.workspace_automation_usage($1)";
        expect((await value(db, read, [org]))[flow]).toEqual({ succeeded: 2, failed: 1, skipped: 0, waiting: 0 });
        await expectDbError(db, `select ${read}`, [other], /permission/i);
        await become(db, sara);
        await expectDbError(db, `select ${read}`, [org], /permission/i);
      },
    );
  });
});
