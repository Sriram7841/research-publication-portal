"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Loader2, Lock, Save } from "lucide-react";
import { api } from "./api";
import { PageHeader } from "./page-header";
import { StatusBadge } from "./status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Table, Td, Th } from "@/components/ui/table";

const FIELDS: [string, string][] = [
  ["department", "Department"], ["academic_year", "Academic year"], ["guide_name", "Guide name"], ["affiliation", "Institutional affiliation"],
  ["journal_name", "Journal name"], ["journal_issn", "Journal ISSN"], ["volume", "Volume"], ["issue", "Issue"],
  ["publication_month", "Publication month"], ["page_range", "Pages (e.g. 45-52)"],
];

export function ArticleEditor({ id }: { id: string }) {
  const [d, setD] = useState<any>(null);
  const [form, setForm] = useState<any>({});
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mergeInto, setMergeInto] = useState("");
  const [showPrivate, setShowPrivate] = useState(false);

  const load = useCallback(async () => {
    const r = await api(`/api/admin/publications/${id}`);
    setD(r);
    const p = r.publication;
    setForm({
      ...p, authors: (p.authors || []).map((a: any) => a.name).join("\n"), keywords: (p.keywords || []).join(", "),
      publication_year: p.publication_year ?? "",
    });
  }, [id]);
  useEffect(() => { load().catch((e) => setMsg({ ok: false, t: e.message })); }, [load]);

  if (!d) return msg ? <p className="text-red-700">{msg.t}</p> : <p className="text-muted">Loading…</p>;
  const p = d.publication;
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });
  const run = async (label: string, fn: () => Promise<string>) => {
    setBusy(label); setMsg(null);
    try { setMsg({ ok: true, t: await fn() }); await load(); } catch (e: any) { setMsg({ ok: false, t: e.message }); } finally { setBusy(null); }
  };
  const save = () => run("save", async () => {
    const body: any = {
      title: form.title, authors: String(form.authors).split("\n").map((s: string) => s.trim()).filter(Boolean),
      keywords: String(form.keywords).split(/[,;]/).map((s: string) => s.trim()).filter(Boolean),
      abstract: form.abstract || null, doi: form.doi || null, doi_url: form.doi_url || null, original_pdf_url: form.original_pdf_url || null,
      publication_year: form.publication_year === "" ? null : Number(form.publication_year),
    };
    for (const [k] of FIELDS) body[k] = form[k] || null;
    await api(`/api/admin/publications/${id}`, { method: "PUT", body });
    return "Saved. The article URL is unchanged.";
  });
  const status = (action: "publish" | "withdraw") => run(action, async () => {
    const r = await api("/api/admin/publications/bulk", { body: { ids: [id], action } });
    if (!r.results[0].ok) throw new Error(r.results[0].error);
    return action === "publish" ? `Published at /papers/${r.results[0].slug}` : "Withdrawn from the public site.";
  });
  const merge = () => {
    if (!window.confirm(`Merge ${p.article_id} into ${mergeInto}? Its source rows move to that publication and its URL (if any) will redirect there.`)) return;
    run("merge", async () => { await api(`/api/admin/publications/${id}/merge`, { body: { into: mergeInto.trim() } }); return "Merged."; });
  };
  const missing = (v: any) => !v && <span className="ml-1 text-[10px] font-semibold uppercase text-amber-700">missing</span>;

  return (
    <>
      <PageHeader title="Article Editor" description={`${p.article_id} · created ${new Date(p.created_at).toLocaleDateString()}`}
        actions={<>
          {p.landing_page_path && p.publication_status === "published" && <Button variant="outline" size="sm" asChild><a href={p.landing_page_path} target="_blank" rel="noreferrer"><ExternalLink />View page</a></Button>}
          {p.publication_status !== "published" && p.publication_status !== "merged" && <Button size="sm" onClick={() => status("publish")} disabled={!!busy}>Approve &amp; publish</Button>}
          {p.publication_status === "published" && <Button size="sm" variant="outline" onClick={() => status("withdraw")} disabled={!!busy}>Withdraw</Button>}
        </>} />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <StatusBadge status={p.publication_status} />
        <span className="flex items-center gap-1.5 text-muted"><Lock className="size-3.5" />Permanent URL: {p.landing_page_path || "assigned on first approval"}</span>
        {d.mergedInto && <span>Merged into <Link className="text-navy-800 underline" href={`/admin/publications/${d.mergedInto.id}`}>{d.mergedInto.article_id}</Link></span>}
      </div>
      {msg && <p className={`mb-4 rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>{msg.t}</p>}

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardContent className="space-y-4">
            <div><Label>Title</Label><Textarea className="min-h-16" value={form.title || ""} onChange={set("title")} /></div>
            <div><Label>Authors (one per line, in order){missing(form.authors)}</Label><Textarea value={form.authors} onChange={set("authors")} /></div>
            <div className="grid gap-4 md:grid-cols-2">
              {FIELDS.map(([k, l]) => <div key={k}><Label>{l}{missing(form[k])}</Label><Input value={form[k] || ""} onChange={set(k)} /></div>)}
              <div><Label>Publication year{missing(form.publication_year)}</Label><Input inputMode="numeric" value={form.publication_year} onChange={set("publication_year")} /></div>
            </div>
            <div><Label>DOI (identifier, e.g. 10.5281/zenodo.123){missing(form.doi)}</Label><Input value={form.doi || ""} onChange={set("doi")} /></div>
            <div><Label>DOI / Zenodo record URL (DOI button){missing(form.doi_url)}</Label><Input value={form.doi_url || ""} onChange={set("doi_url")} /></div>
            <div><Label>Original publisher-hosted PDF URL (PDF button){missing(form.original_pdf_url)}</Label><Input value={form.original_pdf_url || ""} onChange={set("original_pdf_url")} /></div>
            <div><Label>Abstract{missing(form.abstract)}</Label><Textarea className="min-h-40" value={form.abstract || ""} onChange={set("abstract")} /></div>
            <div><Label>Keywords (comma separated)</Label><Input value={form.keywords} onChange={set("keywords")} /></div>
            <Button onClick={save} disabled={!!busy}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}Save changes</Button>
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Source Excel records ({d.sources.length})</CardTitle></CardHeader>
            <Table>
              <thead><tr><Th>File</Th><Th>Row</Th><Th>Link</Th></tr></thead>
              <tbody>
                {d.sources.map((s: any) => (
                  <tr key={s.id}>
                    <Td className="text-xs"><Link className="text-navy-800 hover:underline" href={`/admin/uploads/${s.batch_id}`}>{s.original_file_name}</Link><br /><StatusBadge status={s.match_type} /></Td>
                    <Td className="whitespace-nowrap text-xs">{s.sheet_name} · {s.row_number}</Td>
                    <Td className="max-w-[10rem] truncate text-xs">{s.original_paper_link || "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <CardContent>
              <button className="text-xs text-navy-800 underline" onClick={() => setShowPrivate(!showPrivate)}>{showPrivate ? "Hide" : "Show"} private student data (admin only)</button>
              {showPrivate && d.sources.map((s: any) => (
                <pre key={s.id} className="mt-2 overflow-x-auto rounded bg-paper p-2 text-[11px]">{JSON.stringify(s.private_data, null, 1)}</pre>
              ))}
            </CardContent>
          </Card>
          {d.mergedFrom.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Merged into this publication</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-xs">
                {d.mergedFrom.map((m: any) => <p key={m.id}>{m.article_id} — {m.title} {m.landing_page_path && <span className="text-muted">({m.landing_page_path} redirects here)</span>}</p>)}
              </CardContent>
            </Card>
          )}
          {p.publication_status !== "merged" && (
            <Card>
              <CardHeader><CardTitle>Merge into another publication</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <p className="text-xs text-muted">Use when this is the same paper as another record. Enter the other publication&apos;s Article ID.</p>
                <Input placeholder="e.g. RP-2026-00012" value={mergeInto} onChange={(e) => setMergeInto(e.target.value)} />
                <Button variant="outline" size="sm" disabled={!mergeInto.trim() || !!busy} onClick={merge}>Merge</Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
