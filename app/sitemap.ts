import type { MetadataRoute } from "next";
import { allPublicSlugs, publicFacets } from "@/lib/publications";
import { config } from "@/lib/config";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = config.siteUrl || "";
  const [slugs, facets] = await Promise.all([allPublicSlugs(), publicFacets()]);
  const fixed = ["", "/publications", "/departments", "/academic-years", "/archives", "/about", "/contact"].map((p) => ({ url: `${base}${p}` }));
  return [
    ...fixed,
    ...facets.departments.map((d) => ({ url: `${base}/departments/${encodeURIComponent(d.v)}` })),
    ...facets.academicYears.map((d) => ({ url: `${base}/academic-years/${encodeURIComponent(d.v)}` })),
    ...slugs.map((s) => ({ url: `${base}/papers/${s.article_slug}`, lastModified: new Date(s.updated_at) })),
  ];
}
