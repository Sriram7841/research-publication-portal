"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BarChart3, Copy, Download, ExternalLink, FileSpreadsheet, FileText, History, LogOut, Menu, Upload } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/admin", label: "Dashboard", icon: BarChart3 },
  { href: "/admin/upload", label: "Bulk Excel Upload", icon: Upload },
  { href: "/admin/uploads", label: "Upload History", icon: History },
  { href: "/admin/duplicates", label: "Duplicate Review", icon: Copy },
  { href: "/admin/publications", label: "Publications", icon: FileText },
  { href: "/admin/exports", label: "Excel Exports", icon: Download },
  { href: "/admin/reports", label: "Import Reports", icon: FileSpreadsheet },
];

export function AdminNav({ email }: { email: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href) && !(href === "/admin/upload" && path.startsWith("/admin/uploads")));
  return (
    <aside className="border-b border-line bg-navy-950 text-navy-100 md:min-h-screen md:w-60 md:shrink-0 md:border-b-0">
      <div className="flex items-center justify-between px-4 py-4">
        <Link href="/admin" className="font-serif text-base font-semibold text-white">Publication Admin</Link>
        <button className="md:hidden" aria-label="Toggle menu" onClick={() => setOpen(!open)}><Menu className="size-5" /></button>
      </div>
      <nav className={cn("px-2 pb-4 md:block", open ? "block" : "hidden")}>
        {ITEMS.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} onClick={() => setOpen(false)}
            className={cn("mb-0.5 flex items-center gap-2.5 rounded-md px-3 py-2 text-sm", active(href) ? "bg-navy-800 text-white" : "hover:bg-white/5")}>
            <Icon className="size-4" />{label}
          </Link>
        ))}
        <div className="mt-6 border-t border-white/10 px-3 pt-4 text-xs">
          <p className="truncate text-navy-100/70">{email}</p>
          <a href="/" target="_blank" className="mt-3 flex items-center gap-2 hover:text-white"><ExternalLink className="size-3.5" />View public site</a>
          <button className="mt-2 flex items-center gap-2 hover:text-white"
            onClick={async () => { await fetch("/api/admin/auth/logout", { method: "POST" }); window.location.href = "/admin/login"; }}>
            <LogOut className="size-3.5" />Sign out
          </button>
        </div>
      </nav>
    </aside>
  );
}
