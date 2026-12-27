import { afterAll, describe, expect, it } from "vitest";
import { closePool, getPool, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.search);
afterAll(closePool);

describe.skipIf(!enabled)("workspace profile photo private bucket", () => {
  it("provisions a private size- and MIME-constrained bucket with restrictive client denial", async () => {
    const bucket = (
      await getPool().query(
        "select public, file_size_limit, allowed_mime_types from storage.buckets where id='workspace-profile-photos'",
      )
    ).rows[0];
    expect(bucket).toMatchObject({ public: false, allowed_mime_types: ["image/webp"] });
    expect(Number(bucket.file_size_limit)).toBe(65536);
    const policy = (
      await getPool().query(
        "select permissive,roles,qual,with_check from pg_policies where schemaname='storage' and tablename='objects' and policyname='workspace_profile_photos_server_only'",
      )
    ).rows[0];
    expect(policy.permissive).toBe("RESTRICTIVE");
    expect(policy.qual).toContain("workspace-profile-photos");
    expect(policy.with_check).toContain("workspace-profile-photos");
    const actor = await userId("sara@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query("insert into storage.objects(bucket_id,name,owner) values ('workspace-profile-photos',$1,$2)", [
          actor + "/avatar.webp",
          actor,
        ]);
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const result = await db.query("select name from storage.objects where bucket_id='workspace-profile-photos'");
        expect(result.rows).toHaveLength(0);
      },
    );
  });
});
