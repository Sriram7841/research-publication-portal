export type SP = Promise<Record<string, string | string[] | undefined>>;
export async function readParams(sp: SP, keys: string[]) {
  const s = await sp;
  const out: Record<string, string | undefined> = {};
  for (const k of keys) {
    const v = s[k];
    const str = Array.isArray(v) ? v[0] : v;
    out[k] = str && str.length <= 200 ? str : undefined;
  }
  return out;
}
export const FILTER_KEYS = ["q", "department", "academicYear", "year", "journal", "volume", "issue"];
