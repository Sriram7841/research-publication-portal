import { NextResponse } from "next/server";
import { HttpError, readJson, withAdmin } from "@/lib/api";
import { adminMerge } from "@/lib/admin-publications";
import { q1 } from "@/lib/db";
export const POST = withAdmin<{ id: string }>(async (req, { id }, session) => {
  const body = await readJson(req);
  const target = await q1("SELECT id FROM publications WHERE article_id=$1 OR id::text=$1", [String(body.into || "")]);
  if (!target) throw new HttpError(400, "Target publication not found (use its Article ID)");
  try {
    await adminMerge(id, target.id, session.adminId);
  } catch (e: any) {
    throw new HttpError(400, e.message);
  }
  return NextResponse.json({ ok: true, into: target.id });
});
