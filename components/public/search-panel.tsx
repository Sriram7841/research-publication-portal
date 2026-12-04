import Link from "next/link";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";

type Facet = { v: string; n: number }[];
export type Facets = { departments: Facet; academicYears: Facet; years: Facet; journals: Facet; volumes: Facet; issues: Facet };

const FILTERS: { name: string; label: string; key: keyof Facets }[] = [
  { name: "department", label: "Department", key: "departments" },
  { name: "academicYear", label: "Academic year", key: "academicYears" },
  { name: "year", label: "Publication year", key: "years" },
  { name: "journal", label: "Journal", key: "journals" },
  { name: "volume", label: "Volume", key: "volumes" },
  { name: "issue", label: "Issue", key: "issues" },
];

/** Plain GET form: works without JavaScript and keeps result pages crawlable. */
export function SearchPanel({ facets, values, action = "/publications" }: { facets: Facets; values: Record<string, string | undefined>; action?: string }) {
  return (
    <form action={action} method="get" className="rounded-lg border border-line bg-paper p-4" role="search">
      <label htmlFor="q" className="sr-only">Search publications</label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input id="q" name="q" defaultValue={values.q || ""} placeholder="Search by title, author, DOI, journal, department or keyword"
            className="h-11 w-full rounded-md border border-line bg-white pl-9 pr-3 text-sm focus:border-navy-700 focus:outline-none" />
        </div>
        <Button type="submit" size="lg">Search</Button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-6">
        {FILTERS.map((f) => (
          <div key={f.name}>
            <label htmlFor={`f-${f.name}`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">{f.label}</label>
            <select id={`f-${f.name}`} name={f.name} defaultValue={values[f.name] || ""} className="h-9 w-full rounded-md border border-line bg-white px-2 text-sm">
              <option value="">All</option>
              {facets[f.key].map((o) => (
                <option key={o.v} value={o.v}>{o.v} ({o.n})</option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {Object.values(values).some(Boolean) && (
        <Link href={action} className="mt-3 inline-block text-xs text-navy-800 hover:underline">Clear search and filters</Link>
      )}
    </form>
  );
}
