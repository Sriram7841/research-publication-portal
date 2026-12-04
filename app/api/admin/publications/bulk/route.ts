import { NextResponse } from "next/server";
import { HttpError, readJson, withAdmin } from "@/lib/api";
import { adminBulk } from "@/lib/admin-publications";
export const POST = withAdmin(async (req, _p, session) => {
  const body = await readJson(req);
  if (!["publish", "withdraw"].includes(body.action)) throw new HttpError(400, "Unknown action");
  const ids = Array.isArray(body.ids) ? body.ids.filter((x: unknown) => typeof x === "string").slice(0, 1000) : [];
  if (!ids.length) throw new HttpError(400, "No publications selected");
  return NextResponse.json({ results: await adminBulk(ids, body.action, session.adminId) });
});
