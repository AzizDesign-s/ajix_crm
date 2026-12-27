import { Client } from "pg";
import { describe, expect, it } from "vitest";

const suite = process.env.AJIX_DISPOSABLE_IMPORT_TEST === "1" ? describe : describe.skip;
suite("uploader-only workspace import staging (disposable loopback)", () => {
  it("allows legitimate company staging and counts without exposing rows to colleagues, foreign tenants or restricted users", async () => {
    const db = new Client({
      host: "127.0.0.1",
      port: 55439,
      database: "ajix_import_qa",
      user: "postgres",
      connectionTimeoutMillis: 4000,
      statement_timeout: 5000,
    });
    await db.connect();
    try {
      await db.query("begin");
      const {
        rows: [seed],
      } = await db.query<{
        workspace: string;
        other: string;
        admin: string;
        admin_role: string;
        colleague: string;
        colleague_role: string;
      }>(`
        select f.id as workspace,o.id as other, a.user_id as admin,a.role_id as admin_role,
          c.user_id as colleague,c.role_id as colleague_role
        from public.organizations f join public.organization_memberships a on a.organization_id=f.id
          join public.organization_roles r on r.id=a.role_id and r.is_superuser
          join public.organization_memberships c on c.organization_id=f.id and c.user_id<>a.user_id
          cross join public.organizations o
        where f.slug='falcon-interiors' and o.slug='oasis-realty' limit 1`);
      if (!seed?.admin || !seed.colleague) throw Error("Synthetic fixtures missing");
      const login = async (user: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: user, role: "authenticated", aal: "aal2" }),
        ]);
      };
      const refuse = async (operation: () => Promise<unknown>) => {
        await db.query("savepoint denial");
        await expect(operation()).rejects.toMatchObject({ code: "42501" });
        await db.query("rollback to savepoint denial");
      };
      await login(seed.admin);
      const inserted = await db.query<{ id: string }>(
        "insert into public.import_jobs(organization_id,entity,file_name,file_kind,created_by,total_rows) values ($1,'company','synthetic.csv','csv',$2,1) returning id",
        [seed.workspace, seed.admin],
      );
      const job = inserted.rows[0]?.id;
      if (!job) throw Error("Staging job missing");
      await db.query(
        "insert into public.import_rows(organization_id,job_id,row_number,data,errors) values($1,$2,2,'{\"name\":\"Synthetic QA\"}','[]')",
        [seed.workspace, job],
      );
      expect((await db.query("select total_rows from public.import_jobs where id=$1", [job])).rows[0]?.total_rows).toBe(
        1,
      );
      expect(
        (await db.query("select row_number,status,data from public.import_rows where job_id=$1", [job])).rowCount,
      ).toBe(1);
      expect(
        (
          await db.query(
            "update public.import_jobs set status='importing' where id=$1 and status='validated' returning id",
            [job],
          )
        ).rowCount,
      ).toBe(1);
      expect(
        (
          await db.query(
            "update public.import_jobs set status='importing' where id=$1 and status='validated' returning id",
            [job],
          )
        ).rowCount,
      ).toBe(0);
      await refuse(() => db.query("select file_name from public.import_jobs where id=$1", [job]));
      await refuse(() => db.query("update public.import_rows set data='{}' where job_id=$1", [job]));
      await refuse(() =>
        db.query(
          "insert into public.import_jobs(organization_id,entity,file_name,file_kind,created_by) values ($1,'company','synthetic.csv','csv',$2)",
          [seed.other, seed.admin],
        ),
      );

      await db.query("reset role");
      await db.query("update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3", [
        seed.admin_role,
        seed.workspace,
        seed.colleague,
      ]);
      await login(seed.colleague);
      expect((await db.query("select id from public.import_jobs where id=$1", [job])).rowCount).toBe(0);
      expect((await db.query("select row_number from public.import_rows where job_id=$1", [job])).rowCount).toBe(0);
      await refuse(() =>
        db.query("insert into public.import_rows(organization_id,job_id,row_number,data) values ($1,$2,3,'{}')", [
          seed.workspace,
          job,
        ]),
      );
      const own = (
        await db.query<{ id: string }>(
          "insert into public.import_jobs(organization_id,entity,file_name,file_kind,created_by) values ($1,'company','private.csv','csv',$2) returning id",
          [seed.workspace, seed.colleague],
        )
      ).rows[0]?.id;
      if (!own) throw Error("Colleague fixture missing");
      await db.query("reset role");
      await db.query("update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3", [
        seed.colleague_role,
        seed.workspace,
        seed.colleague,
      ]);
      await db.query(
        "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'companies.import','all') on conflict do nothing",
        [seed.workspace, seed.colleague_role],
      );
      await db.query(
        "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'company','email','hidden') on conflict(role_id,entity,field) do update set access=excluded.access",
        [seed.workspace, seed.colleague_role],
      );
      await login(seed.colleague);
      expect((await db.query("select id from public.import_jobs where id=$1", [own])).rowCount).toBe(0);
      await db.query("set local role anon");
      await refuse(() => db.query("select id from public.import_jobs where id=$1", [job]));
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
