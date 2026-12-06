import { useState } from "react";
import { TIERS } from "../../shared/tiers";

/**
 * ROI calculator (mechanic borrowed from the Email M&A listing, numbers are
 * the seller's own inputs — nothing pre-filled as a promise).
 * Illustrative estimate only; PulseKeep counts recovered revenue only when a
 * member acts after a PulseKeep touch — no estimated savings.
 */
function num(v: string, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export default function RoiCalculator() {
  const [members, setMembers] = useState("120");
  const [price, setPrice] = useState("49");
  const [churnPct, setChurnPct] = useState("8");
  const [recoverPct, setRecoverPct] = useState("20");

  const m = num(members, 120);
  const p = num(price, 49);
  const churn = num(churnPct, 8) / 100;
  const recover = num(recoverPct, 20) / 100;

  const mrr = m * p;
  const atRisk = mrr * churn;
  const recovered = atRisk * recover;
  const cost = TIERS.pro.price;
  const net = recovered - cost;

  const inputCls =
    "tnum w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:border-emerald focus:outline-none";
  const labelCls = "mb-1 block text-xs font-medium uppercase tracking-wide text-muted";

  return (
    <div className="rounded-xl border border-hairline bg-surface p-5">
      <h3 className="text-base font-semibold text-ink">What is at-risk revenue worth to you?</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Your numbers, your churn. Change any input — the maths updates live.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label>
          <span className={labelCls}>Paying members</span>
          <input type="number" min={0} value={members} onChange={(e) => setMembers(e.target.value)} className={inputCls} inputMode="numeric" />
        </label>
        <label>
          <span className={labelCls}>Price / member / mo ($)</span>
          <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} inputMode="decimal" />
        </label>
        <label>
          <span className={labelCls}>Monthly churn (%)</span>
          <input type="number" min={0} max={100} value={churnPct} onChange={(e) => setChurnPct(e.target.value)} className={inputCls} inputMode="decimal" />
        </label>
        <label>
          <span className={labelCls}>Recovery rate (%)</span>
          <input type="number" min={0} max={100} value={recoverPct} onChange={(e) => setRecoverPct(e.target.value)} className={inputCls} inputMode="decimal" />
        </label>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <div className="text-xs text-muted">Monthly revenue</div>
          <div className="tnum mt-0.5 text-lg font-semibold text-ink">
            ${mrr.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">Revenue at risk / mo</div>
          <div className="tnum mt-0.5 text-lg font-semibold text-rose">
            ${atRisk.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">Recovered at {Math.round(recover * 100)}% / mo</div>
          <div className="tnum mt-0.5 text-lg font-semibold text-emerald">
            ${recovered.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted">After Pro (${cost}/mo)</div>
          <div className={`tnum mt-0.5 text-lg font-semibold ${net >= 0 ? "text-emerald" : "text-rose"}`}>
            {net >= 0 ? "+" : "−"}${Math.abs(net).toLocaleString("en-US", { maximumFractionDigits: 0 })}
          </div>
        </div>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted">
        Illustrative estimate based on the numbers you enter. PulseKeep never reports estimated savings as
        recovered revenue — recovered dollars are counted only when a member acts after a PulseKeep touch.
      </p>
    </div>
  );
}
