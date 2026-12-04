import { NextResponse } from "next/server";
import { HttpError, readJson, withAdmin } from "@/lib/api";
import { getBatch, removalImpact, removeBatch } from "@/lib/importer";
import { batchMappingRows } from "@/lib/exports";
import { allFieldOptions } from "@/lib/mapping";
import { absoluteUrl } from "@/lib/config";

type P = { id: string };
const UUID = /^[0-9a-f-]{36}$/i;

export const GET = withAdmin<P>(async (_req, { id }) => {
  if (!UUID.test(id)) throw new HttpError(404, "Upload not found");
  const b = await getBatch(id);
  if (!b) throw new HttpError(404, "Upload not found");
  const { parsed_rows, ...rest } = b;
  // first rows of each sheet for the mapping screen (admin only)
  const samples = (parsed_rows || []).map((s) => ({ name: s.name, rows: s.rows.slice(0, 5) }));
  const mappingRows = (await batchMappingRows(id)).map((r: any) => ({
    sheet: r.sheet_name, row: r.row_number, title: r.row_title, matchType: r.match_type, articleId: r.article_id,
    status: r.publication_status, originalPaperLink: r.original_paper_link,
    newPaperLink: r.publication_status === "published" ? absoluteUrl(r.landing_page_path) : null,
    errors: r.validation_errors, warnings: r.validation_warnings,
  }));
  return NextResponse.json({ batch: rest, samples, fieldOptions: allFieldOptions(), mappingRows, impact: await removalImpact(id) });
});

export const DELETE = withAdmin<P>(async (req, { id }, session) => {
  const body = await readJson<{ confirmFileName?: string; withdrawOrphans?: boolean }>(req);
  const b = await getBatch(id);
  if (!b) throw new HttpError(404, "Upload not found");
  if (body.confirmFileName !== b.original_file_name) throw new HttpError(400, "Type the exact file name to confirm removal");
  return NextResponse.json(await removeBatch(id, { withdrawOrphans: !!body.withdrawOrphans }, session.adminId));
});
