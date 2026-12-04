// Bridge to the Python (pandas + openpyxl) Excel engine.
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config";

const ENGINE = path.join(process.cwd(), "excel_engine", "engine.py");

export async function runEngine<T = any>(command: string, payload: object, timeoutMs = 120_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const p = spawn(config.pythonBin, ["-I", ENGINE, command], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      p.kill("SIGKILL");
      reject(new Error("Excel engine timed out"));
    }, timeoutMs);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`Could not start Python (${config.pythonBin}): ${e.message}`));
    });
    p.on("close", () => {
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(out);
        if (parsed.error) return reject(new Error(parsed.error));
        resolve(parsed);
      } catch {
        reject(new Error(`Excel engine failed: ${err.slice(-500) || out.slice(-500)}`));
      }
    });
    p.stdin.end(JSON.stringify(payload));
  });
}

export async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "rp-"));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export async function writeTemp(dir: string, ext: string, data: Buffer) {
  const p = path.join(dir, `${crypto.randomUUID()}.${ext}`);
  await fs.writeFile(p, data);
  return p;
}

export type InspectResult = {
  fileType: string;
  warnings: string[];
  sheets: {
    name: string;
    headerRow: number | null;
    headers: string[];
    rowCount: number;
    rows: { row: number; cells: (string | null)[]; links: Record<string, string> }[];
  }[];
};

export async function inspectFile(data: Buffer, ext: string): Promise<InspectResult> {
  return withTempDir(async (dir) => {
    const p = await writeTemp(dir, ext, data);
    return runEngine<InspectResult>("inspect", { path: p, ext });
  });
}

/** Validate an upload by extension, size and magic bytes before anything parses it. */
export function validateUpload(name: string, data: Buffer): { ext: "xlsx" | "xls" | "csv" } {
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (!["xlsx", "xls", "csv"].includes(ext)) throw new Error("Unsupported file type (allowed: .xlsx, .xls, .csv)");
  if (data.length === 0) throw new Error("File is empty");
  if (data.length > config.maxUploadBytes) throw new Error(`File exceeds ${Math.round(config.maxUploadBytes / 1048576)} MB limit`);
  const head = data.subarray(0, 8);
  if (ext === "xlsx" && !(head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04))
    throw new Error("File content is not a valid .xlsx workbook");
  if (ext === "xls" && !head.equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])))
    throw new Error("File content is not a valid .xls workbook");
  if (ext === "csv" && data.subarray(0, 8192).includes(0)) throw new Error("CSV file contains binary data");
  return { ext: ext as any };
}
