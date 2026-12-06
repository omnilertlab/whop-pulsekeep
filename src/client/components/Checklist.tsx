import { Check } from "lucide-react";
import ProgressRing from "./ProgressRing";
import type { TrackStep } from "../lib/api";

export default function Checklist({
  steps,
  done,
  onToggle,
  disabled = false,
}: {
  steps: TrackStep[];
  done: Record<string, string>;
  onToggle: (stepId: string, nextDone: boolean) => void;
  disabled?: boolean;
}) {
  const doneCount = steps.filter((s) => done[s.id]).length;
  const fraction = steps.length ? doneCount / steps.length : 0;
  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <ProgressRing
          fraction={fraction}
          size={52}
          stroke={5}
          label={`${doneCount}/${steps.length}`}
          ariaLabel={`${doneCount} of ${steps.length} checklist steps done`}
        />
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">7-Day Quick-Win Checklist</h2>
          <p className="mt-0.5 text-sm text-muted">
            {doneCount === steps.length && steps.length > 0
              ? "All 7 days done — you're activated."
              : "One concrete action a day. Your first completion marks you activated."}
          </p>
        </div>
      </div>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface">
        <div
          className="h-full rounded-full bg-emerald transition-all duration-500"
          style={{ width: `${fraction * 100}%` }}
        />
      </div>
      <ul className="space-y-2">
        {steps.map((step) => {
          const isDone = Boolean(done[step.id]);
          return (
            <li
              key={step.id}
              className={`rounded-lg border bg-surface transition-all duration-200 ${
                isDone ? "border-emerald/30" : "border-hairline hover:border-white/15"
              }`}
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggle(step.id, !isDone)}
                className="flex w-full items-start gap-3 p-3.5 text-left disabled:opacity-60"
                aria-pressed={isDone}
              >
                <span
                  className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-200 ${
                    isDone ? "border-emerald bg-emerald text-[#09090B]" : "border-hairline text-transparent"
                  }`}
                >
                  <Check size={12} strokeWidth={3} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`text-sm font-semibold ${isDone ? "text-muted line-through" : "text-ink"}`}>
                      {step.title}
                    </span>
                    <span className="tnum rounded bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-muted">
                      Day {step.day}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-sm leading-relaxed text-muted">{step.detail}</span>
                  {step.resource_url ? (
                    <span className="mt-1 block truncate text-sm text-emerald">{step.resource_url}</span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
