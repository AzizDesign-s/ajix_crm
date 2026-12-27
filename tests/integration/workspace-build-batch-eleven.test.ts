import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const as = (db: PoolClient, sub: string, aal = "aal2") =>
  db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub, role: "authenticated", aal })]);
const value = async (db: PoolClient, sql: string, p: unknown[] = []) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const factor = (db: PoolClient, user: string) =>
  db.query(
    "insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,created_at,updated_at,secret) values(gen_random_uuid(),$1,gen_random_uuid()::text,'totp','verified',now(),now(),'QA')",
    [user],
  );
const POLICY = "public.workspace_security_policy($1,$2,$3,$4)";
const RESET = "public.workspace_reset_employee_two_factor($1,$2,$3)";
const REMIND = "public.workspace_task_reminder($1,$2,$3,$4)";
const people = async () => ({
  org: await orgId("falcon-interiors"),
  boss: await userId("owner@falcon.dev"),
  sara: await userId("sara@falcon.dev"),
  outsider: await userId("owner@oasis.dev"),
});

// These read real Auth tables, which a plain PostgreSQL test database does not have.
const withAuth = it.skipIf(process.env.E2E_LOCAL_AUTH_QA !== "1");

describe.skipIf(!TEST_DATABASE_URL)("build batch eleven", () => {
  withAuth("closes every shared access gate for unverified sessions once the policy starts", async () => {
    const { org, boss, sara, outsider } = await people();
    await withSetup(
      async (db) => void (await factor(db, boss)),
      owner,
      async (db) => {
        const access = async () => ({
          level: await value(db, "public.get_workspace_context($1)->>'access_level'", [org]),
          leads: (await db.query("select count(*)::int n from public.leads where organization_id=$1", [org])).rows[0].n,
          blocks: await value(db, "public.my_two_factor_blocks()"),
        });
        await as(db, sara, "aal1");
        const before = await access();
        expect(before.level).toBe("write");
        expect(before.leads).toBeGreaterThan(0);
        expect(before.blocks).toEqual([]);

        await as(db, boss);
        await db.query(`select ${POLICY}`, [org, "save", "everyone", 7]);
        await as(db, sara, "aal1");
        expect(await access()).toEqual(before);
        const mine = await value(db, POLICY, [org, "read", null, null]);
        expect(mine).toMatchObject({
          two_factor: "everyone",
          applies: true,
          manage: false,
          waiting: null,
          history: null,
        });

        await as(db, boss);
        await db.query(`select ${POLICY}`, [org, "save", "administrators", 0]);
        await as(db, sara, "aal1");
        expect((await access()).level).toBe("write");
        await as(db, boss, "aal1");
        expect((await access()).level).toBe("none");

        await as(db, boss);
        await db.query(`select ${POLICY}`, [org, "save", "everyone", 0]);
        await as(db, sara, "aal1");
        expect(await access()).toEqual({ level: "none", leads: 0, blocks: [org] });
        await expectDbError(db, `select ${POLICY}`, [org, "read", null, null], /permission/i);
        await expectDbError(db, "select public.workspace_report_reminders($1,'list')", [org], /permission/i);
        expect(await value(db, "private.permission_scope($1,'leads.read')", [org])).toBeNull();
        expect(await value(db, "private.has_full_workspace_membership($1)", [org])).toBe(false);
        await as(db, sara);
        expect(await access()).toEqual(before);

        // Another workspace is not affected.
        await as(db, outsider, "aal1");
        expect((await access()).blocks).toEqual([]);

        await as(db, boss);
        await db.query(`select ${POLICY}`, [org, "save", "optional", null]);
        const read = await value(db, POLICY, [org, "read", null, null]);
        expect(read.history.map(({ two_factor }: { two_factor: string }) => two_factor)).toEqual([
          "optional",
          "everyone",
          "administrators",
          "everyone",
        ]);
        await as(db, sara, "aal1");
        expect(await access()).toEqual(before);
      },
    );
  });

  withAuth("lets only a verified administrator change the policy, and tells those affected", async () => {
    const { org, boss, sara, outsider } = await people();
    await withSetup(
      async () => {},
      owner,
      async (db) => {
        for (const bad of [
          ["everyone", 3],
          ["everyone", null],
          ["optional", 7],
          ["nobody", 0],
        ])
          await expectDbError(db, `select ${POLICY}`, [org, "save", ...bad], /invalid security policy/i);
        await as(db, boss, "aal1");
        await expectDbError(db, `select ${POLICY}`, [org, "save", "everyone", 0], /permission/i);
        for (const person of [sara, outsider]) {
          await as(db, person);
          await expectDbError(db, `select ${POLICY}`, [org, "save", "everyone", 0], /permission/i);
        }
        await as(db, boss);
        expect((await value(db, POLICY, [org, "save", "optional", null])).status).toBe("unchanged");
        const { waiting } = await value(db, POLICY, [org, "read", null, null]);
        await db.query(`select ${POLICY}`, [org, "save", "everyone", 30]);
        await db.query("reset role");
        const notices = await db.query(
          "select user_id from public.notifications where organization_id=$1 and type='security.two_factor_required'",
          [org],
        );
        expect(notices.rows.map(({ user_id }) => user_id)).toContain(sara);
        expect(notices.rows.map(({ user_id }) => user_id)).not.toContain(boss);
        expect(waiting.everyone).toBeGreaterThanOrEqual(notices.rowCount!);
      },
    );
  });

  withAuth("recovers a lost second factor only through a verified administrator", async () => {
    const { org, boss, sara, outsider } = await people();
    let member = "";
    await withSetup(
      async (db) => {
        await factor(db, boss);
        await factor(db, sara);
        await db.query(
          "insert into auth.sessions(id,user_id,created_at,updated_at) values(gen_random_uuid(),$1,now(),now())",
          [sara],
        );
        member = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            sara,
          ])
        ).rows[0].id;
      },
      owner,
      async (db) => {
        const help = () => value(db, "public.request_two_factor_help()->>'status'");
        expect(await help()).toBe("not_needed");
        await as(db, sara, "aal1");
        expect(await help()).toBe("sent");
        expect(await help()).toBe("already");
        await expectDbError(db, `select ${RESET}`, [org, member, "in_person"], /permission/i);
        await as(db, outsider);
        await expectDbError(db, `select ${RESET}`, [org, member, "in_person"], /permission/i);
        await as(db, boss, "aal1");
        await expectDbError(db, `select ${RESET}`, [org, member, "in_person"], /permission/i);
        await as(db, boss);
        await expectDbError(db, `select ${RESET}`, [org, member, "email"], /identity/i);
        const inbox = await db.query("select link from public.notifications where type='security.two_factor_help'");
        expect(inbox.rows).toEqual([{ link: `/app/team/${member}` }]);
        expect(await value(db, RESET, [org, member, "video_call"])).toEqual({ status: "reset" });
        expect(await value(db, RESET, [org, member, "video_call"])).toEqual({ status: "none" });
        await db.query("reset role");
        expect((await db.query("select 1 from auth.mfa_factors where user_id=$1", [sara])).rowCount).toBe(0);
        expect((await db.query("select 1 from auth.sessions where user_id=$1", [sara])).rowCount).toBe(0);
        expect((await db.query("select 1 from auth.mfa_factors where user_id=$1", [boss])).rowCount).toBeGreaterThan(0);
        const audit = await db.query(
          "select changes->>'identity_check' how from public.audit_logs where action='employee.two_factor_reset' and entity_id=$1",
          [member],
        );
        expect(audit.rows).toEqual([{ how: "video_call" }]);
      },
    );
  });

  withAuth("never resets an account that is also used elsewhere", async () => {
    const { org, boss, sara, outsider } = await people();
    let member = "";
    await withSetup(
      async (db) => {
        await factor(db, boss);
        await factor(db, sara);
        const other = await db.query(
          "select m.organization_id,r.id role from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and not r.is_superuser where m.user_id=$1 limit 1",
          [outsider],
        );
        await db.query(
          "insert into public.organization_memberships(organization_id,user_id,role_id,status) values($1,$2,$3,'active')",
          [other.rows[0].organization_id, sara, other.rows[0].role],
        );
        member = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            sara,
          ])
        ).rows[0].id;
      },
      owner,
      async (db) => {
        expect(await value(db, RESET, [org, member, "in_person"])).toEqual({ status: "shared" });
        await as(db, sara, "aal1");
        expect(await value(db, "public.request_two_factor_help()")).toEqual({ status: "support" });
      },
    );
  });

  it("adds a subtask with the parent's records, or nothing at all", async () => {
    const { org, sara, outsider } = await people();
    let parent = "",
      deal = "";
    await withSetup(
      async (db) => {
        deal = (
          await db.query("select id from public.deals where organization_id=$1 and deleted_at is null limit 1", [org])
        ).rows[0].id;
        parent = (
          await db.query(
            "insert into public.activities(organization_id,type,subject,owner_id,deal_id,priority) values($1,'task','QA eleven',$2,$3,'high') returning id",
            [org, sara, deal],
          )
        ).rows[0].id;
      },
      owner,
      async (db) => {
        const add = "select public.workspace_create_subtask($1,$2,$3,null) data";
        await as(db, sara);
        const child = (await db.query(add, [org, parent, "  First step "])).rows[0].data.id;
        const row = await db.query("select subject,owner_id,deal_id,priority from public.activities where id=$1", [
          child,
        ]);
        expect(row.rows).toEqual([{ subject: "First step", owner_id: sara, deal_id: deal, priority: "high" }]);
        await expectDbError(db, add, [org, parent, " "], /title/i);
        const count = async () =>
          (await db.query("select count(*)::int n from public.activities where organization_id=$1", [org])).rows[0].n;
        const before = await count();
        await expectDbError(db, add, [org, child, "Too deep"], /another subtask/i);
        expect(await count()).toBe(before);
        await as(db, outsider);
        await expectDbError(db, add, [org, parent, "Nope"], /permission/i);
      },
    );
  });

  it("delivers a personal reminder once, and only while the task is open and visible", async () => {
    const { org, boss, sara, outsider } = await people();
    const tasks: string[] = [];
    await withSetup(
      async (db) => {
        for (const subject of ["QA remind", "QA finished", "QA not mine"])
          tasks.push(
            (
              await db.query(
                "insert into public.activities(organization_id,type,subject,owner_id) values($1,'task',$2,$3) returning id",
                [org, subject, subject === "QA not mine" ? boss : sara],
              )
            ).rows[0].id,
          );
      },
      owner,
      async (db) => {
        const soon = new Date(Date.now() + 3_600_000).toISOString();
        await as(db, sara);
        for (const task of tasks.slice(0, 2)) await db.query(`select ${REMIND}`, [org, task, "save", soon]);
        expect(await value(db, REMIND, [org, tasks[0], "read", null])).toMatchObject({ sent: false, open: true });
        await expectDbError(db, `select ${REMIND}`, [org, tasks[0], "save", "2020-01-01"], /future time/i);
        await expectDbError(db, "select public.emit_workspace_task_reminders(10)", [], /permission denied/i);
        await as(db, outsider);
        await expectDbError(db, `select ${REMIND}`, [org, tasks[0], "save", soon], /permission/i);
        await db.query("reset role");
        const emit = () => value(db, "public.emit_workspace_task_reminders(500)");
        const mine = async () =>
          (await db.query("select link from public.notifications where type='task.reminder' and user_id=$1", [sara]))
            .rows;
        await emit();
        expect(await mine()).toEqual([]);
        // A reminder on a task this person cannot open is dropped, not delivered.
        await db.query(
          "insert into private.workspace_task_reminders(organization_id,activity_id,user_id,remind_at) values($1,$2,$3,now())",
          [org, tasks[2], sara],
        );
        await db.query("update public.activities set status='completed' where id=$1", [tasks[1]]);
        await db.query("update private.workspace_task_reminders set remind_at=now() where organization_id=$1", [org]);
        await emit();
        await emit();
        expect(await mine()).toEqual([{ link: `/app/activities/${tasks[0]}` }]);
      },
    );
  });

  it("saves a role that limits employee details", async () => {
    const { org, sara } = await people();
    await withSetup(
      async () => {},
      owner,
      async (db) => {
        const role = await value(db, "public.save_role_with_fields($1,null,'QA eleven',null,5,$2,$3)", [
          org,
          JSON.stringify([{ key: "team.read", scope: "all" }]),
          JSON.stringify([{ entity: "employee", field: "work_phone", access: "hidden" }]),
        ]);
        const rules = await db.query("select entity,field,access from public.field_permissions where role_id=$1", [
          role,
        ]);
        expect(rules.rows).toEqual([{ entity: "employee", field: "work_phone", access: "hidden" }]);
        await db.query("reset role");
        const member = (
          await db.query(
            "update public.organization_memberships set role_id=$3 where organization_id=$1 and user_id=$2 returning id",
            [org, sara, role],
          )
        ).rows[0].id;
        await db.query("set local role authenticated");
        await as(db, sara);
        const { details } = await value(db, "public.workspace_read_employee_directory_details($1,$2)", [org, member]);
        expect(Object.keys(details)).toEqual(["employee_code"]);
      },
    );
  });
});
