// Multi-Excel import pipeline: upload -> inspect -> map -> preview -> import (with duplicate detection).
import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { audit, q, q1, tx, type Queryable } from "./db";
import { inspectFile, validateUpload, type InspectResult } from "./excel";
import {
  applyMapping, rawRowObject, suggestWorkbookMapping, type BatchDefaults, type MappedRecord, type ParsedRow,
  type PrivateData, type SheetMeta, type WorkbookMapping,
} from "./mapping";
import { authorOverlap, guessFromFileName, titleSimilarity } from "./normalize";
import { createPublication, fillMissing } from "./publications";

// ------------------------------------------------------------------ upload + inspect

export async function learnedAliases(db: Queryable = undefined as any) {
  const rows = await q<{ alias: string; field_key: string }>("SELECT alias, field_key FROM column_aliases", [], db);
  return Object.fromEntries(rows.map((r) => [r.alias, r.field_key]));
}

function sheetMetas(ins: InspectResult): SheetMeta[] {
  return ins.sheets.map((s) => ({ name: s.name, headerRow: s.headerRow, headers: s.headers, rowCount: s.rowCount }));
}

export async function createBatchFromUpload(fileName: string, data: Buffer, adminId: number) {
  const safeName = fileName.replace(/[\\/]/g, "_").slice(0, 200);
  let ext: string;
  try {
    ext = validateUpload(safeName, data).ext;
  } catch (e: any) {
    return { fileName: safeName, ok: false as const, error: e.message };
  }
  const sha = crypto.createHash("sha256").update(data).digest("hex");
  const previous = await q1<{ id: string; upload_date: string }>(
    "SELECT id, upload_date FROM upload_batches WHERE file_sha256=$1 ORDER BY upload_date DESC LIMIT 1",
    [sha]
  );
  let ins: InspectResult | null = null;
  let error: string | null = null;
  try {
    ins = await inspectFile(data, ext);
    if (!ins.sheets.some((s) => s.rowCount > 0)) error = "No data rows found in any worksheet";
  } catch (e: any) {
    error = e.message;
  }
  const guess = guessFromFileName(safeName);
  const defaults: BatchDefaults = { department: guess.department };
  let mapping: WorkbookMapping | null = null;
  let confidence = null;
  if (ins) {
    const s = suggestWorkbookMapping(sheetMetas(ins), await learnedAliases());
    mapping = s.mapping;
    confidence = s.confidence;
  }
  const meta = ins ? { sheets: sheetMetas(ins), warnings: ins.warnings, confidence, fileType: ins.fileType } : null;
  const total = ins ? ins.sheets.reduce((a, s) => a + s.rowCount, 0) : 0;
  const row = await q1<{ id: string }>(
    `INSERT INTO upload_batches (original_file_name, file_ext, file_size, file_sha256, file_data, uploaded_by,
       import_status, workbook_meta, parsed_rows, column_mapping, batch_defaults, total_records, error_message)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [
      safeName, ext, data.length, sha, data, adminId, error ? "failed" : "inspected",
      meta ? JSON.stringify(meta) : null,
      ins ? JSON.stringify(ins.sheets.map((s) => ({ name: s.name, rows: s.rows }))) : null,
      mapping ? JSON.stringify(mapping) : null, JSON.stringify(defaults), total, error,
    ]
  );
  await audit(adminId, "upload", "upload_batch", row!.id, { fileName: safeName, error });
  return {
    fileName: safeName,
    ok: !error,
    id: row!.id,
    error,
    sheets: meta?.sheets.length ?? 0,
    records: total,
    previouslyUploaded: previous ? previous.upload_date : null,
  };
}

// ------------------------------------------------------------------ batch access

export type BatchRow = {
  id: string;
  original_file_name: string;
  file_ext: string;
  file_size: number;
  upload_date: string;
  import_status: string;
  workbook_meta: { sheets: SheetMeta[]; warnings: string[]; confidence: any; fileType: string } | null;
  parsed_rows: { name: string; rows: ParsedRow[] }[] | null;
  column_mapping: WorkbookMapping | null;
  batch_defaults: BatchDefaults;
  total_records: number;
  imported_records: number;
  linked_records: number;
  duplicate_records: number;
  failed_records: number;
  error_message: string | null;
  imported_at: string | null;
};

export async function getBatch(id: string, db?: Queryable): Promise<BatchRow | null> {
  return q1<BatchRow>(
    `SELECT id, original_file_name, file_ext, file_size, upload_date, import_status, workbook_meta, parsed_rows, column_mapping,
       batch_defaults, total_records, imported_records, linked_records, duplicate_records, failed_records, error_message, imported_at
     FROM upload_batches WHERE id=$1`,
    [id],
    db
  );
}

export async function saveMapping(id: string, mapping: WorkbookMapping, defaults: BatchDefaults, remember: boolean, adminId: number) {
  const b = await getBatch(id);
  if (!b || !b.workbook_meta) throw new Error("Upload not found or not inspected");
  // validate: only known sheets/columns
  const clean: WorkbookMapping = {};
  for (const s of b.workbook_meta.sheets) {
    const m = mapping[s.name];
    if (!m) continue;
    const cols: Record<string, string> = {};
    const used = new Set<string>();
    for (const [k, v] of Object.entries(m.columns || {})) {
      const i = Number(k);
      if (!Number.isInteger(i) || i < 0 || i >= s.headers.length) continue;
      if (typeof v !== "string" || !/^(ignore|[a-zA-Z]+(:\d{1,2})?)$/.test(v)) continue;
      if (v !== "ignore" && used.has(v)) throw new Error(`Field "${v}" is mapped twice in sheet "${s.name}"`);
      used.add(v);
      cols[k] = v;
    }
    if (m.include && !used.has("title")) throw new Error(`Sheet "${s.name}" is included but has no title column mapped`);
    clean[s.name] = { include: !!m.include, columns: cols };
  }
  const d: BatchDefaults = {};
  for (const k of ["department", "academicYear", "journalName", "journalIssn", "affiliation"] as const) {
    const v = defaults?.[k];
    if (typeof v === "string" && v.trim()) d[k] = v.trim().slice(0, 300);
  }
  await q("UPDATE upload_batches SET column_mapping=$2, batch_defaults=$3 WHERE id=$1", [id, JSON.stringify(clean), JSON.stringify(d)]);
  if (remember) {
    for (const s of b.workbook_meta.sheets) {
      for (const [k, v] of Object.entries(clean[s.name]?.columns || {})) {
        if (v === "ignore") continue;
        const alias = s.headers[Number(k)].toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!alias || /^column[a-z]+$/.test(alias)) continue;
        await q(
          "INSERT INTO column_aliases(alias, field_key) VALUES ($1,$2) ON CONFLICT (alias) DO UPDATE SET field_key=EXCLUDED.field_key",
          [alias, v]
        );
      }
    }
  }
  await audit(adminId, "save_mapping", "upload_batch", id, { remember });
}

type BuiltRow = {
  sheet: string;
  row: number;
  raw: Record<string, string | null>;
  record: MappedRecord;
  priv: PrivateData;
  errors: string[];
  warnings: string[];
};

export function buildRows(b: BatchRow): BuiltRow[] {
  if (!b.workbook_meta || !b.parsed_rows || !b.column_mapping) return [];
  const out: BuiltRow[] = [];
  for (const s of b.workbook_meta.sheets) {
    const m = b.column_mapping[s.name];
    if (!m?.include) continue;
    const rows = b.parsed_rows.find((p) => p.name === s.name)?.rows || [];
    for (const r of rows) {
      const { record, priv, errors, warnings } = applyMapping(r, m.columns, b.batch_defaults || {});
      out.push({ sheet: s.name, row: r.row, raw: rawRowObject(s.headers, r), record, priv, errors, warnings });
    }
  }
  return out;
}

// ------------------------------------------------------------------ duplicate matching

type IndexedPub = {
  id: string;
  article_id: string;
  title: string;
  normalized_title: string;
  alt_titles: string[]; // normalised titles as they appeared in source rows (survive admin title edits)
  doi: string | null;
  original_pdf_url: string | null;
  authors: string[];
  journal_name: string | null;
  volume: string | null;
  issue: string | null;
  publication_year: number | null;
  publication_status: string;
  article_slug: string | null;
};

export async function loadIndex(db?: Queryable): Promise<IndexedPub[]> {
  const rows = await q(
    `SELECT id, article_id, title, normalized_title, doi, original_pdf_url, authors, journal_name, volume, issue,
       publication_year, publication_status, article_slug,
       ARRAY(SELECT DISTINCT s.mapped_data->>'normalizedTitle' FROM source_records s
             WHERE s.publication_id = publications.id AND s.mapped_data->>'normalizedTitle' IS NOT NULL) AS alt_titles
     FROM publications WHERE publication_status <> 'merged'`,
    [],
    db
  );
  return rows.map((r: any) => ({ ...r, authors: (r.authors || []).map((a: any) => a.name) }));
}

export type MatchResult =
  | { kind: "doi_match" | "exact_match"; pub: IndexedPub; reasons: string[] }
  | { kind: "candidates"; candidates: { pub: IndexedPub; score: number; reasons: string[] }[] }
  | { kind: "new" };

export function matchRecord(rec: MappedRecord, index: IndexedPub[]): MatchResult {
  const names = rec.authors.map((a) => a.name);
  // 1. DOI — strong identifier
  if (rec.doi) {
    const d = rec.doi.toLowerCase();
    const hit = index.find((p) => p.doi && p.doi.toLowerCase() === d);
    if (hit) return { kind: "doi_match", pub: hit, reasons: [`Same DOI (${rec.doi})`] };
  }
  const nt = rec.normalizedTitle || "";
  const candidates: { pub: IndexedPub; score: number; reasons: string[] }[] = [];
  for (const p of index) {
    // Different DOIs on both sides => different publications, whatever the title.
    if (rec.doi && p.doi && rec.doi.toLowerCase() !== p.doi.toLowerCase()) continue;
    const reasons: string[] = [];
    const sim = Math.max(titleSimilarity(nt, p.normalized_title), ...(p.alt_titles || []).map((t) => titleSimilarity(nt, t)));
    const samePdf = !!rec.originalPdfUrl && !!p.original_pdf_url && rec.originalPdfUrl === p.original_pdf_url;
    const overlap = authorOverlap(names, p.authors);
    const sameAuthorSet =
      names.length > 0 && names.length === p.authors.length && overlap === 1;

    // 2. Exact re-registration: identical normalised title AND (same PDF URL, or same author set with no conflicting PDF).
    if (sim === 1 && (samePdf || (sameAuthorSet && (!rec.originalPdfUrl || !p.original_pdf_url)))) {
      const r = ["Identical normalised title"];
      if (samePdf) r.push("Same original PDF URL");
      if (sameAuthorSet) r.push("Same author combination");
      return { kind: "exact_match", pub: p, reasons: r };
    }
    let score = 0;
    if (sim === 1) {
      reasons.push("Identical normalised title");
      score += 60;
    } else if (sim >= 0.85) {
      reasons.push(`Very similar title (${Math.round(sim * 100)}%)`);
      score += 45;
    } else if (sim >= 0.6 && overlap >= 0.5) {
      reasons.push(`Similar title (${Math.round(sim * 100)}%)`);
      score += 25;
    }
    if (samePdf) {
      reasons.push("Same original PDF URL");
      score += 50;
    }
    if (overlap > 0 && reasons.length) {
      reasons.push(overlap === 1 ? "Same author combination" : `Shared authors (${Math.round(overlap * 100)}%)`);
      score += Math.round(overlap * 20);
    }
    if (reasons.length && rec.journalName && p.journal_name && rec.journalName === p.journal_name && rec.volume && rec.volume === p.volume && rec.issue && rec.issue === p.issue) {
      reasons.push("Same journal volume and issue");
      score += 10;
    }
    if (rec.originalPdfUrl && p.original_pdf_url && !samePdf && reasons.length) reasons.push("Different PDF links");
    if (score >= 25) candidates.push({ pub: p, score: Math.min(score, 100), reasons });
  }
  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score);
    return { kind: "candidates", candidates: candidates.slice(0, 3) };
  }
  return { kind: "new" };
}

// ------------------------------------------------------------------ preview (read only)

export async function previewBatch(id: string) {
  const b = await getBatch(id);
  if (!b) throw new Error("Upload not found");
  const rows = buildRows(b);
  const index = await loadIndex();
  const virtual: IndexedPub[] = [];
  const out = rows.map((r) => {
    let outcome: string;
    let detail: string[] = [];
    let target: string | null = null;
    if (r.errors.length) outcome = "failed";
    else {
      const m = matchRecord(r.record, [...index, ...virtual]);
      if (m.kind === "doi_match" || m.kind === "exact_match") {
        outcome = m.kind;
        detail = m.reasons;
        target = m.pub.article_id;
      } else if (m.kind === "candidates") {
        outcome = "pending_review";
        detail = m.candidates[0].reasons;
        target = m.candidates[0].pub.article_id;
      } else {
        outcome = "new";
        virtual.push({
          id: `virtual-${virtual.length}`, article_id: `(new in this file: ${r.sheet} row ${r.row})`, title: r.record.title!,
          normalized_title: r.record.normalizedTitle!, alt_titles: [], doi: r.record.doi, original_pdf_url: r.record.originalPdfUrl,
          authors: r.record.authors.map((a) => a.name), journal_name: r.record.journalName, volume: r.record.volume,
          issue: r.record.issue, publication_year: r.record.publicationYear, publication_status: "pending", article_slug: null,
        });
      }
    }
    return {
      sheet: r.sheet, row: r.row, title: r.record.title, authors: r.record.authors.map((a) => a.name),
      department: r.record.department, academicYear: r.record.academicYear, originalPaperLink: r.record.originalPaperLink,
      pdf: r.record.originalPdfUrl, doi: r.record.doi, doiUrl: r.record.doiUrl, outcome, detail, target,
      errors: r.errors, warnings: r.warnings,
      privateFieldCount: r.priv.authorIds.length + r.priv.authorEmails.length + (r.priv.guideEmail ? 1 : 0),
    };
  });
  const summary = out.reduce(
    (a, r) => ((a[r.outcome] = (a[r.outcome] || 0) + 1), a),
    {} as Record<string, number>
  );
  return { rows: out, summary, total: out.length };
}

// ------------------------------------------------------------------ import (transactional)

async function importRows(c: PoolClient, b: BatchRow, opts: { autoPublish: boolean }) {
  await c.query("SELECT pg_advisory_xact_lock(724001)"); // serialise imports so duplicates can't race
  const rows = buildRows(b);
  const index = await loadIndex(c);
  const counts = { new: 0, linked: 0, review: 0, failed: 0 };
  for (const r of rows) {
    const base = [b.id, r.sheet, r.row, JSON.stringify(r.raw), JSON.stringify(r.record), JSON.stringify(r.priv), r.record.originalPaperLink];
    const insertSr = (pubId: string | null, match: string) =>
      q1<{ id: string }>(
        `INSERT INTO source_records (upload_batch_id, sheet_name, row_number, raw_data, mapped_data, private_data,
           original_paper_link, publication_id, match_type, validation_errors, validation_warnings)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [...base, pubId, match, JSON.stringify(r.errors), JSON.stringify(r.warnings)],
        c
      );
    if (r.errors.length) {
      await insertSr(null, "failed");
      counts.failed++;
      continue;
    }
    const m = matchRecord(r.record, index);
    if (m.kind === "doi_match" || m.kind === "exact_match") {
      await insertSr(m.pub.id, m.kind);
      await fillMissing(c, m.pub.id, r.record);
      if (!m.pub.doi && r.record.doi) m.pub.doi = r.record.doi;
      counts.linked++;
    } else if (m.kind === "candidates") {
      const sr = await insertSr(null, "pending_review");
      for (const cand of m.candidates) {
        await c.query(
          `INSERT INTO duplicate_candidates (source_record_id, existing_publication_id, reasons, score) VALUES ($1,$2,$3,$4)`,
          [sr!.id, cand.pub.id, JSON.stringify(cand.reasons), cand.score]
        );
      }
      counts.review++;
    } else {
      const created = await createPublication(c, r.record, opts.autoPublish ? "published" : "pending");
      await insertSr(created.id, "new");
      index.push({
        id: created.id, article_id: created.articleId, title: r.record.title!, normalized_title: r.record.normalizedTitle!,
        alt_titles: [], doi: r.record.doi, original_pdf_url: r.record.originalPdfUrl, authors: r.record.authors.map((a) => a.name),
        journal_name: r.record.journalName, volume: r.record.volume, issue: r.record.issue,
        publication_year: r.record.publicationYear, publication_status: "pending", article_slug: null,
      });
      counts.new++;
    }
  }
  await refreshBatchCounts(c, b.id);
  return { ...counts, total: rows.length };
}

