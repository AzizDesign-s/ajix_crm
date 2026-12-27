import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { FULL_EXPORT_SHEETS } from "@/lib/full-workspace-export";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const seller = { email: "sara@falcon.dev", aal: "aal1" as const };
const none = async () => {};
const value = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const formats = "public.workspace_save_display_formats($1,$2,$3,$4)";
const search = "public.workspace_activity_search($1,$2)";
const record = "public.workspace_log_full_export($1,$2)";

describe.skipIf(!TEST_DATABASE_URL)("build batch fourteen", () => {
  it("saves display formats, passes them to the workspace and refuses unknown ones", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(none, owner, async (db) => {
      await db.query(`select ${formats}`, [org, "iso", "h24", "dot"]);
      const context = await value(db, "public.get_workspace_context($1)", [org]);
      expect(context.settings).toMatchObject({ display_date: "iso", display_time: "h24", display_number: "dot" });
      for (const bad of [
        ["ymd", "h24", "dot"],
        ["iso", null, "dot"],
        ["iso", "h24", "dot;"],
      ])
        await expectDbError(db, `select ${formats}`, [org, ...bad], /Invalid display formats/);
      await expectDbError(db, `select ${formats}`, [await orgId("oasis-realty"), "iso", "h24", "dot"], /.+/);
    });
    await withSetup(none, seller, async (db) => {
      await expectDbError(db, `select ${formats}`, [org, "iso", "h24", "dot"], /.+/);
    });
  });
  it("finds calls and meetings but not tasks, deleted items or colleagues' items", async () => {
    const org = await orgId("falcon-interiors");
    const [sara, boss] = [await userId("sara@falcon.dev"), await userId("owner@falcon.dev")];
    const setup = async (db: PoolClient) => {
      const add = (type: string, subject: string, who: string, deleted = false) =>
        db.query(
          "insert into public.activities(organization_id,type,subject,owner_id,created_by,deleted_at) values($1,$2,$3,$4,$4,case when $5 then now() end)",
          [org, type, subject, who, deleted],
        );
      await add("call", "QAB14 100% call", sara);
      await add("meeting", "QAB14 meeting", boss);
      await add("task", "QAB14 task", sara);
      await add("call", "QAB14 deleted", sara, true);
    };
    await withSetup(setup, owner, async (db) => {
      const found = (await value(db, search, [org, "qab14"])) as { label: string; type: string }[];
      expect(found.map(({ type }) => type).sort()).toEqual(["call", "meeting"]);
      expect(await value(db, search, [org, "100%"])).toHaveLength(1);
      // A percent sign is text, not a wildcard.
      expect(await value(db, search, [org, "%%"])).toEqual([]);
      expect(await value(db, search, [org, "q"])).toEqual([]);
      await expectDbError(db, `select ${search}`, [await orgId("oasis-realty"), "qab14"], /.+/);
    });
    await withSetup(setup, seller, async (db) => {
      const readable = (
        await db.query(
          "select subject from public.activities where organization_id=$1 and subject like 'QAB14%' and type<>'task' and deleted_at is null",
          [org],
        )
      ).rows.map((row) => row.subject);
      const found = (await value(db, search, [org, "qab14"])) as { label: string }[];
      expect(found.map(({ label }) => label).sort()).toEqual(readable.sort());
      expect(found.map(({ label }) => label)).toContain("QAB14 100% call");
    });
  });
  it("stages a deal import only with the new permission, which standard users never receive by themselves", async () => {
    const org = await orgId("falcon-interiors");
    const sara = await userId("sara@falcon.dev");
    const stage = async (db: PoolClient, entity: string) =>
      db.query(
        "insert into public.import_jobs(organization_id,entity,file_name,file_kind,status,created_by) values($1,$2,'qa.csv','csv','validated',(select auth.uid()))",
        [org, entity],
      );
    await withSetup(none, owner, async (db) => {
      await stage(db, "deal");
      await expectDbError(
        db,
        "insert into public.import_jobs(organization_id,entity,file_name,file_kind,status,created_by) values($1,'invoice','qa.csv','csv','validated',(select auth.uid()))",
        [org],
        /.+/,
      );
    });
    await withSetup(
      async (db) => {
        // New workspaces give their default Manager every import; no other role starts with this one.
        const { rows } = await db.query(
          "select distinct r.key from public.role_permissions p join public.organization_roles r on r.id=p.role_id where p.permission_key='deals.import'",
        );
        expect(rows.filter((row) => row.key !== "manager")).toEqual([]);
      },
      seller,
      async (db) => {
        await expect(stage(db, "deal")).rejects.toThrow(/row-level security/);
      },
    );
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select m.organization_id,m.role_id,'deals.import','all' from public.organization_memberships m where m.organization_id=$1 and m.user_id=$2",
          [org, sara],
        );
      },
      seller,
      async (db) => {
        await stage(db, "deal");
      },
    );
  });
  it("lets an administrator read every exported column", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(none, owner, async (db) => {
      for (const { key, columns } of FULL_EXPORT_SHEETS)
        await db.query(`select ${columns} from public.${key} where organization_id=$1 order by id limit 1`, [org]);
    });
  });
  it("records a full export only for an administrator with two factors", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(none, owner, async (db) => {
      await db.query(`select ${record}`, [org, { leads: 2, deals: 0 }]);
      const { rows } = await db.query(
        "select changes from public.audit_logs where organization_id=$1 and action='data.exported' and entity_type='workspace'",
        [org],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].changes).toEqual({ rows: { leads: 2, deals: 0 } });
      for (const bad of [{ leads: "2" }, { "Leads!": 1 }])
        await expectDbError(db, `select ${record}`, [org, bad], /Invalid export counts/);
      await expectDbError(db, `select ${record}`, [await orgId("oasis-realty"), { leads: 1 }], /.+/);
    });
    for (const person of [
      { ...owner, aal: "aal1" as const },
      { ...seller, aal: "aal2" as const },
    ])
      await withSetup(none, person, async (db) => {
        await expectDbError(db, `select ${record}`, [org, { leads: 1 }], /.+/);
      });
  });
});
