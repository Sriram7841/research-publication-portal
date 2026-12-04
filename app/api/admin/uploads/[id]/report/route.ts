import { HttpError, fileResponse, withAdmin } from "@/lib/api";
import { importReportCsv } from "@/lib/exports";
import { q1 } from "@/lib/db";
export const GET = withAdmin<{ id: string }>(async (_req, { id }) => {
  const b = await q1("SELECT original_file_name FROM upload_batches WHERE id=$1", [id]);
  if (!b) throw new HttpError(404, "Upload not found");
  const csv = await importReportCsv(id);
  return fileResponse(Buffer.from(csv, "utf8"), `${b.original_file_name.replace(/\.[^.]+$/, "")}_Import_Report.csv`, "text/csv; charset=utf-8");
});
