import { afterAll, describe, expect, it } from "vitest";
import { closePool, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" && url.port === "55439" && url.pathname === "/ajix_generic_lead_tag_qa" && !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("lead tag audit privacy", () => {
  it("denies hidden and out-of-scope raw metadata without changing other audit or platform visibility", async () => {
    const [org, sara, owner, staff] = await Promise.all([
      orgId("falcon-interiors"),
      userId("sara@falcon.dev"),
      userId("owner@falcon.dev"),
      userId("admin@ajix.dev"),
    ]);
    const db = await getPool().connect();
    try {
      await db.query("begin");
      await db.query("update public.automation_workflows set is_active=false");
      const role = (
        await db.query("select role_id from public.organization_memberships where organization_id=$1 and user_id=$2", [
          org,
          sara,
        ])
      ).rows[0].role_id;
      const create = async (name: string, member: string) =>
        (
          await db.query(
            "insert into public.leads(organization_id,first_name,status_id,owner_id) select $1,$2,id,$3 from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id",
            [org, name, member],
          )
        ).rows[0].id;
      const own = await create("Synthetic tag audit own", sara),
        peer = await create("Synthetic tag audit peer", owner);
      const tag = (
        await db.query("insert into public.tags(organization_id,name) values($1,'Synthetic audit tag') returning id", [
          org,
        ])
      ).rows[0].id;
      await db.query(
        "insert into public.record_tags(organization_id,tag_id,entity_type,entity_id) values($1,$2,'lead',$3),($1,$2,'lead',$4)",
        [org, tag, own, peer],
      );
      const audit =
        "select private.log_audit('organization',$1,$2,'lead',$3,$4,jsonb_build_object('tag_id',$5::uuid),'system')";
      await db.query(audit, [org, "record.tag_added", own, "Synthetic audit tag own", tag]);
      await db.query(audit, [org, "record.tag_added", peer, "Synthetic audit tag peer", tag]);
      await db.query(audit, [org, "synthetic.unrelated", peer, "Synthetic audit unrelated", tag]);
      await db.query(
        "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'audit.read','all') on conflict(role_id,permission_key) do update set scope='all'",
        [org, role],
      );
      const field =
        "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead',$3,$4) on conflict(role_id,entity,field) do update set access=excluded.access";
      await db.query(field, [org, role, "tags", "hidden"]);
      const auth = async (sub: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
        ]);
      };
      const reset = async () => {
        await db.query("reset role");
        await db.query("select set_config('request.jwt.claims','{}',true)");
      };
      const raw = async () =>
        (
          await db.query(
            "select summary,changes from public.audit_logs where organization_id=$1 and summary in ('Synthetic audit tag own','Synthetic audit tag peer','Synthetic audit unrelated') order by summary",
            [org],
          )
        ).rows;
      await auth(sara);
      expect(
        (await db.query("select private.crm_allowed($1,'settings','audit.read',false) allowed", [org])).rows[0].allowed,
      ).toBe(true);
      expect(await raw()).toEqual([{ summary: "Synthetic audit unrelated", changes: { tag_id: tag } }]);
      await reset();
      await db.query(field, [org, role, "tags", "read"]);
      await auth(sara);
      expect(await raw()).toEqual([
        { summary: "Synthetic audit tag own", changes: { tag_id: tag } },
        { summary: "Synthetic audit unrelated", changes: { tag_id: tag } },
      ]);
      await reset();
      await db.query(field, [org, role, "id", "hidden"]);
      await auth(sara);
      expect(await raw()).toEqual([{ summary: "Synthetic audit unrelated", changes: { tag_id: tag } }]);
      await reset();
      await auth(owner);
      expect(await raw()).toHaveLength(3);
      await reset();
      await auth(staff);
      expect(await raw()).toHaveLength(3);
    } finally {
      await db.query("rollback");
      db.release();
    }
  });
});
