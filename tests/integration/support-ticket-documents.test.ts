import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_support_ticket_documents_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("ticket private document boundary", () => {
  it("returns only entitled metadata and authorizes only a real fixed-path private object", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      creator = await userId("sara@falcon.dev"),
      peer = await userId("owner@oasis.dev"),
      staff = await userId("admin@ajix.dev");
    const [pub, internal, missing, removed] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as const;
    let ticket = "",
      otherTicket = "";
    await withSetup(
      async (db) => {
        const create = async (orgId: string, createdBy: string) =>
          (
            await db.query(
              "insert into public.support_tickets(ticket_number,organization_id,subject,created_by) values($1,$2,'Synthetic ticket',$3) returning id",
              ["SYN-" + randomUUID(), orgId, createdBy],
            )
          ).rows[0].id;
        ticket = await create(org, creator);
        otherTicket = await create(org, creator);
        const insert =
          "insert into private.support_ticket_documents(id,organization_id,ticket_id,visibility,file_name,mime_type,size_bytes,deleted_at) values($1,$2,$3,$4,$5,'application/pdf',200,$6)";
        await db.query(insert, [pub, org, ticket, "public", "Fictional.pdf", null]);
        await db.query(insert, [internal, org, ticket, "internal", "Private.pdf", null]);
        await db.query(insert, [missing, org, ticket, "public", "Missing.pdf", null]);
        await db.query(insert, [removed, org, ticket, "public", "Removed.pdf", new Date()]);
        await expectDbError(
          db,
          insert,
          [randomUUID(), other, ticket, "public", "Wrong organization.pdf", null],
          /foreign key/i,
        );
        await expectDbError(
          db,
          insert,
          [randomUUID(), org, ticket, "internal", "../traversal.pdf", null],
          /check constraint/i,
        );
        for (const id of [pub, internal, removed]) {
          await db.query("insert into storage.objects(bucket_id,name) values('support-documents',$1)", [
            org + "/" + ticket + "/" + id,
          ]);
        }
        await db.query("insert into storage.objects(bucket_id,name) values('crm-files',$1)", [
          org + "/" + ticket + "/" + missing,
        ]);
      },
      { email: "sara@falcon.dev", aal: "aal1" },
      async (db) => {
        const docs = "select public.read_support_ticket_documents($1,$2,$3) v";
        const authorize = "select public.authorize_support_ticket_document($1,$2,$3,$4) v";
        const read = async (platform = false) => (await db.query(docs, [org, ticket, platform])).rows[0].v;
        const sign = async (id: string, platform = false) =>
          (await db.query(authorize, [org, ticket, id, platform])).rows[0].v;
        const actor = async (sub: string, aal: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        };
        const customer = await read();
        expect(customer.map((row: { id: string }) => row.id).sort()).toEqual([pub, missing].sort());
        expect(
          customer.every(
            (row: object) =>
              Object.keys(row).sort().join(",") === "created_at,file_name,id,mime_type,size_bytes,visibility",
          ),
        ).toBe(true);
        expect(await sign(pub)).toEqual({ file_name: "Fictional.pdf", path: org + "/" + ticket + "/" + pub });
        expect(await sign(missing)).toBeNull();
        await expectDbError(db, authorize, [org, ticket, removed, false], /permission|denied|forbidden/i);
        await expectDbError(db, authorize, [org, ticket, internal, false], /permission|denied|forbidden/i);
        await expectDbError(db, authorize, [org, otherTicket, pub, false], /permission|denied|forbidden/i);
        await expectDbError(db, docs, [org, ticket, true], /permission|denied|forbidden/i);
        await expectDbError(db, "select * from private.support_ticket_documents", [], /permission/i);
        expect(
          (await db.query("select count(*)::int n from storage.objects where bucket_id='support-documents'")).rows[0].n,
        ).toBe(0);
        await expectDbError(
          db,
          "insert into storage.objects(bucket_id,name)values('support-documents',$1)",
          [org + "/" + ticket + "/" + randomUUID()],
          /row-level security|permission/i,
        );
        await actor(peer, "aal2");
        await expectDbError(db, docs, [org, ticket, false], /permission|denied|forbidden/i);
        await actor(owner, "aal2");
        expect((await read()).some((row: { id: string }) => row.id === internal)).toBe(false);
        await actor(staff, "aal2");
        expect((await read(true)).some((row: { id: string }) => row.id === internal)).toBe(true);
        expect(await sign(internal, true)).toEqual({
          file_name: "Private.pdf",
          path: org + "/" + ticket + "/" + internal,
        });
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, docs, [org, ticket, false], /permission/i);
      },
    );
  });
});
