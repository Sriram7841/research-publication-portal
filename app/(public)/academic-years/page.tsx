import Link from "next/link";
import type { Metadata } from "next";
import { cachedFacets as publicFacets } from "@/lib/public-cache";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Academic Year Publications", alternates: { canonical: "/academic-years" } };
export default async function Page() {
  const { academicYears } = await publicFacets();
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy-900">Academic Year Publications</h1>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {academicYears.length === 0 && <p className="text-muted">No academic years yet.</p>}
        {academicYears.map((d) => (
          <Link key={d.v} href={`/academic-years/${encodeURIComponent(d.v)}`} className="rounded-lg border border-line p-5 hover:border-navy-700">
            <p className="font-serif text-xl font-semibold text-navy-900">{d.v}</p>
            <p className="mt-1 text-sm text-muted">{d.n} publication{d.n === 1 ? "" : "s"}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
