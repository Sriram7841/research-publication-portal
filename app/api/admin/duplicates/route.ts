import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/api";
import { listCandidates } from "@/lib/duplicates";
export const GET = withAdmin(async (req) => {
  const s = new URL(req.url).searchParams.get("status");
  const status = s === "resolved" || s === "all" ? s : "open";
  return NextResponse.json({ candidates: await listCandidates(status) });
});
