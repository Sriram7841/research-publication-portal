"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { api } from "./api";
import { StatusBadge } from "./status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";

export function PublicationManager() {
  const sp = useSearchParams();
  const [f, setF] = useState({ q: "", status: sp.get("status") || "", department: "", missing: sp.get("missing") || "", page: 1 });
  const [data, setData] = useState<any>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v).map(([k, v]) => [k, String(v)]));
    setData(await api(`/api/admin/publications?${p}`));
    setSel(new Set());
  }, [f]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  async function bulk(action: "publish" | "withdraw") {
    if (action === "withdraw" && !window.confirm(`Withdraw ${sel.size} publication(s) from the public site? Their URLs stay reserved.`)) return;
    setBusy(true);
    try {
      const r = await api("/api/admin/publications/bulk", { body: { ids: [...sel], action } });
      const failed = r.results.filter((x: any) => !x.ok);
      setMsg(`${r.results.length - failed.length} updated${failed.length ? `, ${failed.length} failed: ${failed.map((x: any) => x.error).join("; ")}` : ""}.`);
      await load();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }

  const rows = data?.rows || [];
  const allSel = rows.length > 0 && rows.every((r: any) => sel.has(r.id));
  return (
    <div>
      <div className="mb-4 grid gap-2 md:grid-cols-[1fr_160px_160px_180px]">
        <Input placeholder="Search title, author, DOI, Article ID…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value, page: 1 })} />
        <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })} aria-label="Status">
          <option value="">All statuses</option><option value="pending">Pending</option><option value="published">Published</option>
          <option value="withdrawn">Withdrawn</option><option value="merged">Merged</option>
        </Select>
        <Select value={f.department} onChange={(e) => setF({ ...f, department: e.target.value, page: 1 })} aria-label="Department">
          <option value="">All departments</option>
          {(data?.departments || []).map((d: string) => <option key={d}>{d}</option>)}
        </Select>
        <Select value={f.missing} onChange={(e) => setF({ ...f, missing: e.target.value, page: 1 })} aria-label="Missing data">
          <option value="">Any metadata</option><option value="doi">Missing DOI</option><option value="pdf">Missing PDF link</option>
          <option value="abstract">Missing abstract</option><option value="orphan">No source file</option>
        </Select>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!sel.size || busy} onClick={() => bulk("publish")}>{busy && <Loader2 className="animate-spin" />}Approve &amp; publish ({sel.size})</Button>
        <Button size="sm" variant="outline" disabled={!sel.size || busy} onClick={() => bulk("withdraw")}>Withdraw ({sel.size})</Button>
        <span className="text-xs text-muted">{data ? `${data.total} publications` : ""}</span>
        {msg && <span className="text-xs text-navy-900">{msg}</span>}
      </div>
      <Card>
        <Table>
          <thead><tr>
            <Th className="w-8"><input type="checkbox" aria-label="Select all" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((r: any) => r.id)))} /></Th>
            <Th>Article</Th><Th>Department</Th><Th>Metadata</Th><Th>Sources</Th><Th>Status</Th><Th>URL</Th>
          </tr></thead>
          <tbody>
            {!data && <tr><Td colSpan={7} className="text-muted">Loading…</Td></tr>}
            {data && rows.length === 0 && <tr><Td colSpan={7} className="py-8 text-center text-muted">No publications match.</Td></tr>}
            {rows.map((r: any) => (
              <tr key={r.id}>
                <Td><input type="checkbox" aria-label={`Select ${r.article_id}`} checked={sel.has(r.id)} onChange={() => { const n = new Set(sel); n.has(r.id) ? n.delete(r.id) : n.add(r.id); setSel(n); }} /></Td>
                <Td className="max-w-md">
                  <Link className="font-medium text-navy-800 hover:underline" href={`/admin/publications/${r.id}`}>{r.title}</Link>
                  <p className="text-xs text-muted">{r.article_id} · {(r.authors || []).map((a: any) => a.name).join(", ") || "no authors"}</p>
                </Td>
                <Td className="text-xs">{r.department || "—"}<br /><span className="text-muted">{r.academic_year}</span></Td>
                <Td className="space-x-1 whitespace-nowrap">
                  {!(r.doi || r.doi_url) && <Badge variant="warning">DOI missing</Badge>}
                  {!r.original_pdf_url && <Badge variant="warning">PDF missing</Badge>}
                  {!r.has_abstract && <Badge variant="muted">no abstract</Badge>}
                </Td>
                <Td>{r.source_count}</Td>
                <Td><StatusBadge status={r.publication_status} /></Td>
                <Td className="text-xs">{r.landing_page_path ? <a className="text-navy-800 hover:underline" href={r.landing_page_path} target="_blank" rel="noreferrer">{r.landing_page_path}</a> : <span className="text-muted">on approval</span>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {data && data.pages > 1 && (
        <div className="mt-3 flex items-center gap-3 text-sm">
          <Button size="sm" variant="outline" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}>Previous</Button>
          <span>Page {data.page} of {data.pages}</span>
          <Button size="sm" variant="outline" disabled={f.page >= data.pages} onClick={() => setF({ ...f, page: f.page + 1 })}>Next</Button>
        </div>
      )}
    </div>
  );
}
