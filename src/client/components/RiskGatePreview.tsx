// [revenue] Free-plan radar gate — the upgrade hook where ROI is obvious.
// A Free hub sees its LIVE at-risk count + dollars (real numbers from the
// dashboard API, never invented) and clicks to unlock the named radar +
// 1-click 3DS rescue on Pro $29/mo. Member names, amounts per row and
// recovery links stay hidden until Pro.

import { formatCount, formatMoney } from "../lib/api";

export default function RiskGatePreview({
  openCount,
  totalCents,
  currency,
  onUpgrade,
}: {
  openCount: number;
  totalCents: number;
  currency?: string;
  onUpgrade: () => void;
}) {
  return (
    <div className="rounded-lg border border-amber/30 bg-amber/10 p-4">
      <p className="text-sm font-semibold text-amber">
        {formatCount(openCount)} member{openCount === 1 ? "" : "s"} ·{" "}
        {formatMoney(totalCents, currency ?? "usd")} at risk right now
      </p>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        That is live revenue from your own hub — failed payments, bank confirmations waiting on
        members, and cancellations already scheduled. Pro names every member, prices each row,
        and gives you the 1-click rescue link for each one.
      </p>
      <button
        type="button"
        onClick={onUpgrade}
        className="mt-3 rounded-md bg-emerald px-4 py-2 text-sm font-semibold text-[#09090B] hover:opacity-90"
      >
        Unlock the named radar — Pro $29/mo
      </button>
    </div>
  );
}
