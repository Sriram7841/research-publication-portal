"use client";
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "./api";
import { StatusBadge } from "./status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export function DuplicateReview() {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [rows, setRows] = useState<any[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setRows(null);
    try { setRows((await api(`/api/admin/duplicates?status=${status}`)).candidates); } catch (e: any) { setErr(e.message); }
  }, [status]);
  useEffect(() => { load(); }, [load]);

  async function act(id: string, action: string) {
    setBusy(id + action);
    setErr("");
    try { await api(`/api/admin/duplicates/${id}`, { body: { action } }); await load(); } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  }

  return (
    <div>
      <div className="mb-4 flex gap-2">
        <Button variant={status === "open" ? "default" : "outline"} size="sm" onClick={() => setStatus("open")}>Open</Button>
        <Button variant={status === "resolved" ? "default" : "outline"} size="sm" onClick={() => setStatus("resolved")}>Resolved</Button>
      </div>
      {err && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}
      {!rows && <p className="flex items-center gap-2 text-muted"><Loader2 className="size-4 animate-spin" />Loading…</p>}
      {rows?.length === 0 && <Card className="p-10 text-center text-muted">{status === "open" ? "No duplicates waiting for review." : "Nothing resolved yet."}</Card>}
      <div className="space-y-5">
        {rows?.map((c) => {
          const inc = c.incoming;
          return (
            <Card key={c.id}>
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
                <StatusBadge status={c.status} />
                <span className="text-xs text-muted">Match score {Number(c.score)}</span>
                {c.reasons.map((r: string) => <Badge key={r} variant={r.startsWith("Different") ? "muted" : "warning"}>{r}</Badge>)}
              </div>
              <div className="grid md:grid-cols-2">
                <Side heading="Existing record" sub={`${c.existing_article_id} · `} status={c.existing_status}
                  title={c.existing_title} authors={(c.existing_authors || []).map((a: any) => a.name)}
                  dept={[c.existing_department, c.existing_academic_year].filter(Boolean).join(" · ")}
                  doi={c.existing_doi || c.existing_doi_url} pdf={c.existing_pdf}
                  sources={(c.existing_sources || []).map((s: any) => `${s.file} — ${s.sheet}, row ${s.row}`)} />
                <Side heading="Incoming record" sub="" title={inc.title} authors={(inc.authors || []).map((a: any) => a.name)}
                  dept={[inc.department, inc.academicYear].filter(Boolean).join(" · ")} doi={inc.doi || inc.doiUrl} pdf={inc.originalPdfUrl}
                  sources={[`${c.incoming_file} — ${c.sheet_name}, row ${c.row_number}`]} border />
              </div>
              {["pending", "review_later"].includes(c.status) && (
                <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3">
                  <Button size="sm" onClick={() => act(c.id, "merge")} disabled={!!busy}>{busy === c.id + "merge" && <Loader2 className="animate-spin" />}Merge records</Button>
                  <Button size="sm" variant="outline" onClick={() => act(c.id, "keep_separate")} disabled={!!busy}>Keep as separate publication</Button>
                  <Button size="sm" variant="outline" onClick={() => act(c.id, "ignore")} disabled={!!busy}>Ignore duplicate</Button>
                  {c.status !== "review_later" && <Button size="sm" variant="ghost" onClick={() => act(c.id, "review_later")} disabled={!!busy}>Review later</Button>}
                </div>
              )}
            </Card>
          );
        })}
      </div>
      <p className="mt-6 text-xs text-muted">
        <strong>Merge</strong> links the incoming row to the existing publication (one canonical page, both source files kept; empty fields are filled, nothing is overwritten).
        <strong> Keep separate</strong> creates a new pending publication. <strong>Ignore</strong> records the row without a publication.
      </p>
    </div>
  );
}

function Side({ heading, sub, status, title, authors, dept, doi, pdf, sources, border }: {
  heading: string; sub: string; status?: string; title: string; authors: string[]; dept: string; doi?: string; pdf?: string; sources: string[]; border?: boolean;
}) {
  return (
    <div className={`px-5 py-4 text-sm ${border ? "border-t border-line md:border-l md:border-t-0" : ""}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{heading}</p>
      <p className="mt-0.5 text-xs text-muted">{sub}{status && <StatusBadge status={status} />}</p>
      <p className="mt-2 font-serif text-base font-semibold text-navy-900">{title}</p>
      <dl className="mt-2 space-y-1 text-xs">
        <div><dt className="inline font-semibold">Authors: </dt><dd className="inline">{authors.join(", ") || "—"}</dd></div>
        <div><dt className="inline font-semibold">Dept / year: </dt><dd className="inline">{dept || "—"}</dd></div>
        <div className="break-all"><dt className="inline font-semibold">DOI: </dt><dd className="inline">{doi || "—"}</dd></div>
        <div className="break-all"><dt className="inline font-semibold">PDF: </dt><dd className="inline">{pdf ? <a href={pdf} target="_blank" rel="noreferrer" className="text-navy-800 underline">{pdf}</a> : "—"}</dd></div>
        <div><dt className="font-semibold">Source Excel files:</dt>{sources.map((s) => <dd key={s} className="text-muted">{s}</dd>)}</div>
      </dl>
    </div>
  );
}
