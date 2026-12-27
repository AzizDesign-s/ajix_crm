import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
import { documentSearchPattern } from "@/features/records/workspace-document-search";

afterAll(closePool);
describe.skipIf(!TEST_DATABASE_URL)("document filename and exact-ID query scope", () => {
  it("matches literal filename, excludes peer/deleted records and refuses unrelated exact IDs", async () => {
    const org = await orgId("falcon-interiors"),
      actor = await userId("sara@falcon.dev");
    let own = "",
      peer = "";
    await withSetup(
      async (db) => {
        const ownLead = (
          await db.query(
            "select id from public.leads where organization_id=$1 and owner_id=$2 and deleted_at is null limit 1",
            [org, actor],
          )
        ).rows[0].id;
        const peerLead = (
          await db.query(
            "select id from public.leads where organization_id=$1 and owner_id<>$2 and deleted_at is null limit 1",
            [org, actor],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'leads.read','own' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [org, actor],
        );
        for (const [name, lead, deleted] of [
          ["QA100%_invoice.pdf", ownLead, false],
          ["QA100XYinvoice.pdf", ownLead, false],
          ["QA100%_peer.pdf", peerLead, false],
          ["QA100%_deleted.pdf", ownLead, true],
        ] as const) {
          const id = randomUUID();
          await db.query(
            "insert into public.attachments(id,organization_id,storage_path,file_name,mime_type,size_bytes,lead_id,owner_id,deleted_at) values($1,$2,$3,$4,'application/pdf',10,$5,$6,case when $7 then now() else null end)",
            [id, org, org + "/qa/" + id, name, lead, actor, deleted],
          );
          if (name.includes("invoice") && name.includes("%")) own = id;
          if (name.includes("peer")) peer = id;
        }
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const rows = (
          await db.query(
            "select id,file_name from public.attachments where organization_id=$1 and lead_id is not null and deleted_at is null and file_name ilike $2 order by id",
            [org, documentSearchPattern("QA100%_")],
          )
        ).rows;
        expect(rows).toEqual([{ id: own, file_name: "QA100%_invoice.pdf" }]);
        expect(
          (
            await db.query(
              "select id,file_name from public.attachments where organization_id=$1 and id=$2 and deleted_at is null",
              [org, peer],
            )
          ).rows,
        ).toEqual([]);
      },
    );
  });
});
