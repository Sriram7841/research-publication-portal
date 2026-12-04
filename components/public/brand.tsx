import fs from "node:fs";
import path from "node:path";
import { config } from "@/lib/config";

/** Uses the uploaded journal logo when present (public/logo.png by default), otherwise a neutral placeholder. */
export function logoSrc() {
  const p = path.join(process.cwd(), "public", config.logoPath.replace(/^\/+/, ""));
  return fs.existsSync(p) ? config.logoPath : "/logo-placeholder.svg";
}

export function Logo({ className = "h-14" }: { className?: string }) {
  // height fixed, width auto + object-contain: the logo is never stretched or cropped
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={logoSrc()} alt={`${config.journalShortName} logo`} className={`${className} w-auto object-contain`} />;
}