export async function refreshBatchCounts(db: Queryable, batchId: string) {
  await db.query(
    `UPDATE upload_batches b SET
       total_records = s.total, imported_records = s.imported, linked_records = s.linked,
       duplicate_records = s.dups, failed_records = s.failed,
       import_status = CASE WHEN s.total = 0 THEN b.import_status
                            WHEN s.failed > 0 OR s.pending > 0 THEN 'imported_with_issues' ELSE 'imported' END
     FROM (SELECT count(*)::int total,
             count(*) FILTER (WHERE match_type IN ('new','kept_separate'))::int imported,
             count(*) FILTER (WHERE match_type IN ('doi_match','exact_match','merged'))::int linked,
             count(*) FILTER (WHERE match_type IN ('doi_match','exact_match','merged','ignored','pending_review'))::int dups,
             count(*) FILTER (WHERE match_type = 'pending_review')::int pending,
             count(*) FILTER (WHERE match_type = 'failed')::int failed
           FROM source_records WHERE upload_batch_id = $1) s
     WHERE b.id = $1`,
    [batchId]
  );
}

export async function importBatch(id: string, opts: { autoPublish: boolean }, adminId: number) {
  return tx(async (c) => {
    const b = await getBatch(id, c);
    if (!b) throw new Error("Upload not found");
    await c.query("SELECT id FROM upload_batches WHERE id=$1 FOR UPDATE", [id]);
    if (b.import_status !== "inspected") throw new Error("This upload was already imported; use Reprocess to import it again");
    if (!b.column_mapping || !Object.values(b.column_mapping).some((m) => m.include))
      throw new Error("No worksheet is selected for import");
    const res = await importRows(c, b, opts);
    await c.query("UPDATE upload_batches SET imported_at=now() WHERE id=$1", [id]);
    await audit(adminId, "import", "upload_batch", id, res, c);
    return res;
  });
}

