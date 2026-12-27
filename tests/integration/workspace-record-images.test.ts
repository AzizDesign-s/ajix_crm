import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, userId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const suite = TEST_DATABASE_URL ? describe : describe.skip;
afterAll(closePool);
suite("private record photo and logo designation", () => {
  for (const kind of ["contact", "company"] as const)
    it("selects and clears same-record supported " + kind + " attachment without deleting it", async () => {
      const org = await orgId("falcon-interiors"),
        owner = await userId("owner@falcon.dev");
      let record = "",
        image = "",
        unsupported = "";
      await withSetup(
        async (db) => {
          const table = kind === "contact" ? "contacts" : "companies";
          record = (
            await db.query(
              "select id from public." +
                table +
                " r where r.organization_id=$1 and r.deleted_at is null and r.archived_at is null and not exists(select 1 from private.workspace_record_images i where i.organization_id=r.organization_id and i.kind=$2 and i.record_id=r.id) order by r.id limit 1",
              [org, kind],
            )
          ).rows[0].id;
          const column = kind === "contact" ? "contact_id" : "company_id";
          const created = await db.query(
            "insert into public.attachments(organization_id,storage_path,file_name,mime_type,size_bytes,owner_id," +
              column +
              ") values($1::uuid,$1::uuid::text||'/'||$2||'/'||$3::uuid::text||'/qa-record-image.png','qa-record-image.png','image/png',68,$4,$3::uuid),($1::uuid,$1::uuid::text||'/'||$2||'/'||$3::uuid::text||'/qa-record-image.pdf','qa-record-image.pdf','application/pdf',68,$4,$3::uuid) returning id,mime_type",
            [org, kind, record, owner],
          );
          image = created.rows.find((x) => x.mime_type === "image/png")!.id;
          unsupported = created.rows.find((x) => x.mime_type === "application/pdf")!.id;
        },
        { email: "owner@falcon.dev", aal: "aal2" },
        async (db) => {
          const read = async () =>
            (await db.query("select public.workspace_record_image($1,$2,$3) v", [org, kind, record])).rows[0].v;
          const save = async (revision: number, attachment: string | null) =>
            (
              await db.query("select public.save_workspace_record_image($1,$2,$3,$4,$5) v", [
                org,
                kind,
                record,
                revision,
                attachment,
              ])
            ).rows[0].v;
          expect(await read()).toMatchObject({ attachmentId: null, revision: 0, editable: true });
          expect(await save(0, unsupported)).toBe("invalid");
          expect(await save(0, image)).toBe("saved");
          expect(await read()).toMatchObject({ attachmentId: image, revision: 1 });
          expect(await save(0, null)).toBe("conflict");
          expect(await save(1, null)).toBe("saved");
          expect(await read()).toMatchObject({ attachmentId: null, revision: 2 });
          expect(
            (await db.query("select id from public.attachments where id=$1 and deleted_at is null", [image])).rowCount,
          ).toBe(1);
        },
      );
    });
});
