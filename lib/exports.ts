// Updated per-file exports, consolidated export, import reports.
import fs from "node:fs/promises";
import path from "node:path";
import { q, q1 } from "./db";
import { absoluteUrl } from "./config";
import { runEngine, withTempDir, writeTemp } from "./excel";
import { authorNames } from "./utils";

export const UPDATED_COLUMNS = ["Article_ID", "Original_Paper_Link", "DOI_Link", "New_Paper_Link", "Publication_Status"];

/** Layout of the first sheet of every updated file and of the consolidated export. */
export const SUMMARY_COLUMNS = ["Journal Name", "Title", "Author Names", "Abstract", "Paper Link", "DOI Link"];
const SUMMARY_LINK_COLUMNS = ["Paper Link", "DOI Link"];

/** One summary row per publication: Paper Link = the new article page (once published), DOI Link = DOI/Zenodo record. */
function summaryRow(p: { journal_name: string | null; title: string; authors: any; abstract: string | null; landing_page_path: string | null; publication_status: string | null; doi: string | null; doi_url: string | null }) {
  const published = p.publication_status === "published" && p.landing_page_path;
  return [
    p.journal_name || "",
    p.title,
    authorNames(p.authors).join(", "),
    p.abstract || "",
    published ? absoluteUrl(p.landing_page_path) : "",
    p.doi_url || (p.doi ? `https://doi.org/${p.doi}` : ""),
  ];
}

function statusLabel(matchType: string, pubStatus: string | null, errors: string[]) {
  if (matchType === "failed") return `Not imported: ${errors.join("; ")}`;
  if (matchType === "pending_review") return "Duplicate - under review";
  if (matchType === "ignored") return "Ignored (duplicate)";
  if (pubStatus === "published") return "Published";
  if (pubStatus === "withdrawn") return "Withdrawn";
  if (pubStatus === "pending") return "Pending approval";
  return "";
}

/** Rows of one upload with their canonical publication (following merges). */
export async function batchMappingRows(batchId: string) {
  return q(
    `SELECT sr.sheet_name, sr.row_number, sr.original_paper_link, sr.match_type, sr.validation_errors, sr.validation_warnings,
       sr.mapped_data->>'title' AS row_title,
       c.article_id, c.title, c.doi, c.doi_url, c.publication_status, c.landing_page_path,
       c.journal_name, c.authors, c.abstract, c.original_pdf_url
     FROM source_records sr
     LEFT JOIN publications p ON p.id = sr.publication_id
     LEFT JOIN LATERAL (
       WITH RECURSIVE chain AS (
         SELECT p.* , 0 AS depth WHERE p.id IS NOT NULL
         UNION ALL
         SELECT x.*, chain.depth + 1 FROM publications x JOIN chain ON x.id = chain.merged_into_id WHERE chain.depth < 10
       ) SELECT * FROM chain ORDER BY depth DESC LIMIT 1
     ) c ON TRUE
     WHERE sr.upload_batch_id = $1
     ORDER BY sr.sheet_name, sr.row_number`,
    [batchId]
  );
}

function exportValues(r: any) {
  const doiLink = r.doi_url || (r.doi ? `https://doi.org/${r.doi}` : "");
  const published = r.publication_status === "published" && r.landing_page_path;
  return {
    Article_ID: r.article_id || "",
    Original_Paper_Link: r.original_paper_link || "",
    DOI_Link: doiLink,
    New_Paper_Link: published ? absoluteUrl(r.landing_page_path) : "",
    Publication_Status: statusLabel(r.match_type, r.publication_status, r.validation_errors || []),
  };
}

async function buildUpdatedRequest(batchId: string, dir: string) {
  const b = await q1<{ original_file_name: string; file_ext: string; file_data: Buffer; workbook_meta: any }>(
    "SELECT original_file_name, file_ext, file_data, workbook_meta FROM upload_batches WHERE id=$1",
    [batchId]
  );
  if (!b) throw new Error("Upload not found");
  if (!b.workbook_meta) throw new Error("This upload could not be read, so no updated file can be produced");
  const rows = await batchMappingRows(batchId);
  const sheets: Record<string, { headerRow: number; rows: Record<string, Record<string, string>> }> = {};
  for (const s of b.workbook_meta.sheets) if (s.headerRow) sheets[s.name] = { headerRow: s.headerRow, rows: {} };
  for (const r of rows) {
    if (!sheets[r.sheet_name]) continue;
    sheets[r.sheet_name].rows[String(r.row_number)] = exportValues(r) as any;
  }
  for (const k of Object.keys(sheets)) if (Object.keys(sheets[k].rows).length === 0) delete sheets[k];
  // Summary sheet: each publication of this file once, in file order
  const seen = new Set<string>();
  const summaryRows: (string | null)[][] = [];
  for (const r of rows) {
    if (!r.article_id || seen.has(r.article_id)) continue;
    seen.add(r.article_id);
    summaryRows.push(summaryRow(r));
  }
  const summary = { sheetName: "Updated Links", columns: SUMMARY_COLUMNS, rows: summaryRows, linkColumns: SUMMARY_LINK_COLUMNS };
  const src = await writeTemp(dir, b.file_ext, b.file_data);
  const outExt = "xlsx";
  const base = b.original_file_name.replace(/\.[^.]+$/, "");
  const outName = `${base}_Updated.${outExt}`;
  const out = path.join(dir, `${crypto.randomUUID()}.${outExt}`);
  return { req: { path: src, ext: b.file_ext, out, sheets, columns: UPDATED_COLUMNS, summary }, outName, outExt };
}

