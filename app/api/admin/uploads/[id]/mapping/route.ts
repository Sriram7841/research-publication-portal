import { NextResponse } from "next/server";
import { HttpError, readJson, withAdmin } from "@/lib/api";
import { saveMapping } from "@/lib/importer";
export const PUT = withAdmin<{ id: string }>(async (req, { id }, session) => {
  const body = await readJson(req);
  try {
    await saveMapping(id, body.mapping || {}, body.defaults || {}, !!body.remember, session.adminId);
  } catch (e: any) {
    throw new HttpError(400, e.message);
  }
  return NextResponse.json({ ok: true });
});
