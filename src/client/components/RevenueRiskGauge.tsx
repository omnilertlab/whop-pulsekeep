import { useEffect, useState } from "react";
import { formatMoney } from "../lib/api";

/**
 * Revenue-at-Risk donut: recovered (emerald) vs still at risk (rose).
 * Recovered dollars are counted only — a member acted after a PulseKeep
 * touch. No estimated savings are ever shown as recovered.
 * Ring animates in on mount and scales down cleanly at 390px.
 */
export default function RevenueRiskGauge({
  atRiskCents,
  recoveredCents,
  currency = "usd",
}: {
  atRiskCents: number;
  recoveredCents: number;
  currency?: string;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(t);
  }, []);
  const total = atRiskCents + recoveredCents;
  const recoveredShare = total > 0 ? recoveredCents / total : 0;
  const shownShare = mounted ? recoveredShare : 0;
  const R = 52;
  const C = 2 * Math.PI * R;
  return (
    <div className="edge-highlight flex flex-col gap-4 rounded-xl border border-hairline bg-surface p-4 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-5">
      <div className="relative h-[104px] w-[104px] shrink-0 sm:h-[120px] sm:w-[120px]">
        <svg
          viewBox="0 0 120 120"
          className="h-full w-full"
          role="img"
          aria-label={`Recovered ${formatMoney(recoveredCents, currency)} of ${formatMoney(total, currency)} at risk`}
        >
          <circle cx="60" cy="60" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
          {atRiskCents > 0 ? (
            <circle
              cx="60"
              cy="60"
              r={R}
              fill="none"
              stroke="#F43F5E"
              strokeWidth="10"
              strokeDasharray={`${C * (1 - shownShare)} ${C}`}
              strokeDashoffset={C * 0.25}
              transform="rotate(90 60 60)"
              strokeLinecap="round"
              className="transition-all duration-700 ease-out"
            />
          ) : null}
          {recoveredCents > 0 ? (
            <circle
              cx="60"
              cy="60"
              r={R}
              fill="none"
              stroke="#10B981"
              strokeWidth="10"
              strokeDasharray={`${C * shownShare} ${C}`}
              strokeDashoffset={C * 0.25 - C * (1 - shownShare)}
              transform="rotate(90 60 60)"
              strokeLinecap="round"
              className="transition-all duration-700 ease-out"
            />
          ) : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="tnum text-lg font-semibold leading-none text-ink">
            {total > 0 ? `${Math.round(recoveredShare * 100)}%` : "—"}
          </span>
          <span className="mt-1 text-[11px] text-muted">recovered</span>
        </div>
      </div>
      <div className="min-w-0 space-y-2.5 text-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-rose" aria-hidden="true" />
            <span className="text-muted">Still at risk</span>
          </div>
          <div className="tnum ml-4 text-base font-semibold text-ink">{formatMoney(atRiskCents, currency)}/mo</div>
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald" aria-hidden="true" />
            <span className="text-muted">Recovered — counted only</span>
          </div>
          <div className="tnum ml-4 text-base font-semibold text-emerald">{formatMoney(recoveredCents, currency)}</div>
        </div>
        <p className="text-xs leading-relaxed text-muted">
          Recovered counts only when a member acts after a PulseKeep touch. No estimated savings.
        </p>
      </div>
    </div>
  );
}
