import { formatDate, formatMoney, type Win } from "../lib/api";

export default function WinCard({ win, showBadge = true }: { win: Win; showBadge?: boolean }) {
  return (
    <article className="rounded-lg border border-hairline bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald/15 text-emerald">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 6.5 4.8 9 10 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="whitespace-nowrap font-medium text-ink">{win.member_display}</span>
          <span className="text-muted">·</span>
          <span className="whitespace-nowrap text-muted">Verified Member · Day {win.tenure_days}</span>
        </div>
        {win.amount_cents !== null && win.amount_cents !== undefined ? (
          <span className="tnum shrink-0 text-sm font-semibold text-emerald">
            {formatMoney(win.amount_cents, win.currency ?? "usd")}
          </span>
        ) : null}
      </div>
      <h3 className="mt-2.5 text-[15px] font-semibold leading-snug text-ink">{win.title}</h3>
      {win.detail ? <p className="mt-1 text-sm leading-relaxed text-muted">{win.detail}</p> : null}
      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
        <span className="tnum">{formatDate(win.created_at)}</span>
        {showBadge ? <span className="text-emerald">Verified by PulseKeep</span> : null}
      </div>
    </article>
  );
}
