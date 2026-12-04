import Link from "next/link";
import { ExternalLink, FileText, Link2 } from "lucide-react";
import type { PublicPublication } from "@/lib/publications";
import { authorNames } from "@/lib/utils";

export function doiHref(p: Pick<PublicPublication, "doi" | "doi_url">) {
  return p.doi_url || (p.doi ? `https://doi.org/${p.doi}` : null);
}

/** "View on Zenodo" for Zenodo records/DOIs, otherwise a neutral DOI label. */
export function doiButtonLabel(p: Pick<PublicPublication, "doi" | "doi_url">) {
  const isZenodo = /zenodo/i.test(p.doi_url || "") || /^10\.5281\/zenodo\./i.test(p.doi || "");
  return isZenodo ? "View on Zenodo" : "View DOI Record";
}

export function journalLine(p: PublicPublication) {
  return [
    p.journal_name,
    p.volume && `Volume ${p.volume}`,
    p.issue && `Issue ${p.issue}`,
    p.publication_year ? String(p.publication_year) : p.academic_year ? `AY ${p.academic_year}` : null,
  ].filter(Boolean).join(" | ");
}

export function PaperLinks({ p }: { p: PublicPublication }) {
  const doiUrl = doiHref(p);
  return (
    <>
      {p.doi && (
        <p className="mt-5 flex flex-wrap items-center gap-2 text-sm">
          <Link2 className="size-4 text-muted" aria-hidden />
          <span className="font-semibold text-ink">DOI:</span>
          <a href={doiUrl!} target="_blank" rel="noopener noreferrer" className="break-all text-navy-700 hover:underline">{p.doi}</a>
        </p>
      )}
      <div className="mt-4 flex flex-col items-start gap-3 sm:flex-row">
        {doiUrl ? (
          <a href={doiUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-semibold text-white hover:bg-black">
            {doiButtonLabel(p)} <ExternalLink className="size-4" aria-hidden />
          </a>
        ) : (
          <span className="inline-flex cursor-not-allowed items-center gap-2 rounded-full border border-line px-6 py-3 text-sm font-semibold text-muted" aria-disabled="true">
            DOI not available
          </span>
        )}
        {p.original_pdf_url ? (
          <a href={p.original_pdf_url} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full border-2 border-line bg-white px-6 py-3 text-sm font-semibold text-ink hover:border-ink">
            View Paper PDF <FileText className="size-4" aria-hidden />
          </a>
        ) : (
          <span className="inline-flex cursor-not-allowed items-center gap-2 rounded-full border border-line px-6 py-3 text-sm font-semibold text-muted" aria-disabled="true">
            PDF not available
          </span>
        )}
      </div>
    </>
  );
}

/** Paper card: badge, title, authors, journal line, abstract, DOI, Zenodo + PDF buttons. */
export function PublicationCard({ p }: { p: PublicPublication }) {
  const authors = authorNames(p.authors);
  const line = journalLine(p);
  return (
    <article className="my-5 rounded-2xl border border-line bg-white p-5 sm:p-7">
      <span className="inline-block rounded-full bg-paper px-3 py-1 text-xs font-semibold text-ink ring-1 ring-line">Research Article</span>
      <h3 className="mt-4 font-sans text-xl font-bold leading-snug text-ink sm:text-2xl">
        <Link href={p.landing_page_path} className="hover:text-navy-800 hover:underline">{p.title}</Link>
      </h3>
      {authors.length > 0 && <p className="mt-3 text-base text-muted">{`Authors: ${authors.join(", ")}`}</p>}
      {line && <p className="mt-2 text-sm tracking-wide text-muted">{line}</p>}
      <hr className="my-5 border-line" />
      <h4 className="font-sans text-lg font-bold text-ink">Abstract</h4>
      {p.abstract ? (
        <>
          <p className="mt-2 line-clamp-6 text-[15px] leading-relaxed text-ink">{p.abstract}</p>
          {p.abstract.length > 450 && (
            <Link href={p.landing_page_path} className="mt-1 inline-block text-sm font-medium text-navy-800 hover:underline">Read full abstract →</Link>
          )}
        </>
      ) : (
        <p className="mt-2 text-sm italic text-muted">Abstract not available.</p>
      )}
      <PaperLinks p={p} />
    </article>
  );
}
