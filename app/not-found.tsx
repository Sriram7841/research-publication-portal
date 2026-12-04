import Link from "next/link";
export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center">
      <h1 className="text-3xl font-bold text-navy-900">Page not found</h1>
      <p className="mt-3 text-muted">The article or page you requested is not available.</p>
      <Link href="/publications" className="mt-6 inline-block text-navy-800 underline">Browse all publications</Link>
    </div>
  );
}
