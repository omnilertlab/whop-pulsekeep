import { Inbox } from "lucide-react";
import type { ReactNode } from "react";

export default function EmptyState({
  title,
  body,
  actionLabel,
  onAction,
  icon,
}: {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Optional icon; defaults to an inbox glyph. Existing callers pass none. */
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-hairline bg-surface/50 px-4 py-10 text-center">
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-surface text-muted">
        {icon ?? <Inbox size={18} aria-hidden="true" />}
      </div>
      <p className="mt-3 text-base font-semibold text-ink">{title}</p>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted">{body}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-md bg-emerald px-3 py-2 text-sm font-semibold text-[#09090B] transition-opacity hover:opacity-90"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
