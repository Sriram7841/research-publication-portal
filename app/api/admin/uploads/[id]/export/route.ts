import { HttpError, XLSX_TYPE, fileResponse, withAdmin } from "@/lib/api";
import { exportUpdatedFile } from "@/lib/exports";
export const GET = withAdmin<{ id: string }>(async (_req, { id }) => {
  try {
    const f = await exportUpdatedFile(id);
    return fileResponse(f.data, f.fileName, f.ext === "csv" ? "text/csv; charset=utf-8" : XLSX_TYPE);
  } catch (e: any) {
    throw new HttpError(400, e.message);
  }
});
