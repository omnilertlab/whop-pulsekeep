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
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-ink">7-Day Quick-Win Checklist</h2>
        <span className="tnum text-sm text-muted">
          {doneCount} / {steps.length} done
        </span>
      </div>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface">
        <div
          className="h-full rounded-full bg-emerald transition-all"
          style={{ width: `${steps.length ? (doneCount / steps.length) * 100 : 0}%` }}
        />
      </div>
      <ul className="space-y-2">
        {steps.map((step) => {
          const isDone = Boolean(done[step.id]);
          return (
            <li key={step.id} className="rounded-lg border border-hairline bg-surface">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggle(step.id, !isDone)}
                className="flex w-full items-start gap-3 p-3.5 text-left disabled:opacity-60"
                aria-pressed={isDone}
              >
                <span
                  className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                    isDone ? "border-emerald bg-emerald text-[#09090B]" : "border-hairline text-transparent"
                  }`}
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="M2 6.5 4.8 9 10 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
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
