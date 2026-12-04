// Minimal .env loader for scripts (no dependency). Real env vars take precedence.
import fs from "node:fs";
import path from "node:path";
export function loadEnv() {
  for (const f of [".env.local", ".env"]) {
    const p = path.resolve(process.cwd(), f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]] !== undefined) continue;
      process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
    }
  }
}
export function pgConfig() {
  const ssl = process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: false } : undefined;
  return { connectionString: process.env.DATABASE_URL, ssl };
}
