import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError, readJson, withAdmin } from "@/lib/api";
import { adminGetPublication, adminUpdatePublication } from "@/lib/admin-publications";
type P = { id: string };
export const GET = withAdmin<P>(async (_r, { id }) => {
  const d = /^[0-9a-f-]{36}$/i.test(id) ? await adminGetPublication(id) : null;
  if (!d) throw new HttpError(404, "Publication not found");
  return NextResponse.json(d);
});
export const PUT = withAdmin<P>(async (req, { id }, session) => {
  try {
    await adminUpdatePublication(id, await readJson(req), session.adminId);
  } catch (e: any) {
    if (e instanceof ZodError) throw new HttpError(400, e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, e.message);
  }
  return NextResponse.json({ ok: true });
});
