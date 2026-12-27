import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.search);
afterAll(closePool);

describe.skipIf(!enabled)("customer timeline audit field projection", () => {
  it("keeps typed visible diffs, strips hidden aliases and summaries, and enforces tenant scope", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    let lead: string, foreign: string;
    const secret = "audit-only-secret@example.invalid";
    await withSetup(
      async (db) => {
        lead = (
          await db.query(
            "select id from public.leads where organization_id=$1 and owner_id=$2 and deleted_at is null limit 1",
            [org, actor],
          )
        ).rows[0].id;
        foreign = (
          await db.query("select id from public.leads where organization_id=$1 and deleted_at is null limit 1", [other])
        ).rows[0].id;
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'lead',f,'hidden' from public.organization_memberships cross join unnest(array['email','first_name']) f where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
          [org, actor],
        );
        await db.query(
          "insert into public.notes(organization_id,lead_id,owner_id,body) values($1,$2,$3,'Preserved authored note')",
          [org, lead, actor],
        );
        const fields = [
          "email",
          "email_normalized",
          "first_name",
          "last_name",
          "full_name",
          "description",
          "custom_fields",
        ];
        const maskedEntries = Object.fromEntries(fields.map((key) => [key, { from: null, to: secret }] as const));
        const changes = JSON.stringify({ ...maskedEntries, score: { from: 1, to: 2 } });
        await db.query(
          "insert into public.audit_logs(scope,organization_id,action,entity_type,entity_id,changes,summary) values ('organization',$1,'leads.update','leads',$2,$3,$4),('organization',$1,'lead.synthetic_custom','leads',$2,$3,$4),('platform',$1,'test.platform_marker','leads',$2,$3,$4),('organization',$5,'test.foreign_marker','leads',$2,$3,$4)",
          [org, lead, changes, secret, other],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        type Entry = {
          kind: string;
          subtype: string | null;
          title: string | null;
          body: string | null;
          changes: unknown;
        };
        const timeline = async (id: string): Promise<Entry[]> =>
          (await db.query("select public.record_timeline('leads',$1) result", [id])).rows[0].result;
        const restricted = await timeline(lead);
        expect(restricted.find((row) => row.subtype === "leads.update")).toMatchObject({
          title: null,
          changes: { score: { from: 1, to: 2 } },
        });
        const structured = restricted.find((row) => row.subtype === "leads.update");
        expect(structured?.changes).toEqual({ score: { from: 1, to: 2 } });
        expect(restricted.find((row) => row.subtype === "lead.synthetic_custom")).toMatchObject({
          title: null,
          changes: null,
        });
        expect(restricted.some((row) => row.kind === "note" && row.body === "Preserved authored note")).toBe(true);
        expect(JSON.stringify(restricted)).not.toContain(secret);
        expect(await timeline(foreign)).toEqual([]);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        const full = await timeline(lead);
        expect(full.find((row) => row.subtype === "leads.update")).toMatchObject({
          title: secret,
          changes: { email: { to: secret } },
        });
        expect(full.some((row) => ["test.platform_marker", "test.foreign_marker"].includes(row.subtype ?? ""))).toBe(
          false,
        );
      },
    );
  });
});
