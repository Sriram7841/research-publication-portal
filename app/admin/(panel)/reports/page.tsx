import Link from "next/link";
import { q } from "@/lib/db";
import { PageHeader } from "@/components/admin/page-header";
import { StatusBadge } from "@/components/admin/status-badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";

export default async function Page() {
  const batches = await q(`SELECT id, original_file_name, import_status, total_records, imported_records, linked_records, duplicate_records, failed_records
    FROM upload_batches ORDER BY upload_date DESC`);
  const issues = await q(`SELECT s.sheet_name, s.row_number, s.match_type, s.validation_errors, s.validation_warnings, s.mapped_data->>'title' title,
      b.id batch_id, b.original_file_name
    FROM source_records s JOIN upload_batches b ON b.id = s.upload_batch_id
    WHERE jsonb_array_length(s.validation_errors) > 0 OR jsonb_array_length(s.validation_warnings) > 0
    ORDER BY (jsonb_array_length(s.validation_errors) > 0) DESC, b.upload_date DESC, s.sheet_name, s.row_number LIMIT 1000`);
  return (
    <>
      <PageHeader title="Import and Validation Reports" description="Per-file import results and every row with a validation error or warning." />
      <Card className="mb-6">
        <CardHeader><CardTitle>Import summary by file</CardTitle></CardHeader>
        <Table>
          <thead><tr><Th>File</Th><Th>Status</Th><Th>Rows</Th><Th>New</Th><Th>Linked</Th><Th>Duplicates</Th><Th>Failed</Th><Th>Report</Th></tr></thead>
          <tbody>
            {batches.map((b: any) => (
              <tr key={b.id}>
                <Td><Link className="text-navy-800 hover:underline" href={`/admin/uploads/${b.id}`}>{b.original_file_name}</Link></Td>
                <Td><StatusBadge status={b.import_status} /></Td>
                <Td>{b.total_records}</Td><Td>{b.imported_records}</Td><Td>{b.linked_records}</Td><Td>{b.duplicate_records}</Td><Td>{b.failed_records}</Td>
                <Td>{["imported", "imported_with_issues"].includes(b.import_status) ? <a className="text-xs text-navy-800 hover:underline" href={`/api/admin/uploads/${b.id}/report`}>CSV</a> : "—"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card>
        <CardHeader><CardTitle>Validation issues ({issues.length})</CardTitle></CardHeader>
        <Table>
          <thead><tr><Th>File · sheet · row</Th><Th>Title</Th><Th>Outcome</Th><Th>Errors</Th><Th>Warnings</Th></tr></thead>
          <tbody>
            {issues.length === 0 && <tr><Td colSpan={5} className="text-muted">No validation issues.</Td></tr>}
            {issues.map((r: any, i: number) => (
              <tr key={i}>
                <Td className="text-xs">{r.original_file_name}<br /><span className="text-muted">{r.sheet_name} · row {r.row_number}</span></Td>
                <Td className="max-w-xs text-sm">{r.title || "—"}</Td>
                <Td><StatusBadge status={r.match_type} /></Td>
                <Td className="text-xs text-red-700">{r.validation_errors.join("; ")}</Td>
                <Td className="text-xs text-amber-800">{r.validation_warnings.join("; ")}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
