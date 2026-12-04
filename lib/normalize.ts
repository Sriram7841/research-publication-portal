// Pure helpers: title normalisation, slugs, DOI/link classification, similarity.

export function clean(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s === "" ? null : s;
}

export function normalizeTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const SLUG_STOPWORDS = new Set([
  "a", "an", "the", "of", "and", "or", "for", "in", "on", "with", "using", "based", "by", "to", "via",
  "at", "from", "into", "its", "is", "are", "as", "towards", "toward", "approach", "novel", "study",
]);

export function slugBase(title: string, maxWords = 7): string {
  const words = normalizeTitle(title).split(" ").filter(Boolean);
  let kept = words.filter((w) => !SLUG_STOPWORDS.has(w));
  if (kept.length === 0) kept = words;
  let slug = kept.slice(0, maxWords).join("-");
  if (slug.length > 80) slug = slug.slice(0, 80).replace(/-[^-]*$/, "");
  return slug || "article";
}

const DOI_RE = /\b(10\.\d{4,9}\/[^\s"'<>]+)/i;

/** Extract a DOI identifier ("10.xxxx/...") from a DOI string or doi.org URL. Never invents one. */
export function extractDoi(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = decodeURIComponentSafe(v.trim());
  const m = s.match(DOI_RE);
  if (!m) return null;
  return m[1].replace(/[.,;)\]]+$/, "");
}

function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function isHttpUrl(v: string | null | undefined): boolean {
  if (!v) return false;
  try {
    const u = new URL(v.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export type LinkKind = "doi" | "record" | "pdf" | "invalid";

/**
 * Classify a link so DOI/Zenodo record links never end up behind the "View PDF" button.
 *  - doi.org / dx.doi.org URLs  -> doi
 *  - zenodo record landing pages -> record (shown behind the DOI / Zenodo button)
 *  - everything else http(s)    -> pdf (original publisher-hosted paper link)
 */
export function classifyLink(v: string | null | undefined): LinkKind {
  if (!isHttpUrl(v)) return "invalid";
  const u = new URL(v!.trim());
  const host = u.hostname.toLowerCase();
  if (host === "doi.org" || host === "dx.doi.org" || host.endsWith(".doi.org")) return "doi";
  if (host.endsWith("zenodo.org") && /^\/(records?|doi)\/[^/]+\/?$/.test(u.pathname)) return "record";
  return "pdf";
}

export function doiToUrl(doi: string) {
  return `https://doi.org/${doi}`;
}

// ---------- similarity ----------
function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const t = s.replace(/ /g, "");
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    m.set(g, (m.get(g) || 0) + 1);
  }
  return m;
}

/** Sørensen–Dice coefficient on character bigrams of normalised titles (0..1). */
export function titleSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  let total = 0;
  for (const v of A.values()) total += v;
  for (const v of B.values()) total += v;
  for (const [g, c] of A) inter += Math.min(c, B.get(g) || 0);
  return total === 0 ? 0 : (2 * inter) / total;
}

export function normalizeName(n: string) {
  return n.toLowerCase().replace(/[^a-z]/g, "");
}

export function authorOverlap(a: string[], b: string[]): number {
  const A = new Set(a.map(normalizeName).filter(Boolean));
  const B = new Set(b.map(normalizeName).filter(Boolean));
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / Math.min(A.size, B.size);
}

export function guessFromFileName(name: string): { department?: string; academicYearLabel?: string } {
  const base = name.replace(/\.[^.]+$/, "");
  const parts = base.split(/[_\-\s]+/);
  const out: { department?: string; academicYearLabel?: string } = {};
  if (parts[0] && /^[A-Za-z&]{2,10}$/.test(parts[0])) out.department = parts[0].toUpperCase();
  const y = base.match(/\b(I{1,3}|IV)[_\s-]*Year\b/i);
  if (y) out.academicYearLabel = `${y[1].toUpperCase()} Year`;
  return out;
}
