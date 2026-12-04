import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { currentAdmin, type Session } from "./auth";
import { q1 } from "./db";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Ctx<P> = { params: Promise<P> };

/** Wraps an admin API handler: re-checks the session against the database and normalises errors. */
export function withAdmin<P = Record<string, string>>(
  handler: (req: Request, params: P, session: Session) => Promise<Response>
) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      const session = await currentAdmin();
      if (!session) throw new HttpError(401, "Authentication required");
      const admin = await q1("SELECT id FROM admin_users WHERE id=$1 AND is_active", [session.adminId]);
      if (!admin) throw new HttpError(401, "Administrator account is not active");
      const params = (ctx?.params ? await ctx.params : {}) as P;
      const res = await handler(req, params, session);
      // Any successful admin change refreshes the public site's cached data immediately.
      if (req.method !== "GET" && res.ok) revalidateTag("publications");
      res.headers.set("Cache-Control", "no-store");
      return res;
    } catch (e: any) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(e);
      const msg = /permanent|cannot be deleted/.test(e?.message || "") ? e.message : "Internal server error";
      return NextResponse.json({ error: msg }, { status: 500 });
    }
  };
}

export async function readJson<T = any>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
}

export function fileResponse(data: Buffer | Uint8Array, fileName: string, contentType: string) {
  const ascii = fileName.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    },
  });
}

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
