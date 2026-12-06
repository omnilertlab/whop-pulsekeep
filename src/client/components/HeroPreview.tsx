import { useState } from "react";
import { BadgeCheck, Check, RotateCcw, Send } from "lucide-react";
import Avatar from "./Avatar";
import ProgressRing from "./ProgressRing";
import WinCard from "./WinCard";
import { navigate } from "../App";
import { DEMO_COMPANIES } from "../lib/demo";
import { PRESETS } from "../../shared/presets";
import { formatMoney } from "../lib/api";

/**
 * Live, interactive app preview for the landing hero — a Whop-framed window
 * showing the real member flow on demo data: 7-day activation progress,
 * a Verified Win card that pops in when the checklist completes, and a
 * live Revenue-at-Risk row with a 1-click rescue. Everything here is
 * clickable; nothing calls the API.
 */
export default function HeroPreview() {
  const company = DEMO_COMPANIES[0];
  const steps = PRESETS.trading.steps.slice(0, 3);
  const win = company.wins[0];
  const rescue = company.risk[0];

  const [done, setDone] = useState<Record<string, boolean>>(() => ({
    [steps[0].id]: true,
    [steps[1].id]: true,
  }));
  const [rescued, setRescued] = useState(false);

  const doneCount = steps.filter((s) => done[s.id]).length;
  const complete = doneCount === steps.length;

  function reset() {
    setDone({ [steps[0].id]: true, [steps[1].id]: true });
    setRescued(false);
  }

  return (
    <div className="edge-highlight overflow-hidden rounded-xl border border-hairline bg-[#0E0E11] shadow-2xl shadow-black/60">
      {/* Window chrome — Whop frame. */}
      <div className="flex items-center gap-2 border-b border-hairline bg-surface px-3.5 py-2.5">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        </span>
        <span className="ml-1 min-w-0 flex-1 truncate rounded-md bg-canvas px-2.5 py-1 text-xs text-muted">
          whop.com/hubs/northside-trading
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald/10 px-2 py-0.5 text-[11px] font-semibold text-emerald">
          <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-emerald" aria-hidden="true" />
          LIVE
        </span>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {/* Member + activation progress. */}
        <div className="flex items-center gap-3">
          <Avatar name={company.memberDisplay} size="md" />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-ink">
              {company.memberDisplay}
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald">
                <BadgeCheck size={13} aria-hidden="true" />
                Verified Member · Day {company.tenureDays}
              </span>
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {company.title} — 7-day quick-win checklist
            </p>
          </div>
          <ProgressRing
            fraction={doneCount / steps.length}
            size={52}
            stroke={5}
            label={`${doneCount}/${steps.length}`}
            ariaLabel={`${doneCount} of ${steps.length} activation steps done`}
          />
        </div>

        {/* Interactive checklist — click a step. */}
        <ul className="space-y-1.5">
          {steps.map((step) => {
            const isDone = Boolean(done[step.id]);
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => setDone((d) => ({ ...d, [step.id]: !d[step.id] }))}
                  className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-all duration-200 ${
                    isDone ? "border-emerald/30 bg-emerald/5" : "border-hairline bg-surface hover:border-white/15"
                  }`}
                  aria-pressed={isDone}
                >
                  <span
                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-200 ${
                      isDone ? "border-emerald bg-emerald text-[#09090B]" : "border-hairline text-transparent"
                    }`}
                  >
                    <Check size={12} strokeWidth={3} aria-hidden="true" />
                  </span>
                  <span className={`min-w-0 flex-1 text-sm font-medium ${isDone ? "text-muted line-through" : "text-ink"}`}>
                    {step.title}
                  </span>
                  <span className="tnum shrink-0 text-[11px] text-muted">Day {step.day}</span>
                </button>
              </li>
            );
          })}
        </ul>

        {/* Win card pops in when the checklist completes. */}
        {complete ? (
          <div className="animate-pop-in">
            <WinCard win={win} />
            <p className="mt-2 text-center text-xs font-medium text-emerald">
              Checklist complete — {company.memberDisplay} is activated.
            </p>
          </div>
        ) : (
          <p className="text-center text-xs text-muted">
            Finish the last step above — watch the verified win appear.
          </p>
        )}

        {/* Live risk row with 1-click rescue. */}
        <div className="rounded-lg border border-rose/30 bg-rose/5 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-rose">1 payment needs action</p>
            <span className="tnum text-sm font-semibold text-ink">
              {formatMoney(rescue.amount_cents, rescue.currency ?? "usd")}
              <span className="ml-1 font-normal text-muted">/ mo</span>
            </span>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {rescue.member_display}’s bank is waiting on a confirmation. One click sends the rescue link
            inside the hub — no email chase.
          </p>
          <button
            type="button"
            onClick={() => setRescued(true)}
            disabled={rescued}
            className={`mt-2.5 inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition-opacity ${
              rescued ? "bg-emerald/15 text-emerald" : "bg-rose text-white hover:opacity-90"
            }`}
          >
            {rescued ? (
              <>
                <Check size={14} aria-hidden="true" />
                Rescue link sent
              </>
            ) : (
              <>
                <Send size={14} aria-hidden="true" />
                Send the 1-click rescue
              </>
            )}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-hairline pt-3">
          <button
            type="button"
            onClick={() => navigate("/demo")}
            className="text-sm font-medium text-emerald transition-opacity hover:opacity-80"
          >
            Open the full live demo →
          </button>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-ink"
          >
            <RotateCcw size={12} aria-hidden="true" />
            Replay
          </button>
        </div>
        <p className="text-center text-[11px] text-muted">Demo data from the Northside Trading hub.</p>
      </div>
    </div>
  );
}
