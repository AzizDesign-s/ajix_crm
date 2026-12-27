import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "related records under protected raw fields",
  () => {
    it("preserves own authored notes and checks upload parent and path", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty"),
        actor = await userId("sara@falcon.dev");
      let lead = "",
        peer = "",
        foreign = "",
        note = "";
      await withSetup(
        async (db) => {
          lead = (
            await db.query(
              "select id from leads where organization_id=$1 and owner_id=$2 and deleted_at is null limit 1",
              [org, actor],
            )
          ).rows[0]!.id;
          peer = (
            await db.query(
              "select id from leads where organization_id=$1 and owner_id<>$2 and deleted_at is null limit 1",
              [org, actor],
            )
          ).rows[0]!.id;
          foreign = (
            await db.query("select id from leads where organization_id=$1 and deleted_at is null limit 1", [other])
          ).rows[0]!.id;
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'lead','email','hidden' from organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, actor],
          );
          // Metadata fixtures only; no objects or signed URLs are created.
          for (const [workspace, parent, name, deleted] of [
            [org, lead, "visible-document.txt", false],
            [org, peer, "hidden-document.txt", false],
            [other, foreign, "foreign-document.txt", false],
            [org, lead, "deleted-document.txt", true],
          ]) {
            await db.query(
              "insert into attachments(organization_id,lead_id,owner_id,storage_path,file_name,mime_type,size_bytes,deleted_at) values($1,$2,$3,$4,$5,'text/plain',8,case when $6 then now() else null end)",
              [workspace, parent, actor, workspace + "/lead/" + parent + "/" + name, name, deleted],
            );
          }
          note = (
            await db.query(
              "insert into notes(organization_id,lead_id,owner_id,body) values($1,$2,$3,'Synthetic permitted note') returning id",
              [org, lead, actor],
            )
          ).rows[0]!.id;
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          expect((await db.query("select id from leads where id=$1", [lead])).rowCount).toBe(0);
          expect((await db.query("select body from notes where id=$1", [note])).rows[0]!.body).toBe(
            "Synthetic permitted note",
          );
          const listDocuments = async (workspace: string) =>
            (
              await db.query(
                "select file_name from attachments where organization_id=$1 and deleted_at is null and lead_id is not null and file_name=any($2::text[]) order by created_at desc,id desc limit 21",
                [
                  workspace,
                  ["visible-document.txt", "hidden-document.txt", "foreign-document.txt", "deleted-document.txt"],
                ],
              )
            ).rows.map((row) => row.file_name);
          expect(await listDocuments(org)).toEqual(["visible-document.txt"]);
          expect(await listDocuments(other)).toEqual([]);
          const check = async (id: string) =>
            (await db.query("select workspace_can_attach($1,'lead',$2) as ok", [org, id])).rows[0]!.ok;
          expect(await check(lead)).toBe(true);
          expect(await check(peer)).toBe(false);
          expect(await check(foreign)).toBe(false);
          const add =
            "insert into attachments(organization_id,lead_id,owner_id,storage_path,file_name,mime_type,size_bytes) values($1,$2,$3,$4,'qa.txt','text/plain',8)";
          await expectDbError(db, add, [org, lead, actor, org + "/lead/" + peer + "/wrong.txt"], /row-level security/);
          expect((await db.query(add, [org, lead, actor, org + "/lead/" + lead + "/synthetic-qa.txt"])).rowCount).toBe(
            1,
          );
        },
      );
    });
  },
);
