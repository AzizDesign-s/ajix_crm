import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_support_document_ingress_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("support document ingress", () => {
  it("reserves shared quota, verifies exact metadata, finalizes once, and exposes only orphan keys to maintenance", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      staff = await userId("admin@ajix.dev");
    let ticket = "",
      initial = 0;
    await withSetup(
      async (db) => {
        ticket = (
          await db.query(
            "insert into public.support_tickets(ticket_number,organization_id,subject,created_by) values('SUP-INGRESS-QA',$1,'Synthetic',$2) returning id",
            [org, owner],
          )
        ).rows[0].id;
        initial = Number(
          (await db.query("select storage_used_bytes n from public.organizations where id=$1", [org])).rows[0].n,
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const actor = async (sub: string, aal = "aal1") => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        };
        const query = "select public.reserve_support_document_upload($1,$2,$3,$4,$5,$6,$7) r";
        const args = [org, ticket, false, "public", "Fake.pdf", "application/pdf", 400];
        const reserve = async () => (await db.query(query, args)).rows[0].r;
        const finalize = async (id: string) =>
          (await db.query("select public.finalize_support_document_upload($1) r", [id])).rows[0].r;
        const release = async (id: string) =>
          (await db.query("select public.release_support_document_upload($1) r", [id])).rows[0].r;
        const worker = "select public.release_expired_support_document_uploads(20) r";
        const usage = async () =>
          Number(
            (await db.query("select storage_used_bytes n from public.organizations where id=$1", [org])).rows[0].n,
          );
        await expectDbError(db, query, [other, ...args.slice(1)], /denied|forbidden|permission/i);
        await expectDbError(
          db,
          query,
          [org, ticket, false, "internal", ...args.slice(4)],
          /denied|forbidden|permission/i,
        );
        await expectDbError(db, query, [org, ticket, false, "public", "Fake.exe", "application/pdf", 400], /invalid/i);
        await expectDbError(db, worker, [], /denied|permission/i);
        const first = await reserve();
        expect(first.result).toBe("reserved");
        expect(await usage()).toBe(initial + 400);
        expect(await reserve()).toEqual({ result: "busy" });
        expect(await finalize(first.id)).toBe("unverified");
        const path = (id: string) => [org, ticket, id].join("/");
        await db.query("reset role");
        await db.query("insert into storage.objects(bucket_id,name,metadata) values('support-documents',$1,$2)", [
          path(first.id),
          { size: 399, mimetype: "application/pdf" },
        ]);
        await actor(owner);
        expect(await finalize(first.id)).toBe("unverified");
        await db.query("reset role");
        await db.query("update storage.objects set metadata=$1 where name=$2", [
          { size: 400, mimetype: "application/pdf" },
          path(first.id),
        ]);
        await actor(owner);
        expect(await finalize(first.id)).toBe("committed");
        expect(await finalize(first.id)).toBe("committed");
        expect(await release(first.id)).toBe("committed");
        expect(await usage()).toBe(initial + 400);
        const second = await reserve();
        expect(await usage()).toBe(initial + 800);
        expect(await release(second.id)).toBe("released");
        expect(await usage()).toBe(initial + 400);
        expect(await finalize(second.id)).toBe("expired");
        await actor(staff, "aal2");
        const third = (await db.query(query, [org, ticket, true, "internal", "Fake.png", "image/png", 400])).rows[0].r;
        expect(third.result).toBe("reserved");
        await db.query("reset role");
        await db.query(
          "update private.support_document_ingress set expires_at=clock_timestamp()-interval '5 seconds' where id=$1",
          [third.id],
        );
        await db.query("set local role service_role");
        expect((await db.query(worker)).rows[0].r).toEqual([]);
        await db.query("reset role");
        expect(await usage()).toBe(initial + 400);
        for (const entry of [second, third])
          await db.query("insert into storage.objects(bucket_id,name,metadata) values('support-documents',$1,$2)", [
            path(entry.id),
            { size: 400, mimetype: "application/pdf" },
          ]);
        await db.query("set local role service_role");
        const orphans = (await db.query(worker)).rows[0].r;
        expect(orphans.sort()).toEqual([path(second.id), path(third.id)].sort());
        await actor(owner);
        expect(
          (await db.query("select public.read_support_ticket_documents($1,$2,false) r", [org, ticket])).rows[0].r,
        ).toHaveLength(1);
      },
    );
  });
});
