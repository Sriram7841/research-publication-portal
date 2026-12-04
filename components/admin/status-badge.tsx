import { Badge } from "@/components/ui/badge";
const MAP: Record<string, { label: string; v: "default" | "success" | "warning" | "danger" | "muted" }> = {
  published: { label: "Published", v: "success" },
  pending: { label: "Pending", v: "warning" },
  withdrawn: { label: "Withdrawn", v: "muted" },
  merged: { label: "Merged", v: "muted" },
  inspected: { label: "Awaiting import", v: "warning" },
  imported: { label: "Imported", v: "success" },
  imported_with_issues: { label: "Imported with issues", v: "warning" },
  failed: { label: "Failed", v: "danger" },
  uploaded: { label: "Uploaded", v: "default" },
  new: { label: "New publication", v: "success" },
  doi_match: { label: "Linked (same DOI)", v: "default" },
  exact_match: { label: "Linked (identical)", v: "default" },
  pending_review: { label: "Duplicate review", v: "warning" },
  kept_separate: { label: "Kept separate", v: "success" },
  ignored: { label: "Ignored", v: "muted" },
  review_later: { label: "Review later", v: "muted" },
  superseded: { label: "Superseded", v: "muted" },
};
export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <Badge variant="muted">—</Badge>;
  const m = MAP[status] || { label: status, v: "default" as const };
  return <Badge variant={m.v}>{m.label}</Badge>;
}
