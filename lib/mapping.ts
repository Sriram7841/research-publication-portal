// Column-mapping system: maps worksheet headers to publication fields.
import { clean, classifyLink, doiToUrl, extractDoi, isHttpUrl, normalizeTitle } from "./normalize";

export type FieldKey = string; // e.g. "title", "author:1", "authorId:2", "authorEmail:3", "ignore"

export const SCALAR_FIELDS: { key: string; label: string; private?: boolean }[] = [
  { key: "title", label: "Paper title" },
  { key: "batchNo", label: "Batch number" },
  { key: "department", label: "Department" },
  { key: "academicYear", label: "Academic year" },
  { key: "guideName", label: "Guide name" },
  { key: "guideEmail", label: "Guide e-mail (private)", private: true },
  { key: "originalPaperUrl", label: "Paper / PDF link" },
  { key: "doi", label: "DOI / Zenodo link" },
  { key: "journalName", label: "Journal name" },
  { key: "journalIssn", label: "Journal ISSN" },
  { key: "volume", label: "Volume" },
  { key: "issue", label: "Issue" },
  { key: "publicationMonth", label: "Publication month" },
  { key: "publicationYear", label: "Publication year" },
  { key: "pageRange", label: "Pages" },
  { key: "abstract", label: "Abstract" },
  { key: "keywords", label: "Keywords" },
  { key: "affiliation", label: "Institution / affiliation" },
];

export const MAX_AUTHORS = 10;

export function allFieldOptions() {
  const opts: { key: string; label: string }[] = [{ key: "ignore", label: "— Ignore column —" }];
  opts.push(...SCALAR_FIELDS);
  for (let i = 1; i <= MAX_AUTHORS; i++) {
    opts.push({ key: `author:${i}`, label: `Author ${i} name` });
    opts.push({ key: `authorId:${i}`, label: `Author ${i} ID / HT No (private)` });
    opts.push({ key: `authorEmail:${i}`, label: `Author ${i} e-mail (private)` });
  }
  return opts;
}

