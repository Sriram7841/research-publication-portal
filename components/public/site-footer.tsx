import Link from "next/link";
import { config } from "@/lib/config";
export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-line bg-navy-950 text-navy-100">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm md:grid-cols-3">
        <div>
          <p className="font-serif text-base font-semibold text-white">{config.siteName}</p>
          <p className="mt-2 leading-relaxed text-navy-100/80">
            An independent portal listing research publications and linking to their DOI records and original publisher-hosted papers.
            It is not the official website of the journal ({config.journalShortName}).
          </p>
        </div>
        <div>
          <p className="font-semibold text-white">Browse</p>
          <ul className="mt-2 space-y-1.5">
            <li><Link className="hover:underline" href="/publications">All publications</Link></li>
            <li><Link className="hover:underline" href="/departments">By department</Link></li>
            <li><Link className="hover:underline" href="/academic-years">By academic year</Link></li>
            <li><Link className="hover:underline" href="/archives">Archives</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-white">Portal</p>
          <ul className="mt-2 space-y-1.5">
            <li><Link className="hover:underline" href="/about">About</Link></li>
            <li><Link className="hover:underline" href="/contact">Contact</Link></li>
            <li><Link className="hover:underline" href="/sitemap.xml">Sitemap</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-navy-100/70">
        © {new Date().getFullYear()} {config.siteName}. Article content and PDFs remain with their respective publishers and authors.
      </div>
    </footer>
  );
}
