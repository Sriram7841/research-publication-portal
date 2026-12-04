// Usage: node scripts/create-admin.mjs <email> <password> [name]
// or set ADMIN_EMAIL / ADMIN_PASSWORD env vars. Updates the password if the admin exists.
import pg from "pg";
import bcrypt from "bcryptjs";
import { loadEnv, pgConfig } from "./env.mjs";
loadEnv();
const email = (process.argv[2] || process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const password = process.argv[3] || process.env.ADMIN_PASSWORD || "";
const name = process.argv[4] || process.env.ADMIN_NAME || "Administrator";
if (!email || password.length < 12) {
  console.error("Provide an e-mail and a password of at least 12 characters.");
  process.exit(1);
}
const client = new pg.Client(pgConfig());
await client.connect();
const hash = await bcrypt.hash(password, 12);
await client.query(
  `INSERT INTO admin_users(email, name, password_hash) VALUES ($1,$2,$3)
   ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, name = EXCLUDED.name, is_active = TRUE`,
  [email, name, hash]
);
console.log(`Administrator ${email} is ready.`);
await client.end();
