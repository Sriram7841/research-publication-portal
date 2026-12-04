import { Pool, type PoolClient, type QueryResultRow } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
}

function makePool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  return new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: false } : undefined,
    max: Number(process.env.DATABASE_POOL_MAX || 10),
  });
}

export function pool(): Pool {
  if (!global.__pgPool) global.__pgPool = makePool();
  return global.__pgPool;
}

export type Queryable = Pick<PoolClient, "query">;

export async function q<T extends QueryResultRow = any>(text: string, params: unknown[] = [], db: Queryable = pool()) {
  const r = await db.query<T>(text, params as any[]);
  return r.rows;
}

export async function q1<T extends QueryResultRow = any>(text: string, params: unknown[] = [], db: Queryable = pool()) {
  const rows = await q<T>(text, params, db);
  return rows[0] ?? null;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}

export async function audit(adminId: number | null, action: string, entity: string, entityId: string | null, details: object = {}, db: Queryable = pool()) {
  await db.query("INSERT INTO audit_log(admin_id, action, entity, entity_id, details) VALUES ($1,$2,$3,$4,$5)", [
    adminId, action, entity, entityId, JSON.stringify(details),
  ]);
}
