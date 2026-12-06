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
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: Tone;
}) {
  return (
    <div className="rounded-lg border border-hairline bg-surface p-3.5">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className={`tnum mt-1 text-2xl font-semibold leading-none ${TONE_TEXT[tone]}`}>{value}</div>
      {sub ? <div className="mt-1.5 text-xs leading-snug text-muted">{sub}</div> : null}
    </div>
  );
}
