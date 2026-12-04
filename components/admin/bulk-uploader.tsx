"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { CheckCircle2, FileSpreadsheet, Loader2, UploadCloud, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type Item = {
  key: string; file: File; progress: number; state: "queued" | "uploading" | "processing" | "done" | "error";
  error?: string; id?: string; records?: number; sheets?: number; previouslyUploaded?: string | null;
};
const ALLOWED = /\.(xlsx|xls|csv)$/i;

function uploadOne(item: Item, onProgress: (p: number) => void): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const fd = new FormData();
    fd.append("files", item.file);
    xhr.open("POST", "/api/admin/uploads");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let d: any = {};
      try { d = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status === 401) return reject(new Error("Session expired — sign in again"));
      if (xhr.status >= 400) return reject(new Error(d.error || `Upload failed (${xhr.status})`));
      resolve(d.results?.[0]);
    };
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.send(fd);
  });
}

export function BulkUploader() {
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const [running, setRunning] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const update = (key: string, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  function add(files: FileList | File[]) {
    const next: Item[] = [];
    for (const f of Array.from(files)) {
      const key = `${f.name}-${f.size}-${f.lastModified}`;
      if (items.some((i) => i.key === key)) continue;
      const bad = !ALLOWED.test(f.name) ? "Unsupported type (use .xlsx, .xls or .csv)" : f.size > 20 * 1024 * 1024 ? "Larger than 20 MB" : undefined;
      next.push({ key, file: f, progress: 0, state: bad ? "error" : "queued", error: bad });
    }
    setItems((xs) => [...xs, ...next]);
  }

  async function start() {
    setRunning(true);
    const queue = items.filter((i) => i.state === "queued");
    const worker = async () => {
      while (queue.length) {
        const it = queue.shift()!;
        update(it.key, { state: "uploading" });
        try {
          const r = await uploadOne(it, (p) => update(it.key, { progress: p, state: p >= 100 ? "processing" : "uploading" }));
          if (!r?.ok) update(it.key, { state: "error", error: r?.error || "Could not read file", id: r?.id });
          else update(it.key, { state: "done", progress: 100, id: r.id, records: r.records, sheets: r.sheets, previouslyUploaded: r.previouslyUploaded });
        } catch (e: any) {
          update(it.key, { state: "error", error: e.message });
        }
      }
    };
    await Promise.all([worker(), worker()]);
    setRunning(false);
  }

  const queued = items.filter((i) => i.state === "queued").length;
  return (
    <div className="space-y-6">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        onClick={() => input.current?.click()}
        role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && input.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-14 text-center transition-colors ${drag ? "border-navy-700 bg-navy-50" : "border-line bg-white hover:border-navy-600"}`}>
        <UploadCloud className="size-10 text-navy-700" />
        <p className="mt-3 font-medium text-navy-900">Drag and drop Excel files here, or click to choose</p>
        <p className="mt-1 text-xs text-muted">.xlsx, .xls, .csv · up to 20 MB each · multiple files allowed</p>
        <input ref={input} type="file" multiple accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
      </div>

      {items.length > 0 && (
        <Card>
          <ul className="divide-y divide-line">
            {items.map((i) => (
              <li key={i.key} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <FileSpreadsheet className="size-5 shrink-0 text-navy-700" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{i.file.name} <span className="font-normal text-muted">({(i.file.size / 1024).toFixed(0)} KB)</span></p>
                  {(i.state === "uploading" || i.state === "processing") && (
                    <div className="mt-1.5 h-1.5 w-full max-w-sm overflow-hidden rounded bg-line">
                      <div className="h-full bg-navy-700 transition-all" style={{ width: `${i.progress}%` }} />
                    </div>
                  )}
                  {i.state === "done" && (
                    <p className="text-xs text-muted">
                      {i.sheets} worksheet{i.sheets === 1 ? "" : "s"} · {i.records} data rows detected
                      {i.previouslyUploaded && " · identical file uploaded before (duplicates will be linked, not re-created)"}
                    </p>
                  )}
                  {i.error && <p className="text-xs text-red-700">{i.error}</p>}
                </div>
                <span className="flex items-center gap-1.5 text-xs">
                  {i.state === "queued" && <span className="text-muted">Ready</span>}
                  {i.state === "uploading" && <><Loader2 className="size-3.5 animate-spin" />Uploading {i.progress}%</>}
                  {i.state === "processing" && <><Loader2 className="size-3.5 animate-spin" />Reading workbook…</>}
                  {i.state === "done" && <><CheckCircle2 className="size-4 text-emerald-700" /><Link className="font-medium text-navy-800 hover:underline" href={`/admin/uploads/${i.id}`}>Review mapping →</Link></>}
                  {i.state === "error" && <><XCircle className="size-4 text-red-700" />{i.id ? <Link className="text-navy-800 hover:underline" href={`/admin/uploads/${i.id}`}>Details</Link> : "Rejected"}</>}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
            <Button variant="outline" onClick={() => setItems([])} disabled={running}>Clear list</Button>
            <Button onClick={start} disabled={running || queued === 0}>
              {running ? <><Loader2 className="animate-spin" />Uploading…</> : `Upload ${queued} file${queued === 1 ? "" : "s"}`}
            </Button>
          </div>
        </Card>
      )}
      <p className="text-xs text-muted">
        Nothing is published during upload. Each file is stored unmodified, its worksheets and columns are detected, and you then confirm
        the mapping, preview the result and confirm the import.
      </p>
    </div>
  );
}
