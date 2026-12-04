import type { PublicPublication } from "./publications";
import { authorNames } from "./utils";

function apaName(n: string) {
  const parts = n.replace(/\./g, ". ").split(/\s+/).filter(Boolean);
  if (parts.length < 2) return n;
  const last = parts[parts.length - 1];
  const initials = parts.slice(0, -1).map((p) => `${p[0].toUpperCase()}.`).join(" ");
  return `${last}, ${initials}`;
}

/** APA-style citation built only from metadata that exists — nothing is invented. */
export function apaCitation(p: PublicPublication, url: string) {
  const authors = authorNames(p.authors).map(apaName);
  const a = authors.length <= 1 ? authors.join("") : `${authors.slice(0, -1).join(", ")}, & ${authors[authors.length - 1]}`;
  const year = p.publication_year ? `(${p.publication_year})` : "(n.d.)";
  let s = `${a ? a + " " : ""}${year}. ${p.title}.`;
  if (p.journal_name) {
    s += ` ${p.journal_name}`;
    if (p.volume) s += `, ${p.volume}`;
    if (p.issue) s += `(${p.issue})`;
    if (p.page_range) s += `, ${p.page_range}`;
    s += ".";
  }
  s += p.doi ? ` https://doi.org/${p.doi}` : ` ${url}`;
  return s;
}

export function bibtex(p: PublicPublication, url: string) {
  const key = p.article_id.replace(/[^A-Za-z0-9]/g, "");
  const f: [string, string | number | null | undefined][] = [
    ["title", p.title], ["author", authorNames(p.authors).join(" and ")], ["journal", p.journal_name],
    ["volume", p.volume], ["number", p.issue], ["pages", p.page_range], ["year", p.publication_year],
    ["issn", p.journal_issn], ["doi", p.doi], ["url", url],
  ];
  const body = f.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => `  ${k} = {${String(v).replace(/[{}]/g, "")}}`);
  return `@article{${key},\n${body.join(",\n")}\n}`;
}
