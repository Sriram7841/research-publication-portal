import type { Metadata } from "next";
import { ResultsPage } from "@/components/public/results-page";
import { FILTER_KEYS, readParams, type SP } from "@/lib/search-params";
export const dynamic = "force-dynamic";
type P = Promise<{ year: string }>;
export async function generateMetadata({ params }: { params: P }): Promise<Metadata> {
  const y = decodeURIComponent((await params).year);
  return { title: `Publications — Academic Year ${y}`, alternates: { canonical: `/academic-years/${encodeURIComponent(y)}` } };
}
export default async function Page({ params, searchParams }: { params: P; searchParams: SP }) {
  const y = decodeURIComponent((await params).year);
  const values = await readParams(searchParams, [...FILTER_KEYS, "page"]);
  return <ResultsPage title={`Academic Year ${y}`} values={values} base={`/academic-years/${encodeURIComponent(y)}`} fixed={{ academicYear: y }} />;
}
