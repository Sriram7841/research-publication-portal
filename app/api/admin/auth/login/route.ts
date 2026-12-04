import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { q1, audit } from "@/lib/db";
import { SESSION_COOKIE, signSession } from "@/lib/auth";

const attempts = new Map<string, { n: number; until: number }>();
const WINDOW = 15 * 60 * 1000;
const MAX = 10;
// Constant-time-ish dummy hash so unknown e-mails take as long as wrong passwords.
let DUMMY: string | null = null;

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  const now = Date.now();
  const a = attempts.get(ip);
  if (a && a.until > now && a.n >= MAX)
    return NextResponse.json({ error: "Too many login attempts. Try again in 15 minutes." }, { status: 429 });
  let body: any = {};
  try {
    body = await req.json();
  } catch {}
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const admin = email ? await q1("SELECT id, email, name, password_hash FROM admin_users WHERE email=$1 AND is_active", [email]) : null;
  if (!DUMMY) DUMMY = await bcrypt.hash("not-a-real-password", 12);
  const ok = await bcrypt.compare(password, admin?.password_hash || DUMMY);
  if (!admin || !ok) {
    const cur = a && a.until > now ? a : { n: 0, until: now + WINDOW };
    cur.n++;
    attempts.set(ip, cur);
    return NextResponse.json({ error: "Invalid e-mail or password" }, { status: 401 });
  }
  attempts.delete(ip);
  await q1("UPDATE admin_users SET last_login_at=now() WHERE id=$1", [admin.id]);
  await audit(admin.id, "login", "admin_user", String(admin.id));
  const token = await signSession({ adminId: admin.id, email: admin.email, name: admin.name });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true",
    path: "/",
    maxAge: Number(process.env.SESSION_HOURS || 8) * 3600,
  });
  return res;
}
