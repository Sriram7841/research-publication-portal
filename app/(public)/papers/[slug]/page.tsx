import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cachedBySlug as publicBySlug } from "@/lib/public-cache";
import { absoluteUrl, config } from "@/lib/config";
import { authorNames } from "@/lib/utils";
import { apaCitation, bibtex } from "@/lib/citation";
import { CopyButton } from "@/components/public/copy-button";
import { PaperLinks, journalLine } from "@/components/public/publication-card";

export const dynamic = "force-dynamic";
type P = Promise<{ slug: string }>;

async function load(slugParam: string) {
  const slug = decodeURIComponent(slugParam);
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) notFound();
  const r = await publicBySlug(slug);
  if (!r) notFound();
  if (r.redirectTo) permanentRedirect(r.redirectTo);
  return r.pub!;
}

export async function generateMetadata({ params }: { params: P }): Promise<Metadata> {
  const p = await load((await params).slug);
  const authors = authorNames(p.authors);
  const desc = p.abstract ? p.abstract.slice(0, 160) : `${p.title}${authors.length ? ` by ${authors.join(", ")}` : ""}${p.journal_name ? `, published in ${p.journal_name}` : ""}.`;
  const other: Record<string, string | string[]> = { citation_title: p.title };
  if (authors.length) other.citation_author = authors;
  if (p.publication_year) other.citation_publication_date = String(p.publication_year);
  if (p.journal_name) other.citation_journal_title = p.journal_name;
  if (p.journal_issn) other.citation_issn = p.journal_issn;
  if (p.volume) other.citation_volume = p.volume;
  if (p.issue) other.citation_issue = p.issue;
  const pages = p.page_range?.split(/\s*[-–]\s*/);
  if (pages?.[0]) other.citation_firstpage = pages[0];
  if (pages?.[1]) other.citation_lastpage = pages[1];
  if (p.doi) other.citation_doi = p.doi;
  if (p.original_pdf_url) other.citation_pdf_url = p.original_pdf_url;
  if (p.keywords?.length) other.citation_keywords = p.keywords.join("; ");
  const url = absoluteUrl(p.landing_page_path)!;
  if (config.siteUrl) other.citation_abstract_html_url = url;
  return {
    title: p.title,
    description: desc,
    alternates: { canonical: p.landing_page_path },
    openGraph: { type: "article", title: p.title, description: desc, url: p.landing_page_path },
    other,
  };
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[130px_1fr] gap-3 border-b border-line py-2 text-sm last:border-b-0">
      <dt className="font-semibold text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{children}</dd>
    </div>
  );
}

