/**
 * Instant skeleton loaders — shown while Experience / Dashboard / Embed
 * fetch, so the page never sits on a bare "Loading…" line.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-md ${className}`} aria-hidden="true" />;
}

export function PageSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="animate-fade-up space-y-3 py-8" aria-label="Loading" role="status">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className="h-20 w-full" />
      ))}
    </div>
  );
}
