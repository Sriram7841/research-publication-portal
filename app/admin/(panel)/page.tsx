import Link from "next/link";
import { dashboardStats } from "@/lib/publications";
import { q } from "@/lib/db";
import { PageHeader } from "@/components/admin/page-header";
import { StatusBadge } from "@/components/admin/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, Td, Th } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";

export default async function Dashboard() {
  const s = await dashboardStats();
  const recent = await q("SELECT id, original_file_name, upload_date, import_status, total_records FROM upload_batches ORDER BY upload_date DESC LIMIT 6");
  const tiles: [string, number, string?][] = [
    ["Uploaded Excel files", s.uploaded_files, "/admin/uploads"],
    ["Imported records", s.imported_records, "/admin/reports"],
    ["Unique publications", s.unique_publications, "/admin/publications"],
    ["Published articles", s.published, "/admin/publications?status=published"],
    ["Pending articles", s.pending, "/admin/publications?status=pending"],
    ["Duplicate records", s.duplicate_records, "/admin/duplicates"],
    ["Departments", s.departments],
    ["Academic years", s.academic_years],
    ["Journals", s.journals],
  ];
  return (
    <>
      <PageHeader title="Dashboard Overview" description="Live statistics calculated from the publication database."
        actions={<Button asChild><Link href="/admin/upload">Upload Excel files</Link></Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
        {tiles.map(([label, value, href]) => {
          const body = (
            <div className="rounded-lg border border-line bg-white px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
              <p className="mt-1 text-3xl font-bold text-navy-900">{value}</p>
            </div>
          );
          return href ? <Link key={label} href={href} className="hover:opacity-90">{body}</Link> : <div key={label}>{body}</div>;
        })}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Needs attention</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Attention n={s.duplicates_to_review} text="possible duplicates awaiting review" href="/admin/duplicates" />
            <Attention n={s.pending} text="publications awaiting approval (no public URL yet)" href="/admin/publications?status=pending" />
            <Attention n={s.failed_records} text="rows failed validation" href="/admin/reports" />
            <Attention n={s.missing_metadata} text="publications missing a DOI, PDF link or abstract" href="/admin/publications?missing=doi" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Recent uploads</CardTitle></CardHeader>
          <Table>
            <thead><tr><Th>File</Th><Th>Uploaded</Th><Th>Rows</Th><Th>Status</Th></tr></thead>
            <tbody>
              {recent.length === 0 && <tr><Td colSpan={4} className="text-muted">No uploads yet.</Td></tr>}
              {recent.map((r: any) => (
                <tr key={r.id}>
                  <Td><Link className="text-navy-800 hover:underline" href={`/admin/uploads/${r.id}`}>{r.original_file_name}</Link></Td>
                  <Td className="whitespace-nowrap">{formatDate(r.upload_date)}</Td>
                  <Td>{r.total_records}</Td>
                  <Td><StatusBadge status={r.import_status} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}

function Attention({ n, text, href }: { n: number; text: string; href: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-md border border-line px-3 py-2 hover:bg-paper">
      <span className={`min-w-10 rounded px-2 py-0.5 text-center text-sm font-bold ${n ? "bg-amber-50 text-amber-800" : "bg-paper text-muted"}`}>{n}</span>
      <span>{text}</span>
    </Link>
  );
}
