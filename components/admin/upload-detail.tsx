"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Download, Eye, FileDown, Loader2, RefreshCw, Save, Trash2, Upload } from "lucide-react";
import { api } from "./api";
import { PageHeader } from "./page-header";
import { StatusBadge } from "./status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";

type Mapping = Record<string, { include: boolean; columns: Record<string, string> }>;

export function UploadDetail({ id }: { id: string }) {
  const [data, setData] = useState<any>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [defaults, setDefaults] = useState<Record<string, string>>({});
  const [remember, setRemember] = useState(true);
  const [preview, setPreview] = useState<any>(null);
  const [autoPublish, setAutoPublish] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [showRemove, setShowRemove] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api(`/api/admin/uploads/${id}`);
      setData(d);
      setMapping(d.batch.column_mapping || {});
      setDefaults(d.batch.batch_defaults || {});
    } catch (e: any) {
      setMsg({ kind: "err", text: e.message });
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setMsg(null);
    try { await fn(); } catch (e: any) { setMsg({ kind: "err", text: e.message }); } finally { setBusy(null); }
  };

  if (!data) return msg ? <p className="text-red-700">{msg.text}</p> : <p className="flex items-center gap-2 text-muted"><Loader2 className="size-4 animate-spin" />Loading…</p>;
  const b = data.batch;
  const sheets = b.workbook_meta?.sheets || [];
  const conf = b.workbook_meta?.confidence || {};
  const awaiting = b.import_status === "inspected";

  const saveMapping = () => run("save", async () => {
    await api(`/api/admin/uploads/${id}/mapping`, { method: "PUT", body: { mapping, defaults, remember } });
    setMsg({ kind: "ok", text: "Column mapping saved." });
    setPreview(null);
  });
  const doPreview = () => run("preview", async () => {
    await api(`/api/admin/uploads/${id}/mapping`, { method: "PUT", body: { mapping, defaults, remember } });
    setPreview(await api(`/api/admin/uploads/${id}/preview`, { method: "POST", body: {} }));
  });
  const doImport = () => {
    if (!window.confirm(`Import ${preview?.total ?? ""} rows from ${b.original_file_name}?${autoPublish ? " New publications will be published immediately and receive permanent URLs." : ""}`)) return;
    run("import", async () => {
      const r = await api(`/api/admin/uploads/${id}/import`, { body: { confirm: true, autoPublish } });
      setMsg({ kind: "ok", text: `Import complete: ${r.new} new, ${r.linked} linked to existing, ${r.review} for duplicate review, ${r.failed} failed.` });
      setPreview(null);
      await load();
    });
  };
  const doReprocess = () => {
    if (!window.confirm("Re-read the original file and import it again? Existing publications and their URLs are reused; nothing is published that wasn't already.")) return;
    run("reprocess", async () => {
      const r = await api(`/api/admin/uploads/${id}/reprocess`, { body: { confirm: true, autoPublish: false } });
      setMsg({ kind: "ok", text: `Reprocessed: ${r.new} new, ${r.linked} linked, ${r.review} for review, ${r.failed} failed.` });
      await load();
    });
  };

  return (
    <>
      <PageHeader
        title={b.original_file_name}
        description={`Uploaded ${formatDate(b.upload_date)} · ${(b.file_size / 1024).toFixed(0)} KB · ${sheets.length} worksheet(s)`}
        actions={
          <>
            <Button variant="outline" size="sm" asChild><a href={`/api/admin/uploads/${id}/original`}><Download />Original file</a></Button>
            {!awaiting && b.import_status !== "failed" && (
              <>
                <Button variant="outline" size="sm" asChild><a href={`/api/admin/uploads/${id}/export`}><FileDown />Updated Excel</a></Button>
                <Button variant="outline" size="sm" asChild><a href={`/api/admin/uploads/${id}/report`}><FileDown />Import report</a></Button>
                <Button variant="outline" size="sm" onClick={doReprocess} disabled={!!busy}><RefreshCw />Reprocess</Button>
              </>
            )}
            <Button variant="destructive" size="sm" onClick={() => setShowRemove(true)}><Trash2 />Remove</Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <StatusBadge status={b.import_status} />
        {!awaiting && b.import_status !== "failed" && (
          <span className="text-muted">
            {b.total_records} rows · {b.imported_records} new · {b.linked_records} linked · {b.duplicate_records} duplicates · {b.failed_records} failed
          </span>
        )}
      </div>
      {msg && <p role="status" className={`mb-4 rounded-md px-3 py-2 text-sm ${msg.kind === "ok" ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>{msg.text}</p>}
      {b.error_message && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{b.error_message}</p>}
      {(b.workbook_meta?.warnings || []).map((w: string) => <p key={w} className="mb-2 text-xs text-amber-800">⚠ {w}</p>)}

      {awaiting && (
        <>
          <Card className="mb-6">
            <CardHeader><CardTitle>1 · Excel column mapping</CardTitle>
              <p className="mt-1 text-xs text-muted">Columns were matched automatically. Check anything marked <Badge variant="warning">uncertain</Badge> and correct it. Student ID numbers and e-mails are stored privately and never published.</p>
            </CardHeader>
            <CardContent className="space-y-8">
              {sheets.map((s: any) => (
                <SheetMapper key={s.name} sheet={s} sample={data.samples.find((x: any) => x.name === s.name)?.rows || []}
                  value={mapping[s.name] || { include: false, columns: {} }} confidence={conf[s.name] || {}} options={data.fieldOptions}
                  onChange={(v) => { setMapping({ ...mapping, [s.name]: v }); setPreview(null); }} />
              ))}
              <div>
                <p className="mb-2 text-sm font-semibold">Defaults for empty values in this file</p>
                <p className="mb-3 text-xs text-muted">Used only where a row has no value of its own. The department was suggested from the file name — confirm or clear it.</p>
                <div className="grid gap-3 md:grid-cols-5">
                  {[["department", "Department"], ["academicYear", "Academic year"], ["journalName", "Journal name"], ["journalIssn", "Journal ISSN"], ["affiliation", "Institution"]].map(([k, l]) => (
                    <div key={k}><Label>{l}</Label><Input value={defaults[k] || ""} onChange={(e) => { setDefaults({ ...defaults, [k]: e.target.value }); setPreview(null); }} placeholder="(none)" /></div>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Remember these column names for future uploads
              </label>
              <div className="flex gap-2">
                <Button variant="outline" onClick={saveMapping} disabled={!!busy}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}Save mapping</Button>
                <Button onClick={doPreview} disabled={!!busy}>{busy === "preview" ? <Loader2 className="animate-spin" /> : <Eye />}Preview import</Button>
              </div>
            </CardContent>
          </Card>
          {preview && (
            <Card className="mb-6">
              <CardHeader><CardTitle>2 · Import preview</CardTitle>
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  {Object.entries(preview.summary).map(([k, v]) => <span key={k} className="flex items-center gap-1"><StatusBadge status={k} /> {String(v)}</span>)}
                </div>
              </CardHeader>
              <Table>
                <thead><tr><Th>Sheet / row</Th><Th>Title</Th><Th>Authors</Th><Th>Dept · Year</Th><Th>Links</Th><Th>Outcome</Th></tr></thead>
                <tbody>
                  {preview.rows.map((r: any) => (
                    <tr key={`${r.sheet}-${r.row}`}>
                      <Td className="whitespace-nowrap text-xs text-muted">{r.sheet} · {r.row}</Td>
                      <Td className="max-w-xs">{r.title || <span className="text-red-700">(missing)</span>}</Td>
                      <Td className="text-xs">{r.authors.join(", ") || "—"}</Td>
                      <Td className="text-xs">{[r.department, r.academicYear].filter(Boolean).join(" · ") || "—"}</Td>
                      <Td className="max-w-[14rem] text-xs">
                        <div className="truncate">PDF: {r.pdf ? <a className="text-navy-800 underline" href={r.pdf} target="_blank" rel="noreferrer">{r.pdf}</a> : <span className="text-amber-800">missing</span>}</div>
                        <div className="truncate">DOI: {r.doi || (r.doiUrl ? "record link" : <span className="text-muted">none</span>)}</div>
                      </Td>
                      <Td className="text-xs">
                        <StatusBadge status={r.outcome} />
                        {r.target && <p className="mt-1 text-muted">→ {r.target}</p>}
                        {r.detail.map((d: string) => <p key={d} className="text-muted">{d}</p>)}
                        {r.errors.map((d: string) => <p key={d} className="text-red-700">{d}</p>)}
                        {r.warnings.map((d: string) => <p key={d} className="text-amber-800">{d}</p>)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-line">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={autoPublish} onChange={(e) => setAutoPublish(e.target.checked)} />
                  Publish new publications immediately (generate permanent URLs now)
                </label>
                <Button onClick={doImport} disabled={!!busy}>{busy === "import" ? <Loader2 className="animate-spin" /> : <Upload />}3 · Confirm import</Button>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {!awaiting && data.mappingRows.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Original paper link → new article landing page</CardTitle>
            <p className="mt-1 text-xs text-muted">Every row of this file and the canonical publication it belongs to. New links appear once a publication is approved.</p>
          </CardHeader>
          <Table>
            <thead><tr><Th>Sheet / row</Th><Th>Title (from file)</Th><Th>Outcome</Th><Th>Article ID</Th><Th>Original paper link</Th><Th>New paper link</Th></tr></thead>
            <tbody>
              {data.mappingRows.map((r: any) => (
                <tr key={`${r.sheet}-${r.row}`}>
                  <Td className="whitespace-nowrap text-xs text-muted">{r.sheet} · {r.row}</Td>
                  <Td className="max-w-xs">{r.title || "—"}{r.errors?.map((e: string) => <p key={e} className="text-xs text-red-700">{e}</p>)}</Td>
                  <Td><StatusBadge status={r.matchType} /></Td>
                  <Td className="whitespace-nowrap text-xs">{r.articleId || "—"} {r.status && <StatusBadge status={r.status} />}</Td>
                  <Td className="max-w-[14rem] truncate text-xs">{r.originalPaperLink || "—"}</Td>
                  <Td className="max-w-[14rem] truncate text-xs">{r.newPaperLink ? <a className="text-navy-800 underline" href={r.newPaperLink} target="_blank" rel="noreferrer">{r.newPaperLink}</a> : "—"}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      {showRemove && <RemoveDialog id={id} fileName={b.original_file_name} impact={data.impact} onClose={() => setShowRemove(false)} />}
    </>
  );
}

function SheetMapper({ sheet, sample, value, confidence, options, onChange }: {
  sheet: any; sample: any[]; value: { include: boolean; columns: Record<string, string> }; confidence: Record<string, string>;
  options: { key: string; label: string }[]; onChange: (v: { include: boolean; columns: Record<string, string> }) => void;
}) {
  const used = useMemo(() => {
    const m: Record<string, number> = {};
    Object.values(value.columns).forEach((f) => f !== "ignore" && (m[f] = (m[f] || 0) + 1));
    return m;
  }, [value]);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={value.include} onChange={(e) => onChange({ ...value, include: e.target.checked })} />
          Worksheet “{sheet.name}”
        </label>
        <span className="text-xs text-muted">header on row {sheet.headerRow ?? "—"} · {sheet.rowCount} data rows</span>
        {!Object.values(value.columns).includes("title") && <Badge variant="danger">no title column mapped</Badge>}
      </div>
      {value.include && (
        <Table>
          <thead><tr><Th>Column in file</Th><Th>Sample values</Th><Th className="w-72">Maps to</Th></tr></thead>
          <tbody>
            {sheet.headers.map((h: string, i: number) => {
              const f = value.columns[i] ?? "ignore";
              const dup = f !== "ignore" && used[f] > 1;
              return (
                <tr key={i}>
                  <Td className="font-medium">{h}</Td>
                  <Td className="max-w-xs text-xs text-muted">
                    {sample.slice(0, 3).map((r: any, k: number) => <div key={k} className="truncate">{r.links?.[i] || r.cells[i] || "—"}</div>)}
                  </Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <Select value={f} onChange={(e) => onChange({ ...value, columns: { ...value.columns, [i]: e.target.value } })} aria-label={`Mapping for ${h}`}>
                        {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                      </Select>
                      {confidence[i] === "low" && <Badge variant="warning">uncertain</Badge>}
                      {dup && <Badge variant="danger">duplicate</Badge>}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </div>
  );
}

function RemoveDialog({ id, fileName, impact, onClose }: { id: string; fileName: string; impact: any; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [withdraw, setWithdraw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function remove() {
    setBusy(true);
    try {
      await api(`/api/admin/uploads/${id}`, { method: "DELETE", body: { confirmFileName: typed, withdrawOrphans: withdraw } });
      window.location.href = "/admin/uploads";
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="rm-title">
      <div className="w-full max-w-lg rounded-lg bg-white p-6">
        <h2 id="rm-title" className="flex items-center gap-2 font-sans text-lg font-bold text-red-800"><AlertTriangle className="size-5" />Remove upload batch</h2>
        <ul className="mt-4 space-y-1 text-sm">
          <li>{impact?.source_records ?? 0} source rows from this file will be deleted.</li>
          <li>{impact?.shared ?? 0} publication(s) also appear in other files and will <strong>not</strong> be affected.</li>
          <li>{impact?.unpublished_only_here ?? 0} unpublished publication(s) exist only in this file and will be deleted.</li>
          <li>{impact?.published_only_here ?? 0} published publication(s) exist only in this file. Their permanent URLs are kept.</li>
        </ul>
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={withdraw} onChange={(e) => setWithdraw(e.target.checked)} />
          Withdraw those published-only-here pages from public view
        </label>
        <Label className="mt-4">Type the file name to confirm</Label>
        <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={fileName} />
        {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" disabled={typed !== fileName || busy} onClick={remove}>{busy && <Loader2 className="animate-spin" />}Remove permanently</Button>
        </div>
      </div>
    </div>
  );
}
