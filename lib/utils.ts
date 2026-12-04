import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export function formatDate(d: string | Date | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}
export function authorNames(authors: { name: string; order: number }[] | null | undefined) {
  return (authors || []).slice().sort((a, b) => a.order - b.order).map((a) => a.name);
}