/** Re-read the original file and import it again. Existing publications and their URLs are reused. */
export async function reprocessBatch(id: string, opts: { autoPublish: boolean }, adminId: number) {
  const b0 = await q1<{ file_data: Buffer; file_ext: string }>("SELECT file_data, file_ext FROM upload_batches WHERE id=$1", [id]);
  if (!b0) throw new Error("Upload not found");
  const ins = await inspectFile(b0.file_data, b0.file_ext);
  return tx(async (c) => {
    await c.query("SELECT id FROM upload_batches WHERE id=$1 FOR UPDATE", [id]);
    const prevPubs = (await q<{ publication_id: string }>(
      "SELECT DISTINCT publication_id FROM source_records WHERE upload_batch_id=$1 AND publication_id IS NOT NULL",
      [id],
      c
    )).map((r) => r.publication_id);
    const old = await getBatch(id, c);
    // keep the admin's mapping for sheets that still exist; suggest for new ones
    const sug = suggestWorkbookMapping(sheetMetas(ins), await learnedAliases(c));
    const mapping: WorkbookMapping = {};
    for (const s of ins.sheets) {
      const prevSheet = old?.workbook_meta?.sheets.find((x) => x.name === s.name);
      const sameHeaders = prevSheet && JSON.stringify(prevSheet.headers) === JSON.stringify(s.headers);
      mapping[s.name] = sameHeaders && old?.column_mapping?.[s.name] ? old.column_mapping[s.name] : sug.mapping[s.name];
    }
    const meta = { sheets: sheetMetas(ins), warnings: ins.warnings, confidence: sug.confidence, fileType: ins.fileType };
    await c.query("DELETE FROM source_records WHERE upload_batch_id=$1", [id]);
    await c.query(
      `UPDATE upload_batches SET workbook_meta=$2, parsed_rows=$3, column_mapping=$4, import_status='inspected', error_message=NULL WHERE id=$1`,
      [id, JSON.stringify(meta), JSON.stringify(ins.sheets.map((s) => ({ name: s.name, rows: s.rows }))), JSON.stringify(mapping)]
    );
    const b = (await getBatch(id, c))!;
    const res = await importRows(c, b, opts);
    // Unpublished publications that this batch alone created and that are no longer referenced are removed.
    const orphans = await cleanupOrphans(c, prevPubs);
    await c.query("UPDATE upload_batches SET imported_at=now() WHERE id=$1", [id]);
    await audit(adminId, "reprocess", "upload_batch", id, { ...res, orphansRemoved: orphans.deleted }, c);
    return { ...res, orphansRemoved: orphans.deleted };
  });
}

