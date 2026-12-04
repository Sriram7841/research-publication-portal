import { NextResponse } from "next/server";
import { HttpError, readJson, withAdmin } from "@/lib/api";
import { importBatch } from "@/lib/importer";
export const maxDuration = 300;
export const POST = withAdmin<{ id: string }>(async (req, { id }, session) => {
  const body = await readJson(req);
  if (body.confirm !== true) throw new HttpError(400, "Import must be confirmed");
  try {
    return NextResponse.json(await importBatch(id, { autoPublish: !!body.autoPublish }, session.adminId));
  } catch (e: any) {
    if (/already imported|No worksheet|not found/.test(e.message)) throw new HttpError(400, e.message);
    throw e;
  }
});
