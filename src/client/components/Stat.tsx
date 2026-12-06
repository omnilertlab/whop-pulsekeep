import type { ReactNode } from "react";

type Tone = "default" | "emerald" | "amber" | "rose";

const TONE_TEXT: Record<Tone, string> = {
  default: "text-ink",
  emerald: "text-emerald",
  amber: "text-amber",
  rose: "text-rose",
};

export default function Stat({
  label,
  value,
  sub,
  tone = "default",
  icon,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: Tone;
  /** Optional leading icon (lucide). Existing callers pass none — interface unchanged. */
  icon?: ReactNode;
}) {
  return (
    <div className="edge-highlight rounded-xl border border-hairline bg-surface p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/15">
      <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted">
        {icon ? <span className="shrink-0 text-muted">{icon}</span> : null}
        <span className="min-w-0 truncate">{label}</span>
      </div>
      <div className={`tnum mt-1 text-2xl font-semibold leading-none ${TONE_TEXT[tone]}`}>{value}</div>
      {sub ? <div className="mt-1.5 text-xs leading-snug text-muted">{sub}</div> : null}
    </div>
  );
}
