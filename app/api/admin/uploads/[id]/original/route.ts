import { HttpError, fileResponse, withAdmin } from "@/lib/api";
import { q1 } from "@/lib/db";
export const GET = withAdmin<{ id: string }>(async (_req, { id }) => {
  const b = await q1("SELECT original_file_name, file_data FROM upload_batches WHERE id=$1", [id]);
  if (!b) throw new HttpError(404, "Upload not found");
  return fileResponse(b.file_data, b.original_file_name, "application/octet-stream");
});
