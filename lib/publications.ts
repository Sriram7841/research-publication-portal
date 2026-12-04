// Publication persistence: IDs, slugs, publishing, merging, statistics and queries.
import { type Queryable, q, q1, pool } from "./db";
import { config } from "./config";
import { normalizeTitle, slugBase } from "./normalize";
import type { MappedRecord } from "./mapping";

export const PUBLIC_COLUMNS = `id, article_id, title, authors, department, academic_year, guide_name, affiliation,
  journal_name, journal_issn, volume, issue, publication_month, publication_year, page_range, abstract, keywords,
  doi, doi_url, original_pdf_url, article_slug, landing_page_path, published_at, updated_at`;

export type PublicPublication = {
  id: string;
  article_id: string;
  title: string;
  authors: { name: string; order: number }[];
  department: string | null;
  academic_year: string | null;
  guide_name: string | null;
  affiliation: string | null;
  journal_name: string | null;
  journal_issn: string | null;
  volume: string | null;
  issue: string | null;
  publication_month: string | null;
  publication_year: number | null;
  page_range: string | null;
  abstract: string | null;
  keywords: string[];
  doi: string | null;
  doi_url: string | null;
  original_pdf_url: string | null;
  article_slug: string;
  landing_page_path: string;
  published_at: string | null;
  updated_at: string;
};

export async function nextArticleId(db: Queryable) {
  const r = await q1<{ n: string }>("SELECT nextval('article_number_seq') AS n", [], db);
  const year = new Date().getFullYear();
  return `${config.articleIdPrefix}-${year}-${String(r!.n).padStart(5, "0")}`;
}

