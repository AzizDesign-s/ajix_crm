import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const u = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  u && u.hostname === "127.0.0.1" && !u.search && u.pathname === "/ajix_workspace_builder_definitions_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("private builder report definitions", () => {
  it("stores exact definitions only, denies peer loads/mutations, and reauthorizes a saved report after field changes", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      reader = await userId("sara@falcon.dev");
    let role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, reader],
          )
        ).rows[0].role_id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,key,'own'::public.record_scope from public.permissions where key in ('reports.read','leads.read','activities.read') on conflict(role_id,permission_key) do update set scope='own'",
          [org, role],
        );
      },
      { email: "sara@falcon.dev", aal: "aal1" },
      async (db) => {
        const list = "select public.workspace_builder_definitions($1,$2) v";
        const mutate = "select public.change_workspace_builder_definition($1,$2,$3,$4,$5,$6,$7,$8) v";
        const preview = "select public.preview_workspace_custom_report($1,$2,$3,$4,$5) v";
        const actor = async (sub: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
          ]);
        };
        const read = async (id: string | null = null) => (await db.query(list, [org, id])).rows[0].v;
        const save = async (name: string, dataset = "leads", metrics = ["count"]) =>
          (await db.query(mutate, [org, "save", null, name, dataset, metrics, "2025-01-01", "2025-12-31"])).rows[0].v;
        const rename = async (id: string, name: string) =>
          (await db.query(mutate, [org, "rename", id, name, null, null, null, null])).rows[0].v;
        const remove = async (id: string) =>
          (await db.query(mutate, [org, "delete", id, null, null, null, null, null])).rows[0].v;
        expect(await read()).toEqual([]);
        expect(await save(" Leads saved ")).toBe("saved");
        expect(await save("Activity saved", "activities", ["overdue", "total"])).toBe("saved");
        const rows = await read();
        expect(rows).toHaveLength(2);
        expect(rows.find((r: { name: string }) => r.name === "Activity saved").metrics).toEqual(["overdue", "total"]);
        const saved = rows.find((r: { name: string }) => r.name === "Leads saved");
        expect(saved).toEqual({
          id: expect.any(String),
          name: "Leads saved",
          dataset: "leads",
          metrics: ["count"],
          start_date: "2025-01-01",
          end_date: "2025-12-31",
          created_at: expect.any(String),
        });
        expect(await read(saved.id)).toEqual([saved]);
        await expectDbError(
          db,
          mutate,
          [org, "save", null, "Unsafe", "leads", ["currency"], "2025-01-01", "2025-12-31"],
          /invalid/i,
        );
        await expectDbError(
          db,
          mutate,
          [org, "save", null, "Unsafe", "activities", ["total", "total"], "2025-01-01", "2025-12-31"],
          /invalid/i,
        );
        await expectDbError(
          db,
          mutate,
          [org, "save", null, "Unsafe", "leads", ["count"], "2025-01-01", "2026-01-01"],
          /invalid/i,
        );
        await expectDbError(db, list, [other, saved.id], /permission/i);
        await expectDbError(db, "select * from private.workspace_builder_definitions", [], /permission/i);
        await actor(owner);
        expect(await read(saved.id)).toEqual([]);
        expect(await rename(saved.id, "Owner cannot rename")).toBe("not_found");
        expect(await remove(saved.id)).toBe("not_found");
        await actor(reader);
        expect(await rename(saved.id, "Renamed")).toBe("renamed");
        expect((await read(saved.id))[0].name).toBe("Renamed");
        for (let i = 0; i < 8; i++) expect(await save("Capacity " + i)).toBe("saved");
        expect(await save("Too many")).toBe("limit");
        expect(await read()).toHaveLength(10);
        expect(
          (await db.query(preview, [org, saved.dataset, saved.metrics, saved.start_date, saved.end_date])).rows[0].v
            .rows,
        ).toEqual(expect.any(Array));
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','status_id','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await actor(reader);
        expect((await read(saved.id))[0].name).toBe("Renamed");
        await expectDbError(
          db,
          preview,
          [org, saved.dataset, saved.metrics, saved.start_date, saved.end_date],
          /permission/i,
        );
        expect(await remove(saved.id)).toBe("deleted");
        expect(await read(saved.id)).toEqual([]);
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, list, [org, saved.id], /permission/i);
      },
    );
  });
});
