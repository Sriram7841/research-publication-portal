// Applies SQL files in /migrations in order, once each.
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { loadEnv, pgConfig } from "./env.mjs";
loadEnv();
const client = new pg.Client(pgConfig());
await client.connect();
await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
const dir = path.resolve(process.cwd(), "migrations");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const done = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
for (const f of files) {
  if (done.has(f)) continue;
  const sql = fs.readFileSync(path.join(dir, f), "utf8");
  console.log(`Applying ${f} ...`);
  try {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [f]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    console.error(`Migration ${f} failed:`, e.message);
    process.exit(1);
  }
}
console.log("Migrations up to date.");
await client.end();