export async function exportUpdatedFile(batchId: string) {
  return withTempDir(async (dir) => {
    const { req, outName, outExt } = await buildUpdatedRequest(batchId, dir);
    await runEngine("export_updated", req);
    return { data: await fs.readFile(req.out), fileName: outName, ext: outExt };
  });
}

export async function exportAllUpdatedZip() {
  const batches = await q<{ id: string }>(
    "SELECT id FROM upload_batches WHERE workbook_meta IS NOT NULL AND EXISTS (SELECT 1 FROM source_records s WHERE s.upload_batch_id=upload_batches.id) ORDER BY upload_date"
  );
  if (!batches.length) throw new Error("No imported uploads to export");
  return withTempDir(async (dir) => {
    const items = [];
    const names: string[] = [];
    const used = new Set<string>();
    for (const b of batches) {
      const { req, outName } = await buildUpdatedRequest(b.id, dir);
      let n = outName;
      for (let i = 2; used.has(n); i++) n = outName.replace(/(\.[^.]+)$/, ` (${i})$1`);
      used.add(n);
      items.push(req);
      names.push(n);
    }
    const zip = path.join(dir, "updated.zip");
    await runEngine("export_updated_many", { items, names, zip }, 300_000);
    return { data: await fs.readFile(zip), fileName: "Updated_Excel_Files.zip" };
  });
}

// ------------------------------------------------------------------ consolidated

const CONSOLIDATED_COLUMNS = [
  ...SUMMARY_COLUMNS,
  "Article ID", "Department", "Academic Year", "Guide", "ISSN", "Volume", "Issue", "Publication Month", "Publication Year",
  "Pages", "Keywords", "DOI", "Original PDF URL", "Publication Status", "Source Excel Files",
];

export async function consolidatedRows(scope: "published" | "all") {
  const rows = await q(
    `SELECT p.*, (SELECT string_agg(DISTINCT b.original_file_name || ' [' || s.sheet_name || ' r' || s.row_number || ']', '; ')
                  FROM source_records s JOIN upload_batches b ON b.id = s.upload_batch_id WHERE s.publication_id = p.id) AS sources
     FROM publications p
     WHERE p.publication_status <> 'merged' ${scope === "published" ? "AND p.publication_status='published'" : ""}
     ORDER BY p.article_id`
  );
  return rows.map((p: any) => [
    ...summaryRow(p),
    p.article_id, p.department, p.academic_year, p.guide_name, p.journal_issn, p.volume, p.issue, p.publication_month,
    p.publication_year, p.page_range, (p.keywords || []).join("; "), p.doi, p.original_pdf_url, p.publication_status, p.sources,
  ]);
}

export async function exportConsolidatedXlsx(scope: "published" | "all") {
  const rows = await consolidatedRows(scope);
  return withTempDir(async (dir) => {
    const out = path.join(dir, "all.xlsx");
    await runEngine("export_consolidated", {
      out, sheetName: "All Publications", columns: CONSOLIDATED_COLUMNS, rows,
      linkColumns: ["Paper Link", "DOI Link", "Original PDF URL"],
    });
    return await fs.readFile(out);
  });
}

function csvCell(v: unknown) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // CSV formula-injection guard
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: string[], rows: unknown[][]) {
  return "﻿" + [columns, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export async function exportConsolidatedCsv(scope: "published" | "all") {
  return toCsv(CONSOLIDATED_COLUMNS, await consolidatedRows(scope));
}

// ------------------------------------------------------------------ import report

export async function importReportCsv(batchId: string) {
  const rows = await batchMappingRows(batchId);
  const outcome: Record<string, string> = {
    new: "New publication created", doi_match: "Linked to existing publication (same DOI)",
    exact_match: "Linked to existing publication (identical record)", merged: "Merged by administrator",
    kept_separate: "Kept as separate publication", ignored: "Ignored duplicate", pending_review: "Awaiting duplicate review",
    failed: "Failed validation",
  };
  return toCsv(
    ["Sheet", "Row", "Title (from file)", "Outcome", "Article ID", "Publication Status", "Original Paper Link", "New Paper Link", "Errors", "Warnings"],
    rows.map((r: any) => {
      const v = exportValues(r);
      return [
        r.sheet_name, r.row_number, r.row_title, outcome[r.match_type] || r.match_type, v.Article_ID, v.Publication_Status,
        v.Original_Paper_Link, v.New_Paper_Link, (r.validation_errors || []).join("; "), (r.validation_warnings || []).join("; "),
      ];
    })
  );
}
