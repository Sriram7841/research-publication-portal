// Public, read-only JSON API. Serves only approved publications and only public fields.
import { NextResponse } from "next/server";
import { cachedSearch as publicSearch } from "@/lib/public-cache";
export async function GET(req: Request) {
  const s = new URL(req.url).searchParams;
  const r = await publicSearch({
    q: s.get("q") || undefined, department: s.get("department") || undefined, academicYear: s.get("academicYear") || undefined,
    publicationYear: s.get("year") || undefined, journal: s.get("journal") || undefined, volume: s.get("volume") || undefined,
    issue: s.get("issue") || undefined, page: Number(s.get("page") || 1), pageSize: Number(s.get("pageSize") || 20),
  });
  return NextResponse.json(r, { headers: { "Cache-Control": "public, max-age=60" } });
}