async function cleanupOrphans(c: Queryable, pubIds: string[]) {
  if (!pubIds.length) return { deleted: 0, keptPublished: 0 };
  const orphans = await q<{ id: string; article_slug: string | null }>(
    `SELECT p.id, p.article_slug FROM publications p
     WHERE p.id = ANY($1::uuid[]) AND NOT EXISTS (SELECT 1 FROM source_records s WHERE s.publication_id = p.id)
       AND NOT EXISTS (SELECT 1 FROM publications m WHERE m.merged_into_id = p.id)`,
    [pubIds],
    c
  );
  let deleted = 0;
  let keptPublished = 0;
  for (const o of orphans) {
    if (o.article_slug) keptPublished++; // permanent URL: never delete
    else {
      await c.query("DELETE FROM publications WHERE id=$1", [o.id]);
      deleted++;
    }
  }
  return { deleted, keptPublished };
}

/**
 * Remove an upload batch. Publications still referenced by other batches are untouched.
 * Publications referenced only by this batch: unpublished ones are deleted; published ones keep
 * their permanent URL (optionally withdrawn from public view).
 */
export async function removeBatch(id: string, opts: { withdrawOrphans: boolean }, adminId: number) {
  return tx(async (c) => {
    const b = await q1<{ original_file_name: string }>("SELECT original_file_name FROM upload_batches WHERE id=$1 FOR UPDATE", [id], c);
    if (!b) throw new Error("Upload not found");
    const pubIds = (await q<{ publication_id: string }>(
      "SELECT DISTINCT publication_id FROM source_records WHERE upload_batch_id=$1 AND publication_id IS NOT NULL",
      [id],
      c
    )).map((r) => r.publication_id);
    const sharedRows = await q<{ n: number }>(
      `SELECT count(DISTINCT publication_id)::int n FROM source_records WHERE publication_id = ANY($1::uuid[]) AND upload_batch_id <> $2`,
      [pubIds, id],
      c
    );
    await c.query("DELETE FROM upload_batches WHERE id=$1", [id]);
    const res = await cleanupOrphans(c, pubIds);
    let withdrawn = 0;
    if (opts.withdrawOrphans) {
      const r = await c.query(
        `UPDATE publications p SET publication_status='withdrawn' WHERE p.id = ANY($1::uuid[]) AND p.publication_status='published'
           AND NOT EXISTS (SELECT 1 FROM source_records s WHERE s.publication_id=p.id)`,
        [pubIds]
      );
      withdrawn = r.rowCount || 0;
    }
    const summary = {
      fileName: b.original_file_name,
      publicationsSharedWithOtherFiles: sharedRows[0]?.n ?? 0,
      unpublishedOrphansDeleted: res.deleted,
      publishedOrphansKept: res.keptPublished - withdrawn,
      publishedOrphansWithdrawn: withdrawn,
    };
    await audit(adminId, "remove_batch", "upload_batch", id, summary, c);
    return summary;
  });
}

/** What removing a batch would do — shown in the confirmation dialog. */
export async function removalImpact(id: string) {
  return q1(
    `WITH mine AS (SELECT DISTINCT publication_id FROM source_records WHERE upload_batch_id=$1 AND publication_id IS NOT NULL)
     SELECT
       (SELECT count(*) FROM source_records WHERE upload_batch_id=$1)::int AS source_records,
       (SELECT count(*) FROM mine)::int AS publications,
       (SELECT count(*) FROM mine WHERE EXISTS (SELECT 1 FROM source_records s WHERE s.publication_id=mine.publication_id AND s.upload_batch_id<>$1))::int AS shared,
       (SELECT count(*) FROM mine JOIN publications p ON p.id=mine.publication_id
          WHERE p.article_slug IS NOT NULL AND NOT EXISTS (SELECT 1 FROM source_records s WHERE s.publication_id=p.id AND s.upload_batch_id<>$1))::int AS published_only_here,
       (SELECT count(*) FROM mine JOIN publications p ON p.id=mine.publication_id
          WHERE p.article_slug IS NULL AND NOT EXISTS (SELECT 1 FROM source_records s WHERE s.publication_id=p.id AND s.upload_batch_id<>$1))::int AS unpublished_only_here`,
    [id]
  );
}
