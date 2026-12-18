import { Pool, type PoolClient } from "pg";

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is not set");
  pool ??= new Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
  return pool;
}

export async function closePool() {
  await pool?.end();
  pool = null;
}

const idCache = new Map<string, string>();

export async function userId(email: string): Promise<string> {
  const cached = idCache.get(email);
  if (cached) return cached;
  const { rows } = await getPool().query<{ id: string }>("select id from auth.users where email = $1", [email]);
  if (!rows[0]) throw new Error(`Seed user ${email} not found`);
  idCache.set(email, rows[0].id);
  return rows[0].id;
}

export async function orgId(slug: string): Promise<string> {
  const { rows } = await getPool().query<{ id: string }>("select id from public.organizations where slug = $1", [slug]);
  if (!rows[0]) throw new Error(`Organization ${slug} not found`);
  return rows[0].id;
}

type Actor = { email?: string; anon?: boolean; aal?: "aal1" | "aal2" };

/**
 * Runs `fn` inside a transaction that impersonates a Supabase user exactly as
 * PostgREST does (role + JWT claims), then rolls everything back.
 */
export async function asUser<T>(actor: Actor, fn: (db: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    if (actor.anon) {
      await client.query("set local role anon");
      await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "anon" })]);
    } else {
      const sub = await userId(actor.email!);
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub, role: "authenticated", aal: actor.aal ?? "aal1" }),
      ]);
    }
    return await fn(client);
  } finally {
    await client.query("rollback");
    client.release();
  }
}

/** Runs as the database owner (bypasses RLS) inside a rolled-back transaction, then switches to a user. */
export async function withSetup<T>(
  setup: (db: PoolClient) => Promise<void>,
  actor: Actor,
  fn: (db: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await setup(client);
    if (actor.anon) {
      await client.query("set local role anon");
    } else {
      const sub = await userId(actor.email!);
      await client.query("set local role authenticated");
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub, role: "authenticated", aal: actor.aal ?? "aal1" }),
      ]);
    }
    return await fn(client);
  } finally {
    await client.query("rollback");
    client.release();
  }
}

/** Executes SQL inside a savepoint and asserts that it fails with a matching error. */
export async function expectDbError(db: PoolClient, sql: string, params: unknown[], pattern: RegExp) {
  await db.query("savepoint expect_error");
  try {
    await db.query(sql, params);
  } catch (error) {
    await db.query("rollback to savepoint expect_error");
    const message = error instanceof Error ? error.message : String(error);
    if (!pattern.test(message)) throw new Error(`Expected error matching ${pattern}, got: ${message}`);
    return;
  }
  await db.query("rollback to savepoint expect_error");
  throw new Error(`Expected database error matching ${pattern}, but the statement succeeded: ${sql}`);
}

export async function count(db: PoolClient, sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await db.query<{ n: string }>(`select count(*)::text as n from (${sql}) t`, params);
  return Number(rows[0]?.n ?? 0);
}
