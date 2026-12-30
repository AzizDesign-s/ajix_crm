import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const none = async () => {};
const value = async (db: PoolClient, sql: string, p: unknown[] = []) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const become = (db: PoolClient, sub: string, aal = "aal1") =>
  db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub, role: "authenticated", aal })]);
/** Reads what the signed-in person may not, then returns to their role. */
const inspect = async (db: PoolClient, sql: string, p: unknown[] = []) => {
  await db.query("reset role");
  const { rows } = await db.query(sql, p);
  await db.query("set local role authenticated");
  return rows;
};
const notices = (db: PoolClient, user: string, type: string) =>
  inspect(db, "select title,link from public.notifications where user_id=$1 and type=$2 and created_at=now()", [
    user,
    type,
  ]);
describe.skipIf(!TEST_DATABASE_URL)("build batch sixteen", () => {
  it("measures and protects branch targets", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const [sara, manager] = [await userId("sara@falcon.dev"), await userId("manager@falcon.dev")];
    const ids: string[] = [];
    await withSetup(
      async (db) => {
        for (const [target, code, archived] of [
          [org, "QAB16A", null],
          [org, "QAB16B", new Date()],
          [other, "QAB16C", null],
        ])
          ids.push(
            (
              await db.query(
                "insert into public.workspace_branches(organization_id,code,name,timezone,archived_at) values($1,$2,'QA B16 branch','Asia/Dubai',$3) returning id",
                [target, code, archived],
              )
            ).rows[0].id,
          );
        await db.query(
          "update public.organization_memberships set branch_id=$1 where organization_id=$2 and user_id=$3",
          [ids[0], org, sara],
        );
      },
      owner,
      async (db) => {
        const read = "select public.workspace_branch_sales_targets($1) data";
        const save = "select public.set_workspace_branch_sales_target($1,$2,$3,$4,$5) result";
        const data = async () => (await db.query(read, [org])).rows[0].data;
        const before = await data();
        const args = [org, ids[0], before.month, before.currency, "300.25"];
        expect(before.rows.map((row: { id: string }) => row.id)).not.toContain(ids[1]);
        expect((await db.query(save, args)).rows[0].result).toBe("saved");
        expect((await db.query(save, args)).rows[0].result).toBe("unchanged");
        for (const [who, currency, amount] of [
          [sara, before.currency, "7.25"],
          [sara, before.currency === "USD" ? "AED" : "USD", "98.50"],
          [manager, before.currency, "50.00"],
        ])
          await db.query(
            "insert into public.deals(organization_id,pipeline_id,stage_id,name,currency,value,owner_id) select $1,pipeline_id,id,'QA B16 won',$2,$3,$4 from public.pipeline_stages where organization_id=$1 and kind='won' limit 1",
            [org, currency, amount, who],
          );
        const find = (set: { rows: { id: string; won: string; target: string }[] }) =>
          set.rows.find((row) => row.id === ids[0])!;
        const after = await data();
        expect(Number(find(after).won) - Number(find(before).won)).toBeCloseTo(7.25);
        expect(find(after).target).toBe("300.25");
        for (const id of [ids[1], ids[2]])
          await expectDbError(db, save, [org, id, before.month, before.currency, "100"], /permission/i);
        await expectDbError(db, read, [other], /permission/i);
        await become(db, await userId("owner@falcon.dev"));
        await expectDbError(db, save, args, /permission/i);
        await become(db, sara, "aal2");
        await expectDbError(db, read, [org], /permission/i);
      },
    );
  });

  it("records who assigned an activity and tells that person once", async () => {
    const org = await orgId("falcon-interiors");
    const [boss, sara, rahul] = await Promise.all(["owner", "sara", "rahul"].map((n) => userId(n + "@falcon.dev")));
    await withSetup(none, owner, async (db) => {
      const add =
        "insert into public.activities(id,organization_id,type,subject,owner_id) select ('7b160000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,$1,'task','QA B16 '||n,$2 from generate_series($3::int,$4::int) n";
      const mine = async () =>
        (await db.query("select subject from public.workspace_my_recent_assignments($1)", [org])).rows
          .map((row) => row.subject)
          .filter((name) => name.startsWith("QA B16"));
      await db.query(add, [org, sara, 1, 1]);
      expect(await notices(db, sara!, "assignment.activities")).toEqual([
        {
          title: "An activity was assigned to you: QA B16 1",
          link: "/app/activities/7b160000-0000-4000-8000-000000000001",
        },
      ]);
      await db.query(add, [org, boss, 2, 5]);
      expect(await notices(db, boss!, "assignment.activities")).toEqual([]);
      expect(await mine()).toEqual([]);
      await db.query("update public.activities set owner_id=$1 where subject in ('QA B16 2','QA B16 3','QA B16 4')", [
        rahul,
      ]);
      expect(await notices(db, rahul!, "assignment.activities")).toEqual([
        { title: "Activities assigned to you: 3", link: "/app/activities" },
      ]);
      await db.query("update public.activities set subject='QA B16 renamed' where subject='QA B16 5'");
      await become(db, sara!);
      expect(await mine()).toEqual(["QA B16 1"]);
      await become(db, rahul!);
      expect((await mine()).sort()).toEqual(["QA B16 2", "QA B16 3", "QA B16 4"]);
      await expectDbError(
        db,
        "select * from public.workspace_my_recent_assignments($1)",
        [await orgId("oasis-realty")],
        /permission/i,
      );
      await expectDbError(db, "select 1 from private.workspace_activity_assignments", [], /permission/i);
    });
  });

  it("sends the new notices, respects a person's choices, and warns about storage once", async () => {
    const org = await orgId("falcon-interiors");
    const [boss, sara] = [await userId("owner@falcon.dev"), await userId("sara@falcon.dev")];
    await withSetup(
      async (db) => {
        await db.query("update public.profiles set locale='ar' where id=$1", [sara]);
        await db.query("delete from private.workspace_notification_mutes where user_id=$1", [sara]);
        await db.query("delete from public.notifications where type like 'usage.storage%'");
      },
      owner,
      async (db) => {
        const [deal] = (
          await db.query(
            "insert into public.deals(organization_id,pipeline_id,stage_id,name,currency,value,owner_id) select $1,pipeline_id,id,'QA B16 deal','AED',5,$2 from public.pipeline_stages where organization_id=$1 and kind='open' order by sort_order limit 1 returning id,pipeline_id",
            [org, sara],
          )
        ).rows;
        expect(await notices(db, sara, "assignment.deals")).toEqual([
          { title: "تم إسناد صفقة إليك: QA B16 deal", link: "/app/deals/" + deal.id },
        ]);
        const won = "(select id from public.pipeline_stages where pipeline_id=$2 and kind='won' limit 1)";
        await db.query(`select public.move_deal_stage($1,${won},null,null)`, [deal.id, deal.pipeline_id]);
        expect(await notices(db, sara, "deal.won")).toHaveLength(1);

        await become(db, sara);
        expect(await value(db, "public.workspace_notification_choices($1,$2)", [org, ["assignments"]])).toEqual([
          "assignments",
        ]);
        await expectDbError(
          db,
          "select public.workspace_notification_choices($1,$2)",
          [org, ["usage"]],
          /Invalid notification/,
        );
        await become(db, boss, "aal2");
        await db.query(
          "insert into public.activities(organization_id,type,subject,owner_id) values($1,'task','QA B16 muted',$2)",
          [org, sara],
        );
        expect(await notices(db, sara, "assignment.activities")).toEqual([]);

        const limit = Number(
          (
            await inspect(
              db,
              "select storage_limit_mb n from public.subscriptions where organization_id=$1 and status in ('trialing','active','grace')",
              [org],
            )
          )[0].n,
        );
        const use = (share: number) =>
          inspect(db, "update public.organizations set storage_used_bytes=$1 where id=$2 returning id", [
            Math.ceil(limit * 1048576 * share),
            org,
          ]);
        await use(0.1);
        await use(0.5);
        expect(await notices(db, boss, "usage.storage_80")).toEqual([]);
        await use(0.85);
        await use(0.5);
        await use(0.85);
        expect(await notices(db, boss, "usage.storage_80")).toEqual([
          { title: "File storage is 80% full", link: "/app/settings/subscription" },
        ]);
        expect(await notices(db, sara, "usage.storage_80")).toEqual([]);
      },
    );
  });

  it("audits direct settings and work changes without copying text or counters", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(none, owner, async (db) => {
      const log = (entity: string) =>
        inspect(
          db,
          "select action,summary,changes from public.audit_logs where organization_id=$1 and entity_type=$2 and created_at=now() order by id",
          [org, entity],
        );
      const id = (
        await db.query(
          "insert into public.email_templates(organization_id,name,category,subject,body) select $1,'QA B16',coalesce((select category from public.email_templates limit 1),'general'),'Private subject','Private body' returning id",
          [org],
        )
      ).rows[0].id;
      await db.query("update public.email_templates set body='Another body',is_active=false where id=$1", [id]);
      await db.query("update public.email_templates set updated_at=now() where id=$1", [id]);
      await db.query("delete from public.email_templates where id=$1", [id]);
      const rows = await log("email_templates");
      expect(rows.map((row) => row.action).sort()).toEqual([
        "email_templates.delete",
        "email_templates.insert",
        "email_templates.update",
      ]);
      expect(rows.find((row) => row.action.endsWith("update"))!.changes).toEqual({
        body: { from: "[redacted]", to: "[redacted]" },
        is_active: { from: true, to: false },
      });
      expect(JSON.stringify(rows)).not.toMatch(/Private|Another/);
      await db.query("insert into public.activities(organization_id,type,subject) values($1,'call','Private call')", [
        org,
      ]);
      const calls = await log("activities");
      expect(calls).toHaveLength(1);
      expect(calls[0].summary).toBeNull();
    });
  });

  it("keeps a private copy of display choices", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const boss = await userId("owner@falcon.dev");
    await withSetup(none, { email: "sara@falcon.dev", aal: "aal1" }, async (db) => {
      const copy = "public.workspace_display_copy($1,$2)";
      const choices = { theme: "dark", ["ajix-workspace-favorites:v1:x"]: "[]", "ajix-formats": "iso.h24.dot" };
      expect((await value(db, copy, [org, JSON.stringify(choices)])).choices).toEqual(choices);
      expect((await value(db, copy, [org, null])).choices).toEqual(choices);
      for (const bad of [{ token: "x" }, { theme: 1 }, { theme: "x".repeat(8001) }, []])
        await expectDbError(db, `select ${copy}`, [org, JSON.stringify(bad)], /Invalid display/);
      await expectDbError(db, `select ${copy}`, [other, null], /permission/i);
      await expectDbError(db, "select 1 from private.workspace_display_copies", [], /permission/i);
      await become(db, boss, "aal2");
      expect((await value(db, copy, [org, null]))?.choices ?? {}).not.toEqual(choices);
      await become(db, await userId("sara@falcon.dev"));
      expect(await value(db, copy, [org, "{}"])).toBeNull();
    });
  });
});
