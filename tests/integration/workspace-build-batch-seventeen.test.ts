import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const sales = { email: "sara@falcon.dev", aal: "aal2" as const };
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
const change = "public.workspace_change_campaign($1,$2,$3,$4)";
const campaign = async (db: PoolClient, org: string, name: string) =>
  (
    await db.query("insert into public.campaigns(organization_id,name,channel) values($1,$2,'other') returning id", [
      org,
      name,
    ])
  ).rows[0].id as string;

describe.skipIf(!TEST_DATABASE_URL)("build batch seventeen", () => {
  it("changes campaign ownership, archive and removal with a safety guard", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const [boss, sara] = [await userId("owner@falcon.dev"), await userId("sara@falcon.dev")];
    let used = "";
    let empty = "";
    let foreign = "";
    let form = "";
    await withSetup(
      async (db) => {
        used = await campaign(db, org, "QA B17 used");
        empty = await campaign(db, org, "QA B17 empty");
        foreign = await campaign(db, other, "QA B17 foreign");
        form = (
          await db.query(
            "insert into public.web_forms(organization_id,name,campaign_id,is_active) values($1,'QA B17 form',$2,true) returning id",
            [org, used],
          )
        ).rows[0].id;
      },
      owner,
      async (db) => {
        expect(await value(db, change, [org, used, "owner", sara])).toBe("saved");
        expect(await value(db, change, [org, used, "owner", sara])).toBe("unchanged");
        await expectDbError(
          db,
          `select ${change}`,
          [org, used, "owner", await userId("owner@oasis.dev")],
          /active employee/i,
        );
        // An active form still sends leads here.
        expect(await value(db, change, [org, used, "archive", null])).toBe("in_use");
        await inspect(db, "update public.web_forms set is_active=false where id=$1", [form]);
        expect(await value(db, change, [org, used, "archive", null])).toBe("saved");
        expect(await value(db, "public.workspace_archived_campaigns($1)", [org])).toContain(used);
        await expectDbError(db, "update public.campaigns set name='x' where id=$1", [used], /Restore this campaign/);
        await expectDbError(
          db,
          "insert into public.leads(organization_id,first_name,status_id,campaign_id,owner_id) select $1,'QA B17',id,$2,$3 from public.lead_statuses where organization_id=$1 and is_default limit 1",
          [org, used, boss],
          /archived/i,
        );
        // Used campaigns survive both the function and a direct delete.
        expect(await value(db, change, [org, used, "delete", null])).toBe("in_use");
        await expectDbError(db, "delete from public.campaigns where id=$1", [used], /Archive it instead/);
        expect(await value(db, change, [org, used, "restore", null])).toBe("saved");
        expect(await value(db, change, [org, empty, "delete", null])).toBe("saved");
        const details = await value(db, "public.workspace_campaign_details($1,$2)", [org, used]);
        expect(details).toMatchObject({ owner_id: sara, archived: false, in_use: true });
        const actions = details.history.map((entry: { action: string }) => entry.action);
        expect(actions).toEqual(expect.arrayContaining(["campaign.archived", "campaign.restored"]));
        for (const [target, id] of [
          [org, foreign],
          [other, foreign],
        ])
          await expectDbError(db, `select ${change}`, [target, id, "archive", null], /permission/i);
        await become(db, sara, "aal2");
        await expectDbError(db, `select ${change}`, [org, used, "archive", null], /permission/i);
        await expectDbError(db, "select public.workspace_campaign_details($1,$2)", [org, used], /permission/i);
      },
    );
  });

  it("starts each branch in its own pipeline without limiting access", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const sara = await userId("sara@falcon.dev");
    let branch = "";
    let pipeline = "";
    let archived = "";
    let foreign = "";
    await withSetup(
      async (db) => {
        branch = (
          await db.query(
            "insert into public.workspace_branches(organization_id,code,name,timezone) values($1,'QAB17','QA B17 branch','Asia/Dubai') returning id",
            [org],
          )
        ).rows[0].id;
        const add = async (name: string, at: Date | null) =>
          (
            await db.query(
              "insert into public.pipelines(organization_id,name,archived_at) values($1,$2,$3) returning id",
              [org, name, at],
            )
          ).rows[0].id;
        pipeline = await add("QA B17 pipeline", null);
        archived = await add("QA B17 old", new Date());
        foreign = (await db.query("select id from public.pipelines where organization_id=$1 limit 1", [other])).rows[0]
          .id;
        await db.query(
          "update public.organization_memberships set branch_id=$1 where organization_id=$2 and user_id=$3",
          [branch, org, sara],
        );
      },
      owner,
      async (db) => {
        const save = "select public.set_workspace_branch_pipeline($1,$2,$3)";
        for (const id of [archived, foreign]) await expectDbError(db, save, [org, branch, id], /available pipeline/i);
        await db.query(save, [org, branch, pipeline]);
        const read = "public.workspace_branch_pipelines($1)";
        expect(await value(db, read, [org])).toMatchObject({ mine: null, branches: { [branch]: pipeline } });
        await expectDbError(db, `select ${read}`, [other], /permission/i);
        await become(db, sara, "aal2");
        expect((await value(db, read, [org])).mine).toBe(pipeline);
        await expectDbError(db, save, [org, branch, null], /permission/i);
        const visible = await db.query("select count(*)::int n from public.pipelines where organization_id=$1", [org]);
        expect(visible.rows[0].n).toBeGreaterThan(1);
      },
    );
  });

  it("suggests only the person's own visible work", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const [sara, rahul] = [await userId("sara@falcon.dev"), await userId("rahul@falcon.dev")];
    const ids: string[] = [];
    await withSetup(
      async (db) => {
        for (const who of [sara, rahul])
          ids.push(
            (
              await db.query(
                "insert into public.activities(organization_id,type,subject,owner_id,due_at) values($1,'task','QA B17 task',$2,now()-interval '1 minute') returning id",
                [org, who],
              )
            ).rows[0].id,
          );
      },
      sales,
      async (db) => {
        const rows = await value(db, "public.workspace_search_suggestions($1)", [org]);
        expect(rows.length).toBeLessThanOrEqual(6);
        const mine = rows.find((row: { id: string }) => row.id === ids[0]);
        expect(mine).toMatchObject({ kind: "activity", reason: "overdue", label: "QA B17 task" });
        expect(rows.map((row: { id: string }) => row.id)).not.toContain(ids[1]);
        await expectDbError(db, "select public.workspace_search_suggestions($1)", [other], /permission/i);
      },
    );
  });

  it("warns administrators once before a subscription ends and delivers announcements", async () => {
    const org = await orgId("falcon-interiors");
    const [boss, sara] = [await userId("owner@falcon.dev"), await userId("sara@falcon.dev")];
    const got = (db: PoolClient, user: string, type: string) =>
      inspect(
        db,
        "select title,link from public.notifications where organization_id=$1 and user_id=$2 and type=$3 and created_at=now()",
        [org, user, type],
      );
    await withSetup(
      async (db) => {
        await db.query(
          "update public.subscriptions set status='trialing',trial_ends_at=now()+interval '5 days' where organization_id=$1",
          [org],
        );
        await db.query(
          "insert into public.platform_announcements(title,body,kind,audience,starts_at,is_published) values('QA B17 news','Body','general','global',now()-interval '1 minute',true),('QA B17 draft','Body','general','global',now()-interval '1 minute',false)",
        );
        await db.query(
          "insert into private.workspace_notification_mutes(organization_id,user_id,category) values($1,$2,'announcements') on conflict do nothing",
          [org, sara],
        );
      },
      owner,
      async (db) => {
        await expectDbError(db, "select public.emit_workspace_account_notices(500)", [], /permission denied/i);
        await inspect(db, "select public.emit_workspace_account_notices(500)");
        await inspect(db, "select public.emit_workspace_account_notices(500)");
        const warning = await got(db, boss, "subscription.trialing_ending");
        expect(warning).toHaveLength(1);
        expect(warning[0].link).toBe("/app/settings/subscription");
        expect(await got(db, sara, "subscription.trialing_ending")).toHaveLength(0);
        const news = await got(db, boss, "announcement.published");
        expect(news.filter((row) => row.title === "QA B17 news")).toEqual([
          { title: "QA B17 news", link: "/app/help/updates" },
        ]);
        expect(news.map((row) => row.title)).not.toContain("QA B17 draft");
        expect(await got(db, sara, "announcement.published")).toHaveLength(0);
      },
    );
  });
});
