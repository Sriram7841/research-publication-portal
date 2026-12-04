import type { Metadata } from "next";
import { ResultsPage } from "@/components/public/results-page";
import { FILTER_KEYS, readParams, type SP } from "@/lib/search-params";
export const dynamic = "force-dynamic";
type P = Promise<{ department: string }>;
export async function generateMetadata({ params }: { params: P }): Promise<Metadata> {
  const d = decodeURIComponent((await params).department);
  return { title: `${d} Publications`, alternates: { canonical: `/departments/${encodeURIComponent(d)}` } };
}
export default async function Page({ params, searchParams }: { params: P; searchParams: SP }) {
  const d = decodeURIComponent((await params).department);
  const values = await readParams(searchParams, [...FILTER_KEYS, "page"]);
  return <ResultsPage title={`${d} Publications`} values={values} base={`/departments/${encodeURIComponent(d)}`} fixed={{ department: d }} />;
}
