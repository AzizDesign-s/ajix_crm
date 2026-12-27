import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const one = async (
  db: { query: (s: string, p?: unknown[]) => Promise<{ rows: { data: never }[] }> },
  s: string,
  p: unknown[],
) => (await db.query(s, p)).rows[0]!.data as unknown;

describe.skipIf(!TEST_DATABASE_URL)("build batch one", () => {
  it("creates from a template, renames, archives and restores, and blocks unsafe archiving", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      const id = (await one(db, "select public.workspace_create_pipeline_from_template($1,$2,$3) data", [
        org,
        "QA pipeline",
        "real_estate",
      ])) as string;
      const stages = await db.query(
        "select name,name_ar,kind from public.pipeline_stages where pipeline_id=$1 order by sort_order",
        [id],
      );
      expect(stages.rows.map((s) => s.kind)).toEqual(["open", "open", "open", "open", "won", "lost"]);
      expect(stages.rows[0]).toMatchObject({ name: "Enquiry", name_ar: "استفسار" });
      await db.query("select public.workspace_rename_pipeline($1,$2,$3)", [org, id, "  QA renamed "]);
      await db.query("select public.workspace_set_pipeline_archived($1,$2,true)", [org, id]);
      expect(
        await one(
          db,
          "select jsonb_build_object('n',name,'a',archived_at is not null) data from public.pipelines where id=$1",
          [id],
        ),
      ).toEqual({ n: "QA renamed", a: true });
      await expectDbError(db, "update public.pipelines set is_default=true where id=$1", [id], /archived|unique/i);
      await db.query("select public.workspace_set_pipeline_archived($1,$2,false)", [org, id]);
      const standard = (
        await db.query("select id from public.pipelines where organization_id=$1 and is_default", [org])
      ).rows[0].id;
      await expectDbError(db, "select public.workspace_set_pipeline_archived($1,$2,true)", [org, standard], /default/i);
      await db.query("select public.workspace_set_default_pipeline($1,$2)", [org, id]);
      await expectDbError(db, "update public.pipelines set archived_at=now() where id=$1", [standard], /open deals/i);
      await expectDbError(
        db,
        "select public.workspace_create_pipeline_from_template($1,'x','other')",
        [org],
        /template/i,
      );
    });
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      const id = (await db.query("select id from public.pipelines where organization_id=$1 limit 1", [org])).rows[0].id;
      await expectDbError(db, "select public.workspace_rename_pipeline($1,$2,'x')", [org, id], /permission/i);
      await expectDbError(db, "select public.workspace_set_pipeline_archived($1,$2,true)", [org, id], /permission/i);
    });
  });

  it("keeps open deals out of an archived pipeline", async () => {
    const org = await orgId("falcon-interiors");
    let deal = "";
    await withSetup(
      async (db) => {
        const p = (
          await db.query("insert into public.pipelines(organization_id,name) values($1,'QA archived') returning id", [
            org,
          ])
        ).rows[0].id;
        await db.query(
          "insert into public.pipeline_stages(organization_id,pipeline_id,name,kind) values($1,$2,'A','open'),($1,$2,'W','won')",
          [org, p],
        );
        await db.query("update public.pipelines set archived_at=now() where id=$1", [p]);
        deal = p;
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        await db.query("reset role");
        await expectDbError(
          db,
          "insert into public.deals(organization_id,name,pipeline_id,stage_id,owner_id) select $1,'QA',$2,s.id,(select auth.uid()) from public.pipeline_stages s where s.pipeline_id=$2 and s.kind='open'",
          [org, deal],
          /archived/i,
        );
      },
    );
  });

  it("filters approvals without widening access and matches the original inbox", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      for (const view of ["pending", "submitted", "decisions"])
        expect(await one(db, "select public.workspace_approval_inbox_page($1,$2,1) data", [org, view])).toEqual(
          await one(db, "select public.workspace_approval_inbox_filtered($1,$2,null,1) data", [org, view]),
        );
      const approved = (await one(
        db,
        "select public.workspace_approval_inbox_filtered($1,'decisions','approved',1) data",
        [org],
      )) as { rows: { decision: string }[] };
      expect(approved.rows.every((r) => r.decision === "approved")).toBe(true);
      await expectDbError(
        db,
        "select public.workspace_approval_inbox_filtered($1,'decisions','other',1)",
        [org],
        /permission/i,
      );
      await expectDbError(
        db,
        "select public.workspace_approval_inbox_filtered($1,'decisions',null,1)",
        [foreign],
        /permission/i,
      );
    });
  });

  it("returns only the caller's own performance details", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev");
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      const data = (await one(db, "select public.workspace_personal_performance_details($1,30) data", [org])) as Record<
        string,
        unknown
      > & { months: unknown[] };
      expect(data.months).toHaveLength(6);
      await db.query("reset role");
      const active = await db.query(
        "select count(*)::int n from public.deals where organization_id=$1 and owner_id=$2 and status='open' and deleted_at is null",
        [org, sara],
      );
      expect(data.deals_active).toBe(active.rows[0].n);
      await db.query("set local role authenticated");
      await expectDbError(db, "select public.workspace_personal_performance_details($1,31)", [org], /period/i);
    });
    await asUser({ email: "owner@oasis.dev" }, async (db) => {
      await expectDbError(db, "select public.workspace_personal_performance_details($1,30)", [org], /permission/i);
    });
  });

  it("limits employee account support to a verified administrator of the same workspace", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    let member = "",
      self = "";
    const calls = [
      "workspace_employee_account_status",
      "workspace_end_employee_sessions",
      "workspace_employee_reset_recipient",
    ];
    await withSetup(
      async (db) => {
        const find = async (u: string) =>
          (
            await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              u,
            ])
          ).rows[0].id;
        member = await find(sara);
        self = await find(owner);
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        for (const call of calls) await expectDbError(db, `select public.${call}($1,$2)`, [org, member], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        for (const call of calls) await expectDbError(db, `select public.${call}($1,$2)`, [org, self], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: sara, role: "authenticated", aal: "aal2" }),
        ]);
        for (const call of calls) await expectDbError(db, `select public.${call}($1,$2)`, [org, self], /permission/i);
      },
    );
  });

  it("lists and ends only the caller's own sessions, and never a shared account's", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    const mine = "00000000-0000-4000-8000-00000000a001",
      other = "00000000-0000-4000-8000-00000000a002",
      theirs = "00000000-0000-4000-8000-00000000a003";
    let supported = true,
      member = "";
    const claim = (db: { query: (s: string, p?: unknown[]) => Promise<unknown> }, sub: string, aal: string) =>
      db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub, role: "authenticated", aal, session_id: mine }),
      ]);
    await withSetup(
      async (db) => {
        // The disposable database has no provider session table; the provider-shaped QA database does.
        supported = (await db.query("select to_regclass('auth.sessions') is not null ok")).rows[0].ok;
        if (!supported) return;
        await db.query(
          "insert into auth.sessions(id,user_id,created_at) values($1,$4,now()),($2,$4,now()),($3,$5,now())",
          [mine, other, theirs, sara, owner],
        );
        await db.query("delete from auth.mfa_factors where user_id=$1", [owner]);
        await db.query(
          "insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(gen_random_uuid(),$1,'totp','verified',now(),now())",
          [owner],
        );
        member = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            sara,
          ])
        ).rows[0].id;
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        if (!supported) return;
        await claim(db, sara, "aal2");
        const list = (await one(db, "select public.read_my_account_sessions() data", [])) as {
          sessions: { id: string; current: boolean }[];
        };
        expect(list.sessions[0]).toMatchObject({ id: mine, current: true });
        expect(list.sessions.map((s) => s.id)).toContain(other);
        expect(list.sessions.map((s) => s.id)).not.toContain(theirs);
        await expectDbError(db, "select public.end_my_account_session($1)", [mine], /permission/i);
        expect(await one(db, "select public.end_my_account_session($1) data", [theirs])).toBe(false);
        expect(await one(db, "select public.end_my_account_session($1) data", [other])).toBe(true);
        await claim(db, owner, "aal2");
        const status = (await one(db, "select public.workspace_employee_account_status($1,$2) data", [
          org,
          member,
        ])) as {
          shared: boolean;
        };
        expect(status.shared).toBe(false);
        expect(await one(db, "select public.workspace_end_employee_sessions($1,$2) data", [org, member])).toMatchObject(
          {
            status: "ended",
          },
        );
        const reset = (await one(db, "select public.workspace_employee_reset_recipient($1,$2) data", [
          org,
          member,
        ])) as {
          email: string;
        };
        expect(reset.email).toBe("sara@falcon.dev");
        await db.query("reset role");
        const left = await db.query("select user_id from auth.sessions where id=any($1::uuid[])", [
          [mine, other, theirs],
        ]);
        expect(left.rows).toEqual([{ user_id: owner }]);
        const audit = await db.query(
          "select action from public.audit_logs where organization_id=$1 and entity_id=$2 and action like 'employee.%'",
          [org, member],
        );
        expect(audit.rows.map((r) => r.action).sort()).toEqual(
          expect.arrayContaining(["employee.password_reset_requested", "employee.sessions_ended"]),
        );
      },
    );
  });

  it("shows colleague photo versions only inside the caller's workspace", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      expect(Array.isArray(await one(db, "select public.workspace_member_photos($1) data", [org]))).toBe(true);
    });
    await asUser({ email: "owner@oasis.dev" }, async (db) => {
      await expectDbError(db, "select public.workspace_member_photos($1)", [org], /permission/i);
    });
  });
});
