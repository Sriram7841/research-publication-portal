import Link from "next/link";
import { cachedFacets as publicFacets, cachedSearch as publicSearch, cachedStats as publicStats } from "@/lib/public-cache";
import { PublicationCard } from "@/components/public/publication-card";
import { SearchPanel } from "@/components/public/search-panel";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [stats, facets, latest] = await Promise.all([publicStats(), publicFacets(), publicSearch({ pageSize: 8 })]);
  const tiles = [
    { label: "Publications", value: stats?.publications ?? 0 },
    { label: "Authors", value: stats?.authors ?? 0 },
    { label: "Departments", value: stats?.departments ?? 0 },
    { label: "Journals", value: stats?.journals ?? 0 },
  ];
  return (
    <>
      <section className="border-b border-line bg-navy-50">
        <div className="mx-auto max-w-6xl px-4 py-12 md:py-16">
          <h1 className="text-3xl font-bold text-navy-900 md:text-4xl">Research Publications</h1>
          <p className="mt-3 max-w-2xl text-base text-muted md:text-lg">
            Explore Academic Research, Scientific Publications and Technical Innovations.
          </p>
          <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
            {tiles.map((t) => (
              <div key={t.label} className="bg-white px-5 py-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{t.label}</dt>
                <dd className="mt-1 font-serif text-3xl font-bold text-navy-900">{t.value.toLocaleString("en-IN")}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-10">
        <SearchPanel facets={facets} values={{}} />
        <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_280px]">
          <section>
            <div className="flex items-baseline justify-between border-b-2 border-navy-800 pb-2">
              <h2 className="text-xl font-bold text-navy-900">Latest publications</h2>
              <Link href="/publications" className="text-sm text-navy-800 hover:underline">View all {latest.total} →</Link>
            </div>
            {latest.rows.length === 0 ? (
              <p className="py-10 text-center text-muted">No publications have been published yet.</p>
            ) : (
              latest.rows.map((p) => <PublicationCard key={p.id} p={p} />)
            )}
          </section>
          <aside className="space-y-8">
            <FacetList title="Departments" base="/departments" items={facets.departments} />
            <FacetList title="Academic years" base="/academic-years" items={facets.academicYears} />
          </aside>
        </div>
      </div>
    </>
  );
}

function FacetList({ title, base, items }: { title: string; base: string; items: { v: string; n: number }[] }) {
  return (
    <div>
      <h2 className="border-b-2 border-navy-800 pb-2 text-base font-bold text-navy-900">{title}</h2>
      <ul className="mt-2 divide-y divide-line text-sm">
        {items.length === 0 && <li className="py-2 text-muted">None yet</li>}
        {items.map((i) => (
          <li key={i.v}>
            <Link href={`${base}/${encodeURIComponent(i.v)}`} className="flex justify-between py-2 hover:text-navy-800">
              <span>{i.v}</span><span className="text-muted">{i.n}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
