import Link from "next/link";
import { BookOpen, Building2, CalendarDays } from "lucide-react";
import type { PublicPublication } from "@/lib/publications";
import { authorNames } from "@/lib/utils";

export function PublicationCard({ p }: { p: PublicPublication }) {
  const authors = authorNames(p.authors);
  const issueBits = [p.volume && `Vol. ${p.volume}`, p.issue && `Issue ${p.issue}`, p.page_range && `pp. ${p.page_range}`].filter(Boolean).join(", ");
  return (
    <article className="border-b border-line py-5 last:border-b-0">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{p.article_id}</p>
      {/* The card always opens the article landing page — never the PDF directly. */}
      <h3 className="mt-1 font-serif text-lg font-semibold leading-snug text-navy-900">
        <Link href={p.landing_page_path} className="hover:underline">{p.title}</Link>
      </h3>
      {authors.length > 0 && <p className="mt-1.5 text-sm text-ink">{authors.join(", ")}</p>}
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        {p.journal_name && (
          <span className="inline-flex items-center gap-1.5"><BookOpen className="size-3.5" />{p.journal_name}{issueBits && ` — ${issueBits}`}</span>
        )}
        {p.department && <span className="inline-flex items-center gap-1.5"><Building2 className="size-3.5" />{p.department}</span>}
        {(p.academic_year || p.publication_year) && (
          <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-3.5" />
            {[p.academic_year && `AY ${p.academic_year}`, p.publication_year].filter(Boolean).join(" · ")}
          </span>
        )}
      </div>
      {p.doi && <p className="mt-1.5 text-xs text-muted">DOI: <span className="font-mono">{p.doi}</span></p>}
      <Link href={p.landing_page_path} className="mt-2 inline-block text-sm font-medium text-navy-800 hover:underline">View article →</Link>
    </article>
  );
}
