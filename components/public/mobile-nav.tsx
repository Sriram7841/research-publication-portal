"use client";
import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";

export function MobileNav({ items }: { items: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ml-auto md:hidden">
      <button aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)} className="rounded-md p-2 text-navy-900 hover:bg-paper">
        {open ? <X className="size-6" /> : <Menu className="size-6" />}
      </button>
      {open && (
        <nav className="absolute left-0 right-0 z-20 mt-4 border-y border-line bg-white shadow-sm">
          {items.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="block border-b border-line px-5 py-3 text-sm font-medium text-navy-900">
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
