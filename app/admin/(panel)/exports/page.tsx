import { q } from "@/lib/db";
import { config } from "@/lib/config";
import { PageHeader } from "@/components/admin/page-header";
import { StatusBadge } from "@/components/admin/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, Td, Th } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";

export default async function Page() {
  const rows = await q(`SELECT id, original_file_name, file_ext, upload_date, import_status, total_records FROM upload_batches
    WHERE import_status IN ('imported','imported_with_issues') ORDER BY upload_date DESC`);
  return (
    <>
      <PageHeader title="Excel Exports" />
      {!config.siteUrl && (
        <p className="mb-6 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          SITE_URL is not configured, so exported landing-page links are relative (e.g. /papers/…). Set SITE_URL to the production domain and export again to get full URLs.
        </p>
      )}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Option A · Individual updated Excel files</CardTitle>
            <p className="mt-1 text-xs text-muted">The first sheet lists Journal Name, Title, Author Names, Abstract, Paper Link and DOI Link. The original worksheets follow unchanged (Paper_Link untouched), each gaining Article_ID, Original_Paper_Link, DOI_Link, New_Paper_Link and Publication_Status.</p>
          </CardHeader>
          <CardContent><Button asChild><a href="/api/admin/export/updated-all">Download all updated files (.zip)</a></Button></CardContent>
          <Table>
            <thead><tr><Th>Original file</Th><Th>Uploaded</Th><Th>Status</Th><Th>Download</Th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><Td colSpan={4} className="text-muted">No imported files yet.</Td></tr>}
              {rows.map((r: any) => (
                <tr key={r.id}>
                  <Td className="font-medium">{r.original_file_name}</Td>
                  <Td className="whitespace-nowrap text-xs">{formatDate(r.upload_date)}</Td>
                  <Td><StatusBadge status={r.import_status} /></Td>
                  <Td><a className="text-sm text-navy-800 hover:underline" href={`/api/admin/uploads/${r.id}/export`}>{r.original_file_name.replace(/\.[^.]+$/, "")}_Updated.xlsx</a></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Option B · Consolidated publication database</CardTitle>
            <p className="mt-1 text-xs text-muted">All unique publications from every uploaded file, with their source files, DOI, original PDF and new landing-page URL.</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button asChild className="whitespace-normal break-all"><a href="/api/admin/export/consolidated?format=xlsx&scope=all">All_Research_Publications.xlsx</a></Button>
              <Button variant="outline" asChild><a href="/api/admin/export/consolidated?format=csv&scope=all">CSV</a></Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild><a href="/api/admin/export/consolidated?format=xlsx&scope=published">Published only (.xlsx)</a></Button>
              <Button variant="outline" size="sm" asChild><a href="/api/admin/export/consolidated?format=csv&scope=published">Published only (.csv)</a></Button>
            </div>
            <p className="text-xs text-muted">Consolidated exports contain public metadata only; student ID numbers and e-mails are not included.</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
