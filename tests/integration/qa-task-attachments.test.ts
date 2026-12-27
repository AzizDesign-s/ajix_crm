import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.E2E_LOCAL_AUTH_QA === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55422" &&
  url.pathname === "/postgres" &&
  !url.search;
afterAll(closePool);

const own = "fc5116c8-7179-4fce-b27a-35cbb47fc3ce";
const otherTask = "5f256a6c-dfdb-484e-9626-aeccc6ffb4ad";
const completed = "d0051170-9f4c-45c0-839d-04a5f7e27584";
const meeting = "c9bb706a-8be9-4c32-841f-a6389aad5fdd";
const insert =
  "insert into public.attachments(organization_id,activity_id,storage_path,file_name,mime_type,size_bytes,owner_id) values($1,$2,$3,'qa-task-fixture.txt','text/plain',8,$4) returning id";
const path = (org: string, task: string) => `${org}/activity/${task}/${randomUUID()}-qa-task-fixture.txt`;

describe.skipIf(!enabled)("isolated task attachments", () => {
  it("registers and removes task metadata only in an authorized active task", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev");
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      const allowed = async (tenant: string, id: string) =>
        (await db.query("select public.workspace_can_attach($1,'activity',$2) as allowed", [tenant, id])).rows[0]!
          .allowed;
      expect(await allowed(org, own)).toBe(true);
      expect(await allowed(other, own)).toBe(false);
      expect(await allowed(org, completed)).toBe(false);
      expect(await allowed(org, meeting)).toBe(false);
      await expectDbError(db, insert, [org, completed, path(org, completed), owner], /row.level security/i);
      await expectDbError(db, insert, [org, meeting, path(org, meeting), owner], /row.level security/i);
      const file = (await db.query(insert, [org, own, path(org, own), owner])).rows[0]!.id;
      expect((await db.query("select id,activity_id from public.attachments where id=$1", [file])).rows[0]).toEqual({
        id: file,
        activity_id: own,
      });
      expect(
        (await db.query("update public.attachments set deleted_at=now() where id=$1 returning id", [file])).rowCount,
      ).toBe(1);
    });
  });
  it("uses the task's existing own-record scope without exposing other task metadata", async () => {
    const org = await orgId("falcon-interiors");
    const sara = await userId("sara@falcon.dev");
    const owner = await userId("owner@falcon.dev");
    let ownFile: string;
    let otherFile: string;
    await withSetup(
      async (db) => {
        ownFile = (await db.query(insert, [org, own, path(org, own), sara])).rows[0]!.id;
        otherFile = (await db.query(insert, [org, otherTask, path(org, otherTask), owner])).rows[0]!.id;
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        expect(
          (
            await db.query("select id from public.attachments where id=any($1::uuid[]) order by id", [
              [ownFile, otherFile],
            ])
          ).rows,
        ).toEqual([{ id: ownFile }]);
        expect(
          (await db.query("select public.workspace_can_attach($1,'activity',$2) as allowed", [org, otherTask])).rows[0]!
            .allowed,
        ).toBe(false);
      },
    );
  });
});
