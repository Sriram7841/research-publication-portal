import { NextResponse } from "next/server";
import { HttpError, withAdmin } from "@/lib/api";
import { previewBatch } from "@/lib/importer";
export const POST = withAdmin<{ id: string }>(async (_req, { id }) => {
  try {
    return NextResponse.json(await previewBatch(id));
  } catch (e: any) {
    throw new HttpError(400, e.message);
  }
});
