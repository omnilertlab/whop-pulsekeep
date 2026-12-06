import { BadgeCheck } from "lucide-react";
import Avatar from "./Avatar";
import { formatDate, formatMoney, type Win } from "../lib/api";

export default function WinCard({ win, showBadge = true }: { win: Win; showBadge?: boolean }) {
  return (
    <article className="edge-highlight rounded-xl border border-hairline bg-surface p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/15">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <Avatar name={win.member_display} size="sm" />
          <span className="whitespace-nowrap font-medium text-ink">{win.member_display}</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-muted">
            <BadgeCheck size={13} className="shrink-0 text-emerald" aria-hidden="true" />
            Verified Member · Day {win.tenure_days}
          </span>
        </div>
        {win.amount_cents !== null && win.amount_cents !== undefined ? (
          <span className="tnum shrink-0 rounded-full bg-emerald/10 px-2 py-0.5 text-sm font-semibold text-emerald">
            {formatMoney(win.amount_cents, win.currency ?? "usd")}
          </span>
        ) : null}
      </div>
      <h3 className="mt-2.5 text-[15px] font-semibold leading-snug text-ink">{win.title}</h3>
      {win.detail ? <p className="mt-1 text-sm leading-relaxed text-muted">{win.detail}</p> : null}
      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
        <span className="tnum">{formatDate(win.created_at)}</span>
        {showBadge ? (
          <span className="inline-flex items-center gap-1 font-medium text-emerald">
            <BadgeCheck size={12} aria-hidden="true" />
            Verified by PulseKeep
          </span>
        ) : null}
      </div>
    </article>
  );
}
