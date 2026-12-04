import type { Metadata } from "next";
import { ResultsPage } from "@/components/public/results-page";
import { FILTER_KEYS, readParams, type SP } from "@/lib/search-params";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "All Publications", description: "Search and browse all research publications.", alternates: { canonical: "/publications" } };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const values = await readParams(searchParams, [...FILTER_KEYS, "page"]);
  return <ResultsPage title="All Publications" values={values} base="/publications" />;
}