export async function createPublication(db: Queryable, rec: MappedRecord, status: "pending" | "published" = "pending") {
  const articleId = await nextArticleId(db);
  const row = await q1<{ id: string }>(
    `INSERT INTO publications (article_id, title, normalized_title, authors, department, academic_year, guide_name, affiliation,
       journal_name, journal_issn, volume, issue, publication_month, publication_year, page_range, abstract, keywords,
       doi, doi_url, original_pdf_url)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
    [
      articleId, rec.title, normalizeTitle(rec.title!), JSON.stringify(rec.authors), rec.department, rec.academicYear,
      rec.guideName, rec.affiliation, rec.journalName, rec.journalIssn, rec.volume, rec.issue, rec.publicationMonth,
      rec.publicationYear, rec.pageRange, rec.abstract, rec.keywords, rec.doi, rec.doiUrl, rec.originalPdfUrl,
    ],
    db
  );
  if (status === "published") await publishPublication(db, row!.id);
  return { id: row!.id, articleId };
}

/** Fill only EMPTY fields of an existing publication from an incoming record. Never overwrites. */
export async function fillMissing(db: Queryable, pubId: string, rec: Partial<MappedRecord>) {
  await db.query(
    `UPDATE publications SET
       authors = CASE WHEN jsonb_array_length(authors)=0 THEN $2::jsonb ELSE authors END,
       department = COALESCE(department, $3), academic_year = COALESCE(academic_year, $4),
       guide_name = COALESCE(guide_name, $5), affiliation = COALESCE(affiliation, $6),
       journal_name = COALESCE(journal_name, $7), journal_issn = COALESCE(journal_issn, $8),
       volume = COALESCE(volume, $9), issue = COALESCE(issue, $10), publication_month = COALESCE(publication_month, $11),
       publication_year = COALESCE(publication_year, $12), page_range = COALESCE(page_range, $13),
       abstract = COALESCE(abstract, $14),
       keywords = CASE WHEN cardinality(keywords)=0 THEN $15::text[] ELSE keywords END,
       doi = COALESCE(doi, CASE WHEN $16::text IS NOT NULL AND NOT EXISTS
                (SELECT 1 FROM publications p2 WHERE lower(p2.doi)=lower($16) AND p2.id<>$1 AND p2.publication_status<>'merged')
              THEN $16 END),
       doi_url = COALESCE(doi_url, $17), original_pdf_url = COALESCE(original_pdf_url, $18)
     WHERE id = $1`,
    [
      pubId, JSON.stringify(rec.authors || []), rec.department ?? null, rec.academicYear ?? null, rec.guideName ?? null,
      rec.affiliation ?? null, rec.journalName ?? null, rec.journalIssn ?? null, rec.volume ?? null, rec.issue ?? null,
      rec.publicationMonth ?? null, rec.publicationYear ?? null, rec.pageRange ?? null, rec.abstract ?? null,
      rec.keywords || [], rec.doi ?? null, rec.doiUrl ?? null, rec.originalPdfUrl ?? null,
    ]
  );
}

/** Publish: assigns the permanent slug on first publication (never changed afterwards). */
export async function publishPublication(db: Queryable, id: string) {
  const p = await q1<{ title: string; article_slug: string | null; publication_status: string }>(
    "SELECT title, article_slug, publication_status FROM publications WHERE id=$1 FOR UPDATE",
    [id],
    db
  );
  if (!p) throw new Error("Publication not found");
  if (p.publication_status === "merged") throw new Error("Merged publications cannot be published");
  let slug = p.article_slug;
  if (!slug) {
    const base = slugBase(p.title);
    const taken = new Set(
      (await q<{ article_slug: string }>(
        "SELECT article_slug FROM publications WHERE article_slug = $1 OR article_slug LIKE $2",
        [base, `${base}-%`],
        db
      )).map((r) => r.article_slug)
    );
    slug = base;
    for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  }
  await db.query(
    `UPDATE publications SET publication_status='published', article_slug=$2, landing_page_path=$3,
       published_at=COALESCE(published_at, now()) WHERE id=$1`,
    [id, slug, `/papers/${slug}`]
  );
  return slug;
}

export async function withdrawPublication(db: Queryable, id: string) {
  await db.query("UPDATE publications SET publication_status='withdrawn' WHERE id=$1 AND publication_status='published'", [id]);
}

/** Merge publication `fromId` into `intoId`. The old URL keeps working and redirects to the canonical page. */
export async function mergePublications(db: Queryable, fromId: string, intoId: string) {
  if (fromId === intoId) throw new Error("Cannot merge a publication into itself");
  const from = await q1("SELECT * FROM publications WHERE id=$1 FOR UPDATE", [fromId], db);
  const into = await q1("SELECT * FROM publications WHERE id=$1 FOR UPDATE", [intoId], db);
  if (!from || !into) throw new Error("Publication not found");
  if (into.publication_status === "merged") throw new Error("Target publication is itself merged");
  if (from.doi && into.doi && from.doi.toLowerCase() !== into.doi.toLowerCase())
    throw new Error("Publications have different DOIs and cannot be merged");
  await db.query("UPDATE publications SET publication_status='merged', merged_into_id=$2 WHERE id=$1", [fromId, intoId]);
  await db.query("UPDATE publications SET merged_into_id=$2 WHERE merged_into_id=$1", [fromId, intoId]);
  await db.query("UPDATE source_records SET publication_id=$2 WHERE publication_id=$1", [fromId, intoId]);
  await fillMissing(db, intoId, {
    authors: from.authors, department: from.department, academicYear: from.academic_year, guideName: from.guide_name,
    affiliation: from.affiliation, journalName: from.journal_name, journalIssn: from.journal_issn, volume: from.volume,
    issue: from.issue, publicationMonth: from.publication_month, publicationYear: from.publication_year,
    pageRange: from.page_range, abstract: from.abstract, keywords: from.keywords, doi: from.doi, doiUrl: from.doi_url,
    originalPdfUrl: from.original_pdf_url,
  });
  // A merged-away page that was public makes the canonical one public too (its URL now redirects there).
  if (from.publication_status === "published" && into.publication_status !== "published") await publishPublication(db, intoId);
}

// ------------------------------------------------------------------ statistics

export async function dashboardStats() {
  return q1(`SELECT
    (SELECT count(*) FROM upload_batches)::int AS uploaded_files,
    (SELECT count(*) FROM source_records)::int AS imported_records,
    (SELECT count(*) FROM publications WHERE publication_status <> 'merged')::int AS unique_publications,
    (SELECT count(*) FROM publications WHERE publication_status = 'published')::int AS published,
    (SELECT count(*) FROM publications WHERE publication_status = 'pending')::int AS pending,
    (SELECT count(*) FROM publications WHERE publication_status = 'withdrawn')::int AS withdrawn,
    (SELECT count(*) FROM source_records WHERE match_type IN ('doi_match','exact_match','merged','ignored','pending_review'))::int AS duplicate_records,
    (SELECT count(*) FROM duplicate_candidates WHERE status IN ('pending','review_later'))::int AS duplicates_to_review,
    (SELECT count(*) FROM source_records WHERE match_type='failed')::int AS failed_records,
    (SELECT count(DISTINCT department) FROM publications WHERE department IS NOT NULL AND publication_status<>'merged')::int AS departments,
    (SELECT count(DISTINCT academic_year) FROM publications WHERE academic_year IS NOT NULL AND publication_status<>'merged')::int AS academic_years,
    (SELECT count(DISTINCT journal_name) FROM publications WHERE journal_name IS NOT NULL AND publication_status<>'merged')::int AS journals,
    (SELECT count(*) FROM publications WHERE publication_status<>'merged' AND (doi IS NULL OR original_pdf_url IS NULL OR abstract IS NULL))::int AS missing_metadata`);
}

export async function publicStats() {
  return q1<{ publications: number; authors: number; departments: number; journals: number }>(`SELECT
    count(*)::int AS publications,
    (SELECT count(DISTINCT lower(a->>'name')) FROM public_publications pp, jsonb_array_elements(pp.authors) a)::int AS authors,
    count(DISTINCT department)::int AS departments,
    count(DISTINCT journal_name)::int AS journals
    FROM public_publications`);
}

// ------------------------------------------------------------------ public queries

export type PublicFilters = {
  q?: string;
  department?: string;
  academicYear?: string;
  publicationYear?: string;
  journal?: string;
  volume?: string;
  issue?: string;
  page?: number;
  pageSize?: number;
};

export async function publicSearch(f: PublicFilters) {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace("?", `$${params.length}`));
  };
  if (f.q && f.q.trim()) {
    params.push(`%${f.q.trim().replace(/[%_\\]/g, (m) => "\\" + m)}%`);
    const p = `$${params.length}`;
    where.push(`(title ILIKE ${p} OR doi ILIKE ${p} OR journal_name ILIKE ${p} OR department ILIKE ${p}
      OR article_id ILIKE ${p} OR EXISTS (SELECT 1 FROM jsonb_array_elements(authors) a WHERE a->>'name' ILIKE ${p})
      OR array_to_string(keywords, ' ') ILIKE ${p})`);
  }
  if (f.department) add("department = ?", f.department);
  if (f.academicYear) add("academic_year = ?", f.academicYear);
  if (f.publicationYear && /^\d{4}$/.test(f.publicationYear)) add("publication_year = ?", Number(f.publicationYear));
  if (f.journal) add("journal_name = ?", f.journal);
  if (f.volume) add("volume = ?", f.volume);
  if (f.issue) add("issue = ?", f.issue);
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const pageSize = Math.min(Math.max(f.pageSize || 20, 1), 100);
  const page = Math.max(f.page || 1, 1);
  const total = (await q1<{ n: number }>(`SELECT count(*)::int AS n FROM public_publications ${w}`, params))!.n;
  const rows = await q<PublicPublication>(
    `SELECT ${PUBLIC_COLUMNS} FROM public_publications ${w}
     ORDER BY published_at DESC NULLS LAST, article_id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    params
  );
  return { rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function publicFacets() {
  const [departments, academicYears, years, journals, volumes, issues] = await Promise.all([
    q<{ v: string; n: number }>("SELECT department v, count(*)::int n FROM public_publications WHERE department IS NOT NULL GROUP BY 1 ORDER BY 1"),
    q<{ v: string; n: number }>("SELECT academic_year v, count(*)::int n FROM public_publications WHERE academic_year IS NOT NULL GROUP BY 1 ORDER BY 1 DESC"),
    q<{ v: string; n: number }>("SELECT publication_year::text v, count(*)::int n FROM public_publications WHERE publication_year IS NOT NULL GROUP BY 1 ORDER BY 1 DESC"),
    q<{ v: string; n: number }>("SELECT journal_name v, count(*)::int n FROM public_publications WHERE journal_name IS NOT NULL GROUP BY 1 ORDER BY 1"),
    q<{ v: string; n: number }>("SELECT volume v, count(*)::int n FROM public_publications WHERE volume IS NOT NULL GROUP BY 1 ORDER BY 1"),
    q<{ v: string; n: number }>("SELECT issue v, count(*)::int n FROM public_publications WHERE issue IS NOT NULL GROUP BY 1 ORDER BY 1"),
  ]);
  return { departments, academicYears, years, journals, volumes, issues };
}

export async function publicBySlug(slug: string): Promise<{ pub?: PublicPublication; redirectTo?: string } | null> {
  const p = await q1<PublicPublication>(`SELECT ${PUBLIC_COLUMNS} FROM public_publications WHERE article_slug=$1`, [slug]);
  if (p) return { pub: p };
  // Merged pages redirect permanently to their canonical publication.
  const m = await q1<{ merged_into_id: string | null }>(
    "SELECT merged_into_id FROM publications WHERE article_slug=$1 AND publication_status='merged'",
    [slug]
  );
  if (m?.merged_into_id) {
    let target = m.merged_into_id;
    for (let i = 0; i < 5; i++) {
      const t = await q1<{ id: string; merged_into_id: string | null; article_slug: string | null; publication_status: string }>(
        "SELECT id, merged_into_id, article_slug, publication_status FROM publications WHERE id=$1",
        [target]
      );
      if (!t) break;
      if (t.publication_status === "merged" && t.merged_into_id) {
        target = t.merged_into_id;
        continue;
      }
      if (t.publication_status === "published" && t.article_slug) return { redirectTo: `/papers/${t.article_slug}` };
      break;
    }
  }
  return null;
}

export async function allPublicSlugs() {
  return q<{ article_slug: string; updated_at: string }>("SELECT article_slug, updated_at FROM public_publications");
}

export { pool };
