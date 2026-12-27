import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const as = (db: PoolClient, sub: string) =>
  db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
  ]);
const value = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const FILE = `insert into public.attachments(organization_id,contact_id,note_id,owner_id,file_name,mime_type,size_bytes,storage_path)
  values($1,$2,$3,$4,'QA plan.pdf','application/pdf',10,($1::uuid)::text||'/contact/'||($2::uuid)::text||'/'||gen_random_uuid()) returning id`;

describe.skipIf(!TEST_DATABASE_URL)("build batch eight", () => {
  it("keeps note files on the author's own note and records their history", async () => {
    const org = await orgId("falcon-interiors"),
      boss = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      outsider = await userId("owner@oasis.dev");
    const contact: string[] = [],
      note: string[] = [];
    await withSetup(
      async (db) => {
        for (const name of ["QA one", "QA two"])
          contact.push(
            (
              await db.query(
                "insert into public.contacts(organization_id,first_name,owner_id) values($1,$2,$3) returning id",
                [org, name, boss],
              )
            ).rows[0].id,
          );
        for (const who of [boss, sara])
          note.push(
            (
              await db.query(
                "insert into public.notes(organization_id,contact_id,owner_id,body) values($1,$2,$3,'QA note') returning id",
                [org, contact[0], who],
              )
            ).rows[0].id,
          );
      },
      owner,
      async (db) => {
        // As the signed-in person: this also proves the column grants.
        const id = (await db.query(FILE, [org, contact[0], note[0], boss])).rows[0].id as string;
        await expectDbError(db, FILE, [org, contact[0], note[1], boss], /permission/i);
        await expectDbError(db, FILE, [org, contact[1], note[0], boss], /permission/i);
        expect((await db.query("select note_id from public.attachments where id=$1", [id])).rows).toEqual([
          { note_id: note[0] },
        ]);
        for (const change of ["note_id=null", "contact_id=null", "storage_path=storage_path||'x'", "owner_id=owner_id"])
          await expectDbError(db, `update public.attachments set ${change} where id=$1`, [id], /permission denied/i);
        await expectDbError(db, "delete from public.attachments where id=$1", [id], /permission denied/i);
        await db.query("reset role");
        await expectDbError(db, "update public.attachments set note_id=$2 where id=$1", [id, note[1]], /another note/i);
        await db.query("update public.attachments set deleted_at=now() where id=$1", [id]);
        const audit = await db.query(
          "select action,summary,changes from public.audit_logs where entity_type='attachments' and entity_id=$1",
          [id],
        );
        expect(audit.rows.map(({ action }) => action).sort()).toEqual(["file.added", "file.removed"]);
        expect(JSON.stringify(audit.rows)).not.toContain("QA plan");
        await db.query("set local role authenticated");
        const timeline = await value(db, "public.record_timeline('contacts',$1)", [contact[0]]);
        const files = timeline.filter(({ kind }: { kind: string }) => kind === "file");
        expect(files.map(({ subtype }: { subtype: string }) => subtype).sort()).toEqual(["added", "removed"]);
        expect(files[0].title).toBe("QA plan.pdf");
        await as(db, outsider);
        expect(await value(db, "public.record_timeline('contacts',$1)", [contact[0]])).toEqual([]);
        await expectDbError(db, "select public.workspace_attachment_history($1,$2)", [org, id], /permission/i);
      },
    );
  });

  it("returns the history of a live file to people who may see it", async () => {
    const org = await orgId("falcon-interiors"),
      boss = await userId("owner@falcon.dev"),
      outsider = await userId("owner@oasis.dev");
    let id = "";
    await withSetup(
      async (db) => {
        const contact = (
          await db.query(
            "insert into public.contacts(organization_id,first_name,owner_id) values($1,'QA',$2) returning id",
            [org, boss],
          )
        ).rows[0].id;
        id = (await db.query(FILE, [org, contact, null, boss])).rows[0].id;
      },
      owner,
      async (db) => {
        const rows = await value(db, "public.workspace_attachment_history($1,$2)", [org, id]);
        expect(rows).toMatchObject([{ action: "added", actorId: boss }]);
        await as(db, outsider);
        await expectDbError(db, "select public.workspace_attachment_history($1,$2)", [org, id], /permission/i);
      },
    );
  });

  it("shows exports to their author, everyone's to audit readers, and none to outsiders", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev"),
      outsider = await userId("owner@oasis.dev");
    await withSetup(
      async (db) => {
        await db.query(
          `insert into public.audit_logs(scope,organization_id,actor_id,action,entity_type,summary,changes) values
           ('organization',$1,$2,'data.exported','contacts','12 rows exported','{"filters":{"format":"xlsx"}}'),
           ('organization',$1,(select id from public.profiles where email='owner@falcon.dev'),'data.exported','leads','3 rows exported',null)`,
          [org, sara],
        );
      },
      owner,
      async (db) => {
        const all = await value(db, "public.workspace_export_history($1)", [org]);
        expect(all.everyone).toBe(true);
        expect(all.rows).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ actorId: sara, entity: "contacts", rows: 12, format: "xlsx" }),
            expect.objectContaining({ entity: "leads", rows: 3, format: "csv" }),
          ]),
        );
        await as(db, sara);
        const own = await value(db, "public.workspace_export_history($1)", [org]);
        if (!own.everyone) expect(own.rows.every(({ actorId }: { actorId: string }) => actorId === sara)).toBe(true);
        expect(own.rows.length).toBeGreaterThan(0);
        await as(db, outsider);
        await expectDbError(db, "select public.workspace_export_history($1)", [org], /permission/i);
      },
    );
  });

  it("lists a team's or department's members only inside the workspace", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev"),
      outsider = await userId("owner@oasis.dev");
    let team = "",
      department = "";
    await withSetup(
      async (db) => {
        department = (
          await db.query("insert into public.departments(organization_id,name) values($1,'QA dept') returning id", [
            org,
          ])
        ).rows[0].id;
        team = (
          await db.query(
            "insert into public.teams(organization_id,name,department_id) values($1,'QA team',$2) returning id",
            [org, department],
          )
        ).rows[0].id;
        await db.query(
          "update public.organization_memberships set team_id=$3,department_id=null where organization_id=$1 and user_id=$2",
          [org, sara, team],
        );
      },
      owner,
      async (db) => {
        const members = (kind: string, unit: string) =>
          value(db, "to_jsonb(public.workspace_record_unit_members($1,$2,$3))", [org, kind, unit]);
        expect(await members("team", team)).toEqual([sara]);
        expect(await members("department", department)).toEqual([sara]);
        const sql = "select public.workspace_record_unit_members($1,$2,$3)";
        await expectDbError(db, sql, [org, "team", department], /permission/i);
        await expectDbError(db, sql, [org, "role", team], /permission/i);
        await as(db, outsider);
        await expectDbError(db, sql, [org, "team", team], /permission/i);
      },
    );
  });
});
