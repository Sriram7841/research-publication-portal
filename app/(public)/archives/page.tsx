import Link from "next/link";
import type { Metadata } from "next";
import { q } from "@/lib/db";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Archives", description: "Publications grouped by journal, volume and issue.", alternates: { canonical: "/archives" } };

export default async function Page() {
  const rows = await q<{ journal: string; volume: string | null; issue: string | null; year: number | null; n: number }>(
    `SELECT coalesce(journal_name, 'Journal not specified') journal, volume, issue, max(publication_year) AS year, count(*)::int n
     FROM public_publications GROUP BY 1,2,3 ORDER BY 1, year DESC NULLS LAST, volume DESC NULLS LAST, issue DESC NULLS LAST`
  );
  const byJournal = new Map<string, typeof rows>();
  for (const r of rows) byJournal.set(r.journal, [...(byJournal.get(r.journal) || []), r]);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy-900">Archives</h1>
      <p className="mt-2 text-muted">Publications grouped by the journal in which they appeared.</p>
      {byJournal.size === 0 && <p className="mt-8 text-muted">The archive is empty.</p>}
      {[...byJournal.entries()].map(([journal, items]) => (
        <section key={journal} className="mt-8">
          <h2 className="border-b-2 border-navy-800 pb-2 text-xl font-bold text-navy-900">{journal}</h2>
          <ul className="divide-y divide-line">
            {items.map((i, k) => {
              const params = new URLSearchParams();
              if (journal !== "Journal not specified") params.set("journal", journal);
              if (i.volume) params.set("volume", i.volume);
              if (i.issue) params.set("issue", i.issue);
              const label = [i.volume ? `Volume ${i.volume}` : null, i.issue ? `Issue ${i.issue}` : null].filter(Boolean).join(", ") || "Volume/issue not specified";
              return (
                <li key={k}>
                  <Link href={`/publications?${params}`} className="flex justify-between py-3 text-sm hover:text-navy-800">
                    <span>{label}{i.year ? ` (${i.year})` : ""}</span>
                    <span className="text-muted">{i.n} article{i.n === 1 ? "" : "s"}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
