import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/api";
import { adminListPublications } from "@/lib/admin-publications";
export const GET = withAdmin(async (req) => {
  const s = new URL(req.url).searchParams;
  return NextResponse.json(
    await adminListPublications({
      q: s.get("q") || undefined, status: s.get("status") || undefined, department: s.get("department") || undefined,
      missing: s.get("missing") || undefined, page: Number(s.get("page") || 1),
    })
  );
});
