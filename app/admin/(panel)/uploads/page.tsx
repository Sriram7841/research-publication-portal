import Link from "next/link";
import { q } from "@/lib/db";
import { PageHeader } from "@/components/admin/page-header";
import { StatusBadge } from "@/components/admin/status-badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, Td, Th } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";

export default async function Page() {
  const rows = await q(`SELECT id, original_file_name, upload_date, import_status, total_records, imported_records, linked_records,
      duplicate_records, failed_records, error_message FROM upload_batches ORDER BY upload_date DESC`);
  return (
    <>
      <PageHeader title="Upload History" description="Every uploaded file, its processing status and the actions available for it."
        actions={<Button asChild><Link href="/admin/upload">Upload files</Link></Button>} />
      <Card>
        <Table>
          <thead><tr><Th>Original file</Th><Th>Uploaded</Th><Th>Records</Th><Th>Imported</Th><Th>Duplicates</Th><Th>Failed</Th><Th>Status</Th><Th>Actions</Th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><Td colSpan={8} className="py-8 text-center text-muted">No uploads yet.</Td></tr>}
            {rows.map((r: any) => {
              const ready = !["inspected", "failed"].includes(r.import_status);
              return (
                <tr key={r.id}>
                  <Td className="font-medium">{r.original_file_name}{r.error_message && <p className="text-xs font-normal text-red-700">{r.error_message}</p>}</Td>
                  <Td className="whitespace-nowrap">{formatDate(r.upload_date)}</Td>
                  <Td>{r.total_records}</Td>
                  <Td>{r.imported_records}{r.linked_records ? <span className="text-xs text-muted"> (+{r.linked_records} linked)</span> : null}</Td>
                  <Td>{r.duplicate_records}</Td>
                  <Td>{r.failed_records}</Td>
                  <Td><StatusBadge status={r.import_status} /></Td>
                  <Td className="whitespace-nowrap text-xs">
                    <Link className="text-navy-800 hover:underline" href={`/admin/uploads/${r.id}`}>{r.import_status === "inspected" ? "Map & import" : "View details"}</Link>
                    {ready && <> · <a className="text-navy-800 hover:underline" href={`/api/admin/uploads/${r.id}/export`}>Updated Excel</a> · <a className="text-navy-800 hover:underline" href={`/api/admin/uploads/${r.id}/report`}>Report</a></>}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
      <p className="mt-3 text-xs text-muted">Reprocess and Remove are available on each upload&apos;s details page, with a confirmation step.</p>
    </>
  );
}
