import { NextResponse } from "next/server";
import { HttpError, readJson, withAdmin } from "@/lib/api";
import { resolveCandidate, type DuplicateAction } from "@/lib/duplicates";
const ACTIONS: DuplicateAction[] = ["merge", "keep_separate", "ignore", "review_later"];
export const POST = withAdmin<{ id: string }>(async (req, { id }, session) => {
  const body = await readJson(req);
  if (!ACTIONS.includes(body.action)) throw new HttpError(400, "Unknown action");
  try {
    return NextResponse.json(await resolveCandidate(id, body.action, session.adminId, { publish: !!body.publish }));
  } catch (e: any) {
    throw new HttpError(400, e.message);
  }
});