export default async function ArticlePage({ params }: { params: P }) {
  const p = await load((await params).slug);
  const authors = authorNames(p.authors);
  const url = absoluteUrl(p.landing_page_path)!;
  const doiHref = p.doi_url || (p.doi ? `https://doi.org/${p.doi}` : null);
  const date = [p.publication_month, p.publication_year].filter(Boolean).join(" ");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ScholarlyArticle",
    headline: p.title.slice(0, 110),
    name: p.title,
    identifier: [p.article_id, ...(p.doi ? [{ "@type": "PropertyValue", propertyID: "DOI", value: p.doi }] : [])],
    author: authors.map((name) => ({ "@type": "Person", name, ...(p.affiliation ? { affiliation: { "@type": "Organization", name: p.affiliation } } : {}) })),
    ...(p.publication_year ? { datePublished: String(p.publication_year) } : {}),
    ...(p.abstract ? { abstract: p.abstract } : {}),
    ...(p.keywords?.length ? { keywords: p.keywords.join(", ") } : {}),
    ...(p.journal_name
      ? {
          isPartOf: {
            "@type": "Periodical", name: p.journal_name, ...(p.journal_issn ? { issn: p.journal_issn } : {}),
          },
        }
      : {}),
    ...(p.volume ? { volumeNumber: p.volume } : {}),
    ...(p.issue ? { issueNumber: p.issue } : {}),
    ...(p.page_range ? { pagination: p.page_range } : {}),
    ...(doiHref ? { sameAs: doiHref } : {}),
    ...(p.original_pdf_url ? { encoding: { "@type": "MediaObject", contentUrl: p.original_pdf_url, encodingFormat: "application/pdf" } } : {}),
    url,
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav className="text-xs text-muted" aria-label="Breadcrumb">
        <Link href="/" className="hover:underline">Home</Link> / <Link href="/publications" className="hover:underline">Publications</Link>
        {p.department && <> / <Link href={`/departments/${encodeURIComponent(p.department)}`} className="hover:underline">{p.department}</Link></>}
      </nav>
      <div className="mt-4 grid gap-10 lg:grid-cols-[1fr_300px]">
        <article className="min-w-0">
          <div className="rounded-2xl border border-line bg-white p-5 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block rounded-full bg-paper px-3 py-1 text-xs font-semibold text-ink ring-1 ring-line">Research Article</span>
              <span className="text-xs text-muted">{p.article_id}</span>
            </div>
            <h1 className="mt-4 font-sans text-2xl font-bold leading-snug text-ink md:text-3xl">{p.title}</h1>
            {authors.length > 0 && <p className="mt-3 text-base text-muted">{`Authors: ${authors.join(", ")}`}</p>}
            {(p.affiliation || p.department) && (
              <p className="mt-1 text-sm italic text-muted">{[p.department && `Department of ${p.department}`, p.affiliation].filter(Boolean).join(", ")}</p>
            )}
            {journalLine(p) && <p className="mt-2 text-sm tracking-wide text-muted">{journalLine(p)}</p>}
            <hr className="my-6 border-line" />
            <h2 className="font-sans text-lg font-bold text-ink">Abstract</h2>
            {p.abstract ? (
              <div className="prose-academic mt-3 text-[15px] text-ink">{p.abstract.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}</div>
            ) : (
              <p className="mt-3 text-sm italic text-muted">An abstract has not been provided for this article. Please refer to the full paper.</p>
            )}
            <PaperLinks p={p} />
          </div>

          {p.keywords?.length > 0 && (
            <section className="mt-8">
              <h2 className="border-b-2 border-navy-800 pb-2 text-lg font-bold text-navy-900">Keywords</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {p.keywords.map((k) => (
                  <li key={k}><Link href={`/publications?q=${encodeURIComponent(k)}`} className="rounded bg-paper px-2.5 py-1 text-xs text-ink ring-1 ring-line hover:ring-navy-700">{k}</Link></li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-8">
            <h2 className="border-b-2 border-navy-800 pb-2 text-lg font-bold text-navy-900">How to cite</h2>
            <div className="mt-3 rounded-md border border-line bg-paper p-4 text-sm leading-relaxed">{apaCitation(p, url)}</div>
            <div className="mt-2 flex gap-2"><CopyButton text={apaCitation(p, url)} label="Copy citation" /><CopyButton text={bibtex(p, url)} label="Copy BibTeX" /></div>
          </section>
        </article>

        <aside>
          <div className="rounded-lg border border-line">
            <h2 className="border-b border-line bg-paper px-4 py-3 font-sans text-sm font-semibold uppercase tracking-wide text-navy-900">Publication details</h2>
            <dl className="px-4 py-2">
              <Meta label="Article ID">{p.article_id}</Meta>
              {p.journal_name && <Meta label="Journal">{p.journal_name}</Meta>}
              {p.journal_issn && <Meta label="ISSN">{p.journal_issn}</Meta>}
              {p.volume && <Meta label="Volume">{p.volume}</Meta>}
              {p.issue && <Meta label="Issue">{p.issue}</Meta>}
              {date && <Meta label="Published">{date}</Meta>}
              {p.page_range && <Meta label="Pages">{p.page_range}</Meta>}
              {p.doi && <Meta label="DOI"><a className="font-mono text-xs text-navy-800 hover:underline" href={`https://doi.org/${p.doi}`} target="_blank" rel="noopener noreferrer">{p.doi}</a></Meta>}
              {p.department && <Meta label="Department">{p.department}</Meta>}
              {p.academic_year && <Meta label="Academic year">{p.academic_year}</Meta>}
              {p.guide_name && <Meta label="Guide">{p.guide_name}</Meta>}
            </dl>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-muted">
            This page is maintained by an independent research publication portal. The full text is hosted by the original publisher.
          </p>
        </aside>
      </div>
    </div>
  );
}
