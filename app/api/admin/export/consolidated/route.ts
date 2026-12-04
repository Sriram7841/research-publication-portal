import { XLSX_TYPE, fileResponse, withAdmin } from "@/lib/api";
import { exportConsolidatedCsv, exportConsolidatedXlsx } from "@/lib/exports";
export const GET = withAdmin(async (req) => {
  const s = new URL(req.url).searchParams;
  const scope = s.get("scope") === "published" ? "published" : "all";
  if (s.get("format") === "csv")
    return fileResponse(Buffer.from(await exportConsolidatedCsv(scope), "utf8"), "All_Research_Publications.csv", "text/csv; charset=utf-8");
  return fileResponse(await exportConsolidatedXlsx(scope), "All_Research_Publications.xlsx", XLSX_TYPE);
});