export function normHeader(h: string) {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Exact aliases (normalised). Order matters only for readability.
const ALIASES: Record<string, string[]> = {
  title: ["projectname", "papertitle", "researchtitle", "title", "projecttitle", "papername", "titleofthepaper", "titleoftheproject", "nameoftheproject", "articletitle"],
  batchNo: ["batchno", "batch", "batchnumber", "teamno", "groupno"],
  department: ["department", "departmentname", "dept", "branch", "deptname"],
  academicYear: ["academicyear", "year", "ay", "batchyear", "acadyear"],
  guideName: ["guidename", "projectguide", "guide", "supervisor", "facultymentor", "mentor", "internalguide"],
  guideEmail: ["guideemail", "guidemail", "guideemailid", "supervisoremail"],
  originalPaperUrl: ["paperlink", "pdflink", "publicationlink", "link", "paperurl", "pdfurl", "pdf", "weblink", "url", "fullpaper"],
  doi: ["doi", "doilink", "doiurl", "zenodo", "zenodolink", "zenodourl", "doinumber"],
  journalName: ["journal", "journalname", "publishedin", "publication", "publisher"],
  journalIssn: ["issn", "journalissn"],
  volume: ["volume", "vol", "volumeno"],
  issue: ["issue", "issueno"],
  publicationMonth: ["month", "publicationmonth", "publishedmonth"],
  publicationYear: ["publicationyear", "publishedyear", "yearofpublication"],
  pageRange: ["pages", "pageno", "pagenumbers", "pagerange", "pagenos"],
  abstract: ["abstract", "summary"],
  keywords: ["keywords", "keyword", "indexterms", "tags"],
  affiliation: ["college", "institution", "affiliation", "institute", "university"],
};

const AUTHOR_RE = /^(author|student|studentname|name|member|teammember|authorname)(\d{1,2})$/;
const AUTHOR_ID_RE = /^(htno|hallticketno|hallticket|htnumber|rollno|rollnumber|regno|registrationno|studentid|id)(\d{1,2})$/;
const AUTHOR_EMAIL_RE = /^(mail|email|emailid|mailid|studentemail|studentmail)(\d{1,2})$/;

export type ColumnSuggestion = { field: FieldKey; confidence: "high" | "low" | "none" };

export function suggestField(header: string, learned: Record<string, string> = {}): ColumnSuggestion {
  const n = normHeader(header);
  if (!n || /^column[a-z]+$/.test(n)) return { field: "ignore", confidence: "none" };
  if (learned[n]) return { field: learned[n], confidence: "high" };
  for (const [field, list] of Object.entries(ALIASES)) if (list.includes(n)) return { field, confidence: "high" };
  let m = n.match(AUTHOR_RE);
  if (m && +m[2] >= 1 && +m[2] <= MAX_AUTHORS) return { field: `author:${+m[2]}`, confidence: "high" };
  m = n.match(AUTHOR_ID_RE);
  if (m && +m[2] >= 1 && +m[2] <= MAX_AUTHORS) return { field: `authorId:${+m[2]}`, confidence: "high" };
  m = n.match(AUTHOR_EMAIL_RE);
  if (m && +m[2] >= 1 && +m[2] <= MAX_AUTHORS) return { field: `authorEmail:${+m[2]}`, confidence: "high" };
  if (/^s?(no|sno|slno|serialno|sl)$/.test(n)) return { field: "ignore", confidence: "high" };
  // fuzzy (uncertain) guesses — flagged for administrator confirmation
  if (n.includes("title") || (n.includes("project") && n.includes("name"))) return { field: "title", confidence: "low" };
  if (n.includes("doi") || n.includes("zenodo")) return { field: "doi", confidence: "low" };
  if (n.includes("link") || n.includes("url")) return { field: "originalPaperUrl", confidence: "low" };
  if (n.includes("guide") || n.includes("mentor")) return { field: n.includes("mail") ? "guideEmail" : "guideName", confidence: "low" };
  if (n.includes("dept") || n.includes("department")) return { field: "department", confidence: "low" };
  if (n.includes("year")) return { field: "academicYear", confidence: "low" };
  return { field: "ignore", confidence: "none" };
}

export type SheetMeta = { name: string; headerRow: number | null; headers: string[]; rowCount: number };
export type SheetMapping = Record<string, FieldKey>; // colIndex -> field
export type WorkbookMapping = Record<string, { include: boolean; columns: SheetMapping }>;

export function suggestWorkbookMapping(sheets: SheetMeta[], learned: Record<string, string>) {
  const mapping: WorkbookMapping = {};
  const confidence: Record<string, Record<string, ColumnSuggestion["confidence"]>> = {};
  for (const s of sheets) {
    const cols: SheetMapping = {};
    const conf: Record<string, ColumnSuggestion["confidence"]> = {};
    const used = new Set<string>();
    s.headers.forEach((h, i) => {
      const sug = suggestField(h, learned);
      // a field may be mapped only once per sheet; later duplicates are ignored
      if (sug.field !== "ignore" && used.has(sug.field)) {
        cols[i] = "ignore";
        conf[i] = "low";
        return;
      }
      if (sug.field !== "ignore") used.add(sug.field);
      cols[i] = sug.field;
      conf[i] = sug.confidence;
    });
    mapping[s.name] = { include: used.has("title") && s.rowCount > 0, columns: cols };
    confidence[s.name] = conf;
  }
  return { mapping, confidence };
}

export type BatchDefaults = {
  department?: string;
  academicYear?: string;
  journalName?: string;
  journalIssn?: string;
  affiliation?: string;
};

export type MappedRecord = {
  title: string | null;
  normalizedTitle: string | null;
  authors: { name: string; order: number }[];
  batchNo: string | null;
  department: string | null;
  academicYear: string | null;
  guideName: string | null;
  affiliation: string | null;
  journalName: string | null;
  journalIssn: string | null;
  volume: string | null;
  issue: string | null;
  publicationMonth: string | null;
  publicationYear: number | null;
  pageRange: string | null;
  abstract: string | null;
  keywords: string[];
  originalPaperLink: string | null; // exactly as written in the file (hyperlink target preferred)
  originalPdfUrl: string | null;
  doi: string | null;
  doiUrl: string | null;
};

export type PrivateData = {
  authorIds: { order: number; value: string }[];
  authorEmails: { order: number; value: string }[];
  guideEmail: string | null;
};

export type ParsedRow = { row: number; cells: (string | null)[]; links: Record<string, string> };

export function applyMapping(
  row: ParsedRow,
  columns: SheetMapping,
  defaults: BatchDefaults
): { record: MappedRecord; priv: PrivateData; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const scalar: Record<string, string | null> = {};
  const authors: Record<number, string> = {};
  const priv: PrivateData = { authorIds: [], authorEmails: [], guideEmail: null };
  const rawLinkFor: Record<string, string | null> = {};

  for (const [idxStr, field] of Object.entries(columns)) {
    if (!field || field === "ignore") continue;
    const idx = Number(idxStr);
    const text = clean(row.cells[idx]);
    const link = row.links?.[idxStr] ?? null;
    if (field.startsWith("author:")) {
      if (text) authors[Number(field.split(":")[1])] = text;
    } else if (field.startsWith("authorId:")) {
      if (text) priv.authorIds.push({ order: Number(field.split(":")[1]), value: text });
    } else if (field.startsWith("authorEmail:")) {
      if (text) priv.authorEmails.push({ order: Number(field.split(":")[1]), value: text });
    } else if (field === "guideEmail") {
      priv.guideEmail = text;
    } else {
      scalar[field] = text;
      if (field === "originalPaperUrl" || field === "doi") rawLinkFor[field] = link ? link.trim() : text;
    }
  }

  const title = scalar.title ?? null;
  if (!title) errors.push("Missing paper title");

  // Links: hyperlink target wins over display text ("View Paper")
  const paperLink = rawLinkFor.originalPaperUrl ?? null;
  const doiField = rawLinkFor.doi ?? null;
  let doi: string | null = null;
  let doiUrl: string | null = null;
  let pdf: string | null = null;

  if (doiField) {
    const kind = classifyLink(doiField);
    const d = extractDoi(doiField);
    if (d) {
      doi = d;
      doiUrl = kind === "doi" ? doiField : doiToUrl(d);
    } else if (kind === "record") {
      doiUrl = doiField;
    } else if (kind === "pdf") {
      warnings.push("DOI column contains a non-DOI link; stored as DOI/record link for review");
      doiUrl = doiField;
    } else {
      warnings.push(`DOI value not recognised: "${doiField}"`);
    }
  }
  if (paperLink) {
    const kind = classifyLink(paperLink);
    if (kind === "pdf") pdf = paperLink;
    else if (kind === "doi") {
      const d = extractDoi(paperLink);
      if (d && !doi) {
        doi = d;
        doiUrl = paperLink;
      }
      warnings.push("Paper link is a DOI link; PDF link marked as missing");
    } else if (kind === "record") {
      if (!doiUrl) doiUrl = paperLink;
      warnings.push("Paper link is a Zenodo record page; PDF link marked as missing");
    } else {
      warnings.push(`Paper link is not a valid http(s) URL: "${paperLink}"`);
    }
  } else if (title) {
    warnings.push("No paper link");
  }

  const authorList = Object.entries(authors)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([, name], i) => ({ name, order: i + 1 }));
  if (title && authorList.length === 0) warnings.push("No authors");

  let pubYear: number | null = null;
  if (scalar.publicationYear) {
    const y = scalar.publicationYear.match(/\b(19|20)\d{2}\b/);
    if (y) pubYear = Number(y[0]);
    else warnings.push(`Publication year not recognised: "${scalar.publicationYear}"`);
  }

  if (doiUrl && !isHttpUrl(doiUrl)) doiUrl = null;

  const record: MappedRecord = {
    title,
    normalizedTitle: title ? normalizeTitle(title) : null,
    authors: authorList,
    batchNo: scalar.batchNo ?? null,
    department: scalar.department ?? clean(defaults.department) ?? null,
    academicYear: scalar.academicYear ?? clean(defaults.academicYear) ?? null,
    guideName: scalar.guideName ?? null,
    affiliation: scalar.affiliation ?? clean(defaults.affiliation) ?? null,
    journalName: scalar.journalName ?? clean(defaults.journalName) ?? null,
    journalIssn: scalar.journalIssn ?? clean(defaults.journalIssn) ?? null,
    volume: scalar.volume ?? null,
    issue: scalar.issue ?? null,
    publicationMonth: scalar.publicationMonth ?? null,
    publicationYear: pubYear,
    pageRange: scalar.pageRange ?? null,
    abstract: scalar.abstract ?? null,
    keywords: scalar.keywords ? scalar.keywords.split(/[;,]/).map((k) => k.trim()).filter(Boolean) : [],
    originalPaperLink: paperLink,
    originalPdfUrl: pdf,
    doi,
    doiUrl,
  };
  return { record, priv, errors, warnings };
}

/** Raw row keyed by header — kept privately for traceability and exports. */
export function rawRowObject(headers: string[], row: ParsedRow) {
  const o: Record<string, string | null> = {};
  headers.forEach((h, i) => (o[h] = row.cells[i] ?? null));
  if (row.links && Object.keys(row.links).length) {
    o["__hyperlinks"] = JSON.stringify(Object.fromEntries(Object.entries(row.links).map(([i, u]) => [headers[+i] ?? i, u])));
  }
  return o;
}
