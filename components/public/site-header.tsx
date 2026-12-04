import Link from "next/link";
import { config } from "@/lib/config";
import { Logo } from "./brand";
import { MobileNav } from "./mobile-nav";

export const NAV = [
  { href: "/", label: "Home" },
  { href: "/publications", label: "Publications" },
  { href: "/archives", label: "Archives" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export function SiteHeader() {
  return (
    <header className="border-b border-line bg-white">
      <div className="bg-navy-900 text-[11px] text-navy-100">
        <div className="mx-auto max-w-6xl px-4 py-1.5">
          Independent research publication portal — not the official website of the journal.
        </div>
      </div>
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-4">
        <Link href="/" className="flex min-w-0 items-center gap-4">
          <Logo className="h-12 sm:h-16" />
          <div className="min-w-0">
            <p className="font-serif text-sm font-bold uppercase leading-snug text-navy-900 sm:text-base">{config.journalName}</p>
            <p className="mt-0.5 text-xs text-muted">ISSN: {config.journalIssn}</p>
          </div>
        </Link>
        <MobileNav items={NAV} />
      </div>
      <nav aria-label="Main" className="hidden border-t border-line bg-navy-800 md:block">
        <ul className="mx-auto flex max-w-6xl px-4">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link href={n.href} className="block px-4 py-2.5 text-sm font-medium text-white hover:bg-navy-900">
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
