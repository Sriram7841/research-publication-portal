// Cached public reads: pages render from memory instead of querying the database on every visit.
// Any admin change calls revalidateTag(PUBLIC_TAG) (see lib/api.ts), so updates appear immediately.
import { unstable_cache } from "next/cache";
import { allPublicSlugs, publicBySlug, publicFacets, publicSearch, publicStats } from "./publications";
import { q } from "./db";

export const PUBLIC_TAG = "publications";
const opts = { tags: [PUBLIC_TAG], revalidate: 300 };

export const cachedSearch = unstable_cache(publicSearch, ["public-search"], opts);
export const cachedFacets = unstable_cache(publicFacets, ["public-facets"], opts);
export const cachedStats = unstable_cache(publicStats, ["public-stats"], opts);
export const cachedBySlug = unstable_cache(publicBySlug, ["public-by-slug"], opts);
export const cachedSlugs = unstable_cache(allPublicSlugs, ["public-slugs"], opts);
export const cachedArchive = unstable_cache(
  () =>
    q<{ journal: string; volume: string | null; issue: string | null; year: number | null; n: number }>(
      `SELECT coalesce(journal_name, 'Journal not specified') journal, volume, issue, max(publication_year) AS year, count(*)::int n
       FROM public_publications GROUP BY 1,2,3 ORDER BY 1, year DESC NULLS LAST, volume DESC NULLS LAST, issue DESC NULLS LAST`
    ),
  ["public-archive"],
  opts
);
