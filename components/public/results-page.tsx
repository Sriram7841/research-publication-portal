import { cachedFacets as publicFacets, cachedSearch as publicSearch } from "@/lib/public-cache";
import { PublicationCard } from "./publication-card";
import { SearchPanel } from "./search-panel";
import { Pagination } from "./pagination";

export async function ResultsPage({ title, intro, values, base, fixed = {} }: {
  title: string; intro?: string; values: Record<string, string | undefined>; base: string; fixed?: Record<string, string>;
}) {
  const merged = { ...values, ...fixed };
  const [facets, res] = await Promise.all([
    publicFacets(),
    publicSearch({
      q: merged.q, department: merged.department, academicYear: merged.academicYear, publicationYear: merged.year,
      journal: merged.journal, volume: merged.volume, issue: merged.issue, page: Number(values.page || 1),
    }),
  ]);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy-900">{title}</h1>
      {intro && <p className="mt-2 text-muted">{intro}</p>}
      <div className="mt-6">
        <SearchPanel facets={facets} values={merged} action={base} />
      </div>
      <p className="mt-6 border-b-2 border-navy-800 pb-2 text-sm text-muted">
        {res.total === 0 ? "No publications match." : `${res.total} publication${res.total === 1 ? "" : "s"}`}
      </p>
      {res.rows.map((p) => <PublicationCard key={p.id} p={p} />)}
      <Pagination page={res.page} pages={res.pages} base={base} params={values} />
    </div>
  );
}
