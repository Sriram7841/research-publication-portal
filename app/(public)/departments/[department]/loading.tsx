// Shown instantly while a public page loads.
export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse px-4 py-10" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-64 rounded bg-paper" />
      <div className="mt-6 h-24 rounded-lg bg-paper" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="mt-5 rounded-2xl border border-line p-6">
          <div className="h-5 w-32 rounded-full bg-paper" />
          <div className="mt-4 h-6 w-3/4 rounded bg-paper" />
          <div className="mt-3 h-4 w-1/2 rounded bg-paper" />
          <div className="mt-6 h-16 rounded bg-paper" />
        </div>
      ))}
    </div>
  );
}
