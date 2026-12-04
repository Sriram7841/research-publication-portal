import { NextResponse } from "next/server";
import { HttpError, withAdmin } from "@/lib/api";
import { q } from "@/lib/db";
import { createBatchFromUpload } from "@/lib/importer";

export const runtime = "nodejs";
export const maxDuration = 300;

export const GET = withAdmin(async () => {
  const rows = await q(
    `SELECT id, original_file_name, file_ext, file_size, upload_date, import_status, total_records, imported_records,
       linked_records, duplicate_records, failed_records, error_message, imported_at
     FROM upload_batches ORDER BY upload_date DESC`
  );
  return NextResponse.json({ uploads: rows });
});

export const POST = withAdmin(async (req, _p, session) => {
  const form = await req.formData().catch(() => null);
  if (!form) throw new HttpError(400, "Expected multipart/form-data");
  const files = form.getAll("files").filter((f): f is File => typeof f === "object" && "arrayBuffer" in f);
  if (!files.length) throw new HttpError(400, "No files received");
  if (files.length > 30) throw new HttpError(400, "Upload at most 30 files at a time");
  const results = [];
  for (const f of files) {
    const buf = Buffer.from(await f.arrayBuffer());
    results.push(await createBatchFromUpload(f.name, buf, session.adminId));
  }
  return NextResponse.json({ results });
});
