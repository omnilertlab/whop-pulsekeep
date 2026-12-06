import type { ReactNode } from "react";

/**
 * Bento card shell — consistent surface depth for the landing grid:
 * raised surface, 1px top-edge highlight, hairline border, hover lift.
 * Purely presentational; layout spans are set by the caller.
 */
export default function BentoCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`edge-highlight min-w-0 rounded-xl border border-hairline bg-surface p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/15 hover:bg-surface2 ${className}`}
    >
      {children}
    </div>
  );
}
