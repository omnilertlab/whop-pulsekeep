import { useState } from "react";
import { Calculator } from "lucide-react";
import { TIERS } from "../../shared/tiers";

/**
 * ROI calculator — slider-based, illustrative only. Numbers are the
 * seller's own inputs; nothing is pre-filled as a promise. PulseKeep
 * counts recovered revenue only when a member acts after a PulseKeep
 * touch — no estimated savings.
 */
function Slider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
        <span className="tnum text-sm font-semibold text-ink">{format(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2"
        aria-label={label}
      />
      <span className="mt-1 flex justify-between text-[11px] text-muted">
        <span className="tnum">{format(min)}</span>
        <span className="tnum">{format(max)}</span>
      </span>
    </label>
  );
}

export default function RoiCalculator() {
  const [members, setMembers] = useState(120);
  const [price, setPrice] = useState(49);
  const [churnPct, setChurnPct] = useState(8);
  const [recoverPct, setRecoverPct] = useState(20);

  const mrr = members * price;
  const atRisk = mrr * (churnPct / 100);
  const recovered = atRisk * (recoverPct / 100);
  const cost = TIERS.pro.price;
  const net = recovered - cost;

  const results = [
    { label: "Monthly revenue", value: mrr, tone: "text-ink" },
    { label: "Revenue at risk / mo", value: atRisk, tone: "text-rose" },
    { label: `Recovered at ${recoverPct}% / mo`, value: recovered, tone: "text-emerald" },
    { label: `After Pro ($${cost}/mo)`, value: net, tone: net >= 0 ? "text-emerald" : "text-rose", signed: true },
  ];

  return (
    <div className="edge-highlight rounded-xl border border-hairline bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald/10 text-emerald">
          <Calculator size={18} aria-hidden="true" />
        </span>
        <div>
          <h3 className="text-base font-semibold text-ink">What is at-risk revenue worth to you?</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Your numbers, your churn. Drag any slider — the maths updates live.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <Slider label="Paying members" value={members} min={10} max={1000} step={10} format={(v) => `${v}`} onChange={setMembers} />
        <Slider label="Price / member / month" value={price} min={5} max={200} step={1} format={(v) => `$${v}`} onChange={setPrice} />
        <Slider label="Monthly churn" value={churnPct} min={0} max={30} step={1} format={(v) => `${v}%`} onChange={setChurnPct} />
        <Slider label="Recovery rate" value={recoverPct} min={0} max={50} step={1} format={(v) => `${v}%`} onChange={setRecoverPct} />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {results.map((r) => (
          <div key={r.label} className="rounded-lg border border-hairline bg-canvas p-3.5">
            <div className="text-xs text-muted">{r.label}</div>
            <div className={`tnum mt-1 text-xl font-semibold leading-none ${r.tone}`}>
              {r.signed && r.value >= 0 ? "+" : r.signed ? "−" : ""}$
              {Math.abs(r.value).toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted">
        Illustrative estimate based on the numbers you enter. PulseKeep never reports estimated savings as
        recovered revenue — recovered dollars are counted only when a member acts after a PulseKeep touch.
      </p>
    </div>
  );
}
