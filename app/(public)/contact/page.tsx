export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { config } from "@/lib/config";
export const metadata: Metadata = { title: "Contact", alternates: { canonical: "/contact" } };
export default function Page() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy-900">Contact</h1>
      <div className="mt-6 space-y-4 text-[15px] leading-relaxed">
        <p>For corrections to an article listing, missing DOIs or broken links, please contact the portal administrators.</p>
        {config.contactEmail ? (
          <p>E-mail: <a className="text-navy-800 underline" href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></p>
        ) : (
          <p className="text-muted">A contact address has not been configured yet (set CONTACT_EMAIL).</p>
        )}
        {config.institutionName && <p>{config.institutionName}</p>}
        <p className="text-sm text-muted">For questions about the journal itself, please contact the journal through its official website.</p>
      </div>
    </div>
  );
}
