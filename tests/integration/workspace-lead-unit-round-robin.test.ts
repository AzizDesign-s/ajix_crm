import { afterAll, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const preview = "select public.preview_workspace_lead_unit_round_robin($1,$2,$3,$4,$5) data";
const confirm = "select public.confirm_workspace_lead_unit_round_robin($1,$2,$3,$4,$5,$6,$7,$8) data";
type Candidate = { status: string; source_owner: string | null; candidate_id: string; generation: string };
type Unit = { team?: string; department?: string };

describe.skipIf(!TEST_DATABASE_URL)("team and department round robin", () => {
  it("rotates inside the chosen unit only, with an independent cursor per unit", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      manager = await userId("manager@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      rahul = await userId("rahul@falcon.dev");
    const leads: string[] = [];
    let team = "",
      other = "",
      archived = "",
      foreignTeam = "",
      department = "";
    await withSetup(
      async (db) => {
        const insertTeam = async (organization: string, name: string, isArchived = false) =>
          (
            await db.query(
              "insert into public.teams(organization_id,name,archived_at) values($1,$2,case when $3 then now() end) returning id",
              [organization, name, isArchived],
            )
          ).rows[0].id as string;
        team = await insertTeam(org, "Synthetic pool");
        other = await insertTeam(org, "Synthetic other pool");
        archived = await insertTeam(org, "Synthetic archived pool", true);
        foreignTeam = await insertTeam(foreign, "Synthetic foreign pool");
        department = (
          await db.query("insert into public.departments(organization_id,name) values($1,$2) returning id", [
            org,
            "Synthetic department pool",
          ])
        ).rows[0].id;
        const place = (user: string, unit: Unit) =>
          db.query(
            "update public.organization_memberships set team_id=$3,department_id=$4 where organization_id=$1 and user_id=$2",
            [org, user, unit.team ?? null, unit.department ?? null],
          );
        await place(manager, { team, department });
        await place(sara, { team });
        await place(rahul, { team: other, department });
        for (let n = 0; n < 5; n++)
          leads.push(
            (
              await db.query(
                "insert into public.leads(organization_id,first_name,status_id) select $1,'Synthetic unit rotation',id from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id",
                [org],
              )
            ).rows[0].id,
          );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const read = async (id: string, unit: Unit, limit = 500): Promise<Candidate> =>
          (await db.query(preview, [org, id, limit, unit.team ?? null, unit.department ?? null])).rows[0].data;
        const run = async (id: string, c: Candidate, unit: Unit) =>
          (
            await db.query(confirm, [
              org,
              id,
              c.source_owner,
              c.candidate_id,
              500,
              c.generation,
              unit.team ?? null,
              unit.department ?? null,
            ])
          ).rows[0].data;
        const workspacePreview = async (id: string) =>
          (await db.query("select public.preview_workspace_lead_round_robin($1,$2,500) data", [org, id])).rows[0].data
            .candidate_id;
        const workspaceBefore = await workspacePreview(leads[4]!);

        const first = await read(leads[0]!, { team });
        expect([manager, sara]).toContain(first.candidate_id);
        expect(await read(leads[0]!, { team })).toEqual(first);
        // A suggestion prepared for one pool cannot be confirmed against another.
        expect(await run(leads[0]!, first, { team: other })).toBe("stale");
        expect(await run(leads[0]!, first, { team })).toBe("assigned");

        const second = await read(leads[1]!, { team });
        expect([manager, sara]).toContain(second.candidate_id);
        expect(second.candidate_id).not.toBe(first.candidate_id);
        expect(await run(leads[1]!, second, { team })).toBe("assigned");
        expect((await read(leads[2]!, { team })).candidate_id).toBe(first.candidate_id);

        const inDepartment = await read(leads[2]!, { department });
        expect([manager, rahul]).toContain(inDepartment.candidate_id);
        expect(await run(leads[2]!, inDepartment, { department })).toBe("assigned");
        const nextInDepartment = await read(leads[3]!, { department });
        expect([manager, rahul]).toContain(nextInDepartment.candidate_id);
        expect(nextInDepartment.candidate_id).not.toBe(inDepartment.candidate_id);

        // Unit confirmations move neither the other pool nor the workspace rotation.
        expect((await read(leads[3]!, { team })).candidate_id).toBe(first.candidate_id);
        expect(await workspacePreview(leads[4]!)).toBe(workspaceBefore);

        // The only member of a pool is never suggested for a lead they already own.
        const solo = await read(leads[3]!, { team: other });
        expect(solo.candidate_id).toBe(rahul);
        expect(await run(leads[3]!, solo, { team: other })).toBe("assigned");
        expect(await read(leads[3]!, { team: other })).toEqual({ status: "no_candidate" });

        await expectDbError(db, preview, [org, leads[4], 500, archived, null], /permission/i);
        await expectDbError(db, preview, [org, leads[4], 500, foreignTeam, null], /permission/i);
        await expectDbError(db, preview, [foreign, leads[4], 500, foreignTeam, null], /permission/i);
        await expectDbError(db, preview, [org, leads[4], 500, null, null], /one team or department/i);
        await expectDbError(db, preview, [org, leads[4], 500, team, department], /one team or department/i);
        await expectDbError(db, "select * from private.lead_round_robin_unit_cursor", [], /permission/i);

        const prepared = await read(leads[4]!, { team });
        await asRoot(db, () =>
          db.query("update public.teams set archived_at=now() where organization_id=$1 and id=$2", [org, team]),
        );
        expect(await run(leads[4]!, prepared, { team })).toBe("stale");

        const audit = await asRoot(db, () =>
          db.query(
            "select count(*)::int n from public.audit_logs where organization_id=$1 and action='lead.assignment_round_robin_confirmed' and entity_id=any($2)",
            [org, leads],
          ),
        );
        expect(audit.rows[0].n).toBe(4);

        for (const actor of [manager, sara]) {
          await claims(db, actor);
          await expectDbError(db, preview, [org, leads[4], 500, other, null], /permission/i);
        }
        await claims(db, owner);
        expect((await read(leads[4]!, { team: other })).candidate_id).toBe(rahul);
      },
    );
  });
});

async function claims(db: PoolClient, sub: string) {
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
  ]);
}

async function asRoot<T>(db: PoolClient, fn: () => Promise<T>) {
  await db.query("reset role");
  try {
    return await fn();
  } finally {
    await db.query("set local role authenticated");
  }
}
