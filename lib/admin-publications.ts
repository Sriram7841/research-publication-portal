// Administrator-side publication queries and edits.
import { z } from "zod";
import { audit, q, q1, tx } from "./db";
import { extractDoi, isHttpUrl, normalizeTitle } from "./normalize";
import { mergePublications, publishPublication, withdrawPublication } from "./publications";

export async function adminListPublications(f: { q?: string; status?: string; department?: string; missing?: string; page?: number }) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (f.q?.trim()) {
    params.push(`%${f.q.trim().replace(/[%_\\]/g, (m) => "\\" + m)}%`);
    const p = `$${params.length}`;
    where.push(`(title ILIKE ${p} OR article_id ILIKE ${p} OR doi ILIKE ${p} OR authors::text ILIKE ${p} OR article_slug ILIKE ${p})`);
  }
  if (f.status && ["pending", "published", "withdrawn", "merged"].includes(f.status)) {
    params.push(f.status);
    where.push(`publication_status = $${params.length}`);
  } else where.push("publication_status <> 'merged'");
  if (f.department) {
    params.push(f.department);
    where.push(`department = $${params.length}`);
  }
  if (f.missing === "doi") where.push("doi IS NULL AND doi_url IS NULL");
  if (f.missing === "pdf") where.push("original_pdf_url IS NULL");
  if (f.missing === "abstract") where.push("abstract IS NULL");
  if (f.missing === "orphan") where.push("NOT EXISTS (SELECT 1 FROM source_records s WHERE s.publication_id = publications.id)");
  const w = `WHERE ${where.join(" AND ")}`;
  const page = Math.max(1, f.page || 1);
  const total = (await q1(`SELECT count(*)::int n FROM publications ${w}`, params)).n;
  const rows = await q(
    `SELECT id, article_id, title, authors, department, academic_year, journal_name, doi, doi_url, original_pdf_url, abstract IS NOT NULL AS has_abstract,
       publication_status, landing_page_path, updated_at,
       (SELECT count(*)::int FROM source_records s WHERE s.publication_id = publications.id) AS source_count
     FROM publications ${w} ORDER BY created_at DESC, article_id DESC LIMIT 50 OFFSET ${(page - 1) * 50}`,
    params
  );
  const departments = await q("SELECT DISTINCT department FROM publications WHERE department IS NOT NULL ORDER BY 1");
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / 50)), departments: departments.map((d: any) => d.department) };
}

export async function adminGetPublication(id: string) {
  const p = await q1("SELECT * FROM publications WHERE id=$1", [id]);
  if (!p) return null;
  const sources = await q(
    `SELECT s.id, s.sheet_name, s.row_number, s.match_type, s.original_paper_link, s.raw_data, s.private_data, s.created_at,
       b.id AS batch_id, b.original_file_name
     FROM source_records s JOIN upload_batches b ON b.id = s.upload_batch_id WHERE s.publication_id=$1 ORDER BY s.created_at`,
    [id]
  );
  const mergedFrom = await q("SELECT id, article_id, title, landing_page_path FROM publications WHERE merged_into_id=$1", [id]);
  const mergedInto = p.merged_into_id ? await q1("SELECT id, article_id, title FROM publications WHERE id=$1", [p.merged_into_id]) : null;
  return { publication: p, sources, mergedFrom, mergedInto };
}

const opt = z.string().trim().max(2000).nullable().optional().transform((v) => (v ? v : null));
export const PublicationPatch = z.object({
  title: z.string().trim().min(3).max(1000).optional(),
  authors: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
  department: opt,
  academic_year: opt,
  guide_name: opt,
  affiliation: opt,
  journal_name: opt,
  journal_issn: opt,
  volume: opt,
  issue: opt,
  publication_month: opt,
  publication_year: z.union([z.number().int().min(1900).max(2100), z.null()]).optional(),
  page_range: opt,
  abstract: z.string().trim().max(20000).nullable().optional().transform((v) => (v ? v : null)),
  keywords: z.array(z.string().trim().min(1).max(100)).max(40).optional(),
  doi: opt,
  doi_url: opt,
  original_pdf_url: opt,
});

export async function adminUpdatePublication(id: string, raw: unknown, adminId: number) {
  const parsed = PublicationPatch.parse(raw);
  // Only touch fields the caller actually sent: omitted fields must keep their current values.
  const sent = new Set(raw && typeof raw === "object" ? Object.keys(raw as object) : []);
  const patch = Object.fromEntries(Object.entries(parsed).filter(([k]) => sent.has(k))) as typeof parsed;
  const sets: string[] = [];
  const params: unknown[] = [id];
  const set = (col: string, v: unknown) => {
    params.push(v);
    sets.push(`${col} = $${params.length}`);
  };
  if (patch.doi !== undefined) {
    if (patch.doi) {
      const d = extractDoi(patch.doi);
      if (!d) throw new Error("DOI must look like 10.xxxx/xxxxx (or a doi.org link)");
      const clash = await q1("SELECT article_id FROM publications WHERE lower(doi)=lower($1) AND id<>$2 AND publication_status<>'merged'", [d, id]);
      if (clash) throw new Error(`DOI already used by ${clash.article_id}`);
      patch.doi = d;
    }
  }
  for (const k of ["doi_url", "original_pdf_url"] as const) {
    if (patch[k] && !isHttpUrl(patch[k])) throw new Error(`${k} must be an http(s) URL`);
  }
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (k === "authors") set("authors", JSON.stringify((v as string[]).map((name, i) => ({ name, order: i + 1 }))));
    else if (k === "title") {
      set("title", v);
      set("normalized_title", normalizeTitle(v as string));
    } else set(k, v);
  }
  if (!sets.length) return;
  await q(`UPDATE publications SET ${sets.join(", ")} WHERE id=$1`, params);
  await audit(adminId, "edit_publication", "publication", id, { fields: Object.keys(patch) });
}

export async function adminBulk(ids: string[], action: "publish" | "withdraw", adminId: number) {
  return tx(async (c) => {
    const out: { id: string; ok: boolean; error?: string; slug?: string }[] = [];
    for (const id of ids) {
      try {
        await c.query("SAVEPOINT s");
        if (action === "publish") out.push({ id, ok: true, slug: await publishPublication(c, id) });
        else {
          await withdrawPublication(c, id);
          out.push({ id, ok: true });
        }
        await c.query("RELEASE SAVEPOINT s");
      } catch (e: any) {
        await c.query("ROLLBACK TO SAVEPOINT s");
        out.push({ id, ok: false, error: e.message });
      }
    }
    await audit(adminId, `bulk_${action}`, "publication", null, { count: ids.length }, c);
    return out;
  });
}

export async function adminMerge(fromId: string, intoId: string, adminId: number) {
  return tx(async (c) => {
    await mergePublications(c, fromId, intoId);
    await audit(adminId, "merge_publications", "publication", fromId, { intoId }, c);
  });
}
