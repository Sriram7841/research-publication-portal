export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { config } from "@/lib/config";
export const metadata: Metadata = { title: "About", alternates: { canonical: "/about" } };
export default function Page() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy-900">About this portal</h1>
      <div className="prose-academic mt-6 text-[15px]">
        <p>
          {config.siteName} is an independent research publication portal{config.institutionName ? ` maintained by ${config.institutionName}` : ""}.
          It brings together research papers from several departments and academic years into one searchable listing, with a
          permanent landing page for every article.
        </p>
        <p>
          This portal is <strong>not</strong> the official website of {config.journalName} (ISSN {config.journalIssn}) or of any other journal.
          Each article page links to the publication&apos;s DOI or Zenodo record and to the full paper hosted by the original publisher. Article
          metadata is shown exactly as recorded; where information such as an abstract or DOI is not available it is left blank rather than estimated.
        </p>
        <p>
          Personal information about students — such as hall-ticket numbers and e-mail addresses — is never published on this website.
        </p>
      </div>
    </div>
  );
}
