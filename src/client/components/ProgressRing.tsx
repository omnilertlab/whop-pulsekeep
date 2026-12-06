/**
 * SVG progress ring — used for activation progress (checklist), the hero
 * preview, and anywhere a completion share needs to read at a glance.
 * `fraction` is 0..1. Label in the centre is optional.
 */
export default function ProgressRing({
  fraction,
  size = 64,
  stroke = 6,
  tone = "emerald",
  label,
  sublabel,
  ariaLabel,
}: {
  fraction: number;
  size?: number;
  stroke?: number;
  tone?: "emerald" | "amber" | "rose";
  label?: string;
  sublabel?: string;
  ariaLabel?: string;
}) {
  const clamped = Math.max(0, Math.min(1, fraction));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = tone === "amber" ? "#F59E0B" : tone === "rose" ? "#F43F5E" : "#10B981";
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={ariaLabel ?? `${Math.round(clamped * 100)}% complete`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * clamped} ${c}`}
          className="transition-all duration-500 ease-out"
        />
      </svg>
      {(label ?? sublabel) ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          {label ? <span className="tnum text-sm font-bold text-ink">{label}</span> : null}
          {sublabel ? <span className="mt-0.5 text-[10px] text-muted">{sublabel}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
