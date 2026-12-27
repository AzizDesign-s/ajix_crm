import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const call = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const act = (db: PoolClient, sub: string, extra: Record<string, string> = {}) =>
  db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal1", ...extra }),
  ]);
const note = "9a260000-0090-4000-8000-000000000001",
  comment = "9a260000-0090-4000-8000-000000000002",
  reply = "9a260000-0090-4000-8000-000000000003";

describe.skipIf(!TEST_DATABASE_URL)("build batch two", () => {
  it("mentions only people who can open the record, once, and keeps edit history", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      outsider = await userId("owner@oasis.dev");
    let saraLead = "",
      otherLead = "";
    await withSetup(
      async (db) => {
        const lead = async (who: string) =>
          (
            await db.query(
              "insert into public.leads(organization_id,first_name,owner_id,status_id) select $1,'QA mention',$2,id from public.lead_statuses where organization_id=$1 and is_default limit 1 returning id",
              [org, who],
            )
          ).rows[0].id;
        saraLead = await lead(sara);
        otherLead = await lead(owner);
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const people = async (id: string) =>
          ((await call(db, "public.workspace_mention_candidates($1,'lead',$2)", [org, id])) as { id: string }[]).map(
            (p) => p.id,
          );
        expect(await people(saraLead)).toContain(sara);
        // Sara's role reads only her own leads.
        expect(await people(otherLead)).not.toContain(sara);
        expect((await db.query("select auth.uid() id")).rows[0].id).toBe(owner);

        const add = "public.workspace_record_notes($1,'lead',$2,'add',$3,$4)";
        await call(db, add, [org, saraLead, note, "first"]);
        const mention = "select public.workspace_add_mentions($1,'lead',$2,$3,$4::uuid[]) data";
        expect((await db.query(mention, [org, saraLead, note, [sara]])).rows[0].data).toBe(1);
        expect((await db.query(mention, [org, saraLead, note, [sara]])).rows[0].data).toBe(0);
        await expectDbError(db, mention, [org, saraLead, note, [outsider]], /permission/i);
        await expectDbError(db, mention, [org, saraLead, note, [owner]], /permission/i);
        await expectDbError(db, mention, [org, otherLead, note, [sara]], /permission/i);

        const list = await call(db, "public.workspace_record_notes($1,'lead',$2,'list')", [org, saraLead]);
        await db.query("select public.workspace_record_notes($1,'lead',$2,'edit',$3,'second',$4)", [
          org,
          saraLead,
          note,
          list.rows[0].updatedAt,
        ]);
        await act(db, sara);
        const seen = await call(db, "public.workspace_collaboration($1,'lead',$2)", [org, saraLead]);
        expect(seen).toEqual([expect.objectContaining({ id: note, versions: 1, mentions: [expect.any(String)] })]);
        const versions = await call(db, "public.workspace_text_versions($1,'lead',$2,$3)", [org, saraLead, note]);
        expect(versions).toEqual([expect.objectContaining({ body: "first" })]);
        const inbox = await db.query("select type,title,body,link from public.notifications where link=$1", [
          "/app/leads/" + saraLead,
        ]);
        const mentions = inbox.rows.filter((r) => r.type === "mention.note");
        expect(mentions).toHaveLength(1);
        expect(JSON.stringify(mentions)).not.toMatch(/first|second/);
        await expectDbError(db, mention, [org, saraLead, note, [owner]], /permission/i);
        await act(db, outsider);
        await expectDbError(db, "select public.workspace_collaboration($1,'lead',$2)", [org, saraLead], /permission/i);
        await expectDbError(
          db,
          "select public.workspace_text_versions($1,'lead',$2,$3)",
          [org, saraLead, note],
          /permission/i,
        );
        await expectDbError(db, "select * from private.workspace_mentions", [], /permission/i);
      },
    );
  });

  it("threads one level of replies and tells the original author", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev");
    let activity = "";
    await withSetup(
      async (db) => {
        activity = (
          await db.query(
            "insert into public.activities(organization_id,type,subject,owner_id) values($1,'task','QA thread',$2) returning id",
            [org, sara],
          )
        ).rows[0].id;
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        await call(db, "public.workspace_activity_comments($1,$2,'add',$3,'question')", [org, activity, comment]);
        await act(db, owner);
        const respond = "select public.workspace_reply_to_comment($1,$2,$3,$4,$5)";
        await db.query(respond, [org, activity, comment, reply, "answer"]);
        await db.query(respond, [org, activity, comment, reply, "answer"]);
        await expectDbError(
          db,
          respond,
          [org, activity, reply, "9a260000-0090-4000-8000-000000000004", "deep"],
          /permission/i,
        );
        const thread = await call(db, "public.workspace_collaboration($1,'activity',$2)", [org, activity]);
        expect(thread).toEqual(expect.arrayContaining([expect.objectContaining({ id: reply, parent: comment })]));
        await act(db, sara);
        const inbox = await db.query("select type from public.notifications where link=$1 and type='mention.reply'", [
          "/app/activities/" + activity,
        ]);
        expect(inbox.rows).toHaveLength(1);
      },
    );
  });

  it("records each sign-in once and alerts only on a device not seen before", async () => {
    const sara = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query("delete from private.account_sign_ins where user_id=$1", [sara]);
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const session = (n: number) => ({ session_id: "9a260000-0091-4000-8000-00000000000" + n });
        const record = async (n: number, device: string | null) => {
          await act(db, sara, session(n));
          await db.query("select public.record_my_sign_in($1,'192.0.2.1')", [device]);
        };
        const alerts = async () =>
          (await db.query("select count(*)::int n from public.notifications where type='security.new_device'")).rows[0]
            .n;
        const before = await alerts();
        await record(1, "Chrome · Windows");
        await record(1, "Safari · iPhone");
        await record(2, "Chrome · Windows");
        await record(3, null);
        expect(await alerts()).toBe(before);
        await record(4, "Safari · iPhone");
        expect(await alerts()).toBe(before + 1);
        const rows = (await call(db, "public.read_my_sign_ins()", [])) as { new_device: boolean; current: boolean }[];
        expect(rows).toHaveLength(4);
        expect(rows.filter((r) => r.new_device)).toHaveLength(1);
        expect(rows.filter((r) => r.current)).toHaveLength(1);
        await act(db, owner, session(5));
        const others = (await call(db, "public.read_my_sign_ins()", [])) as { ip: string; device: string }[];
        expect(others.some((r) => r.device === "Safari · iPhone" && r.ip === "192.0.2.1")).toBe(false);
      },
    );
  });

  it("records an audit export only for someone allowed to read and export", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev" },
      async (db) => {
        await db.query("select public.workspace_log_audit_export($1,3,'{}')", [org]);
        await expectDbError(db, "select public.workspace_log_audit_export($1,6000,'{}')", [org], /invalid/i);
        await act(db, sara);
        await expectDbError(db, "select public.workspace_log_audit_export($1,3,'{}')", [org], /permission/i);
      },
    );
  });
});
