import { formatDate, formatMoney, type RiskEvent, type RiskKind } from "../lib/api";

export const RISK_LABELS: Record<RiskKind, string> = {
  payment_failed: "Failed payment",
  requires_action: "3DS action required",
  cancel_at_period_end: "Cancelling at period end",
  silent_member: "Silent member",
  trial_ending: "Trial ending",
  payment_recovered: "Payment recovered",
};

const RISK_TONE: Record<RiskKind, "rose" | "amber" | "emerald"> = {
  payment_failed: "rose",
  requires_action: "rose",
  cancel_at_period_end: "amber",
  silent_member: "amber",
  trial_ending: "amber",
  payment_recovered: "emerald",
};

/** One-line rescue playbook per risk kind (Scale feature — shown only when enabled). */
export const RISK_PLAYBOOKS: Record<RiskKind, string> = {
  payment_failed:
    "Playbook: send the in-app recovery nudge today, then retry the card in 48h. Most declines clear on the member updating the card — the recovery link does the work.",
  requires_action:
    "Playbook: this member's bank is waiting on a 3DS confirmation. Send the recovery link now — every hour of delay lowers the chance the payment clears.",
  cancel_at_period_end:
    "Playbook: open a conversation before access ends. Ask what changed, offer the pause or the win they missed — do not pitch a discount first.",
  silent_member:
    "Playbook: the member joined but never activated. Point them at Day 1 of the checklist — activation is the cheapest save there is.",
  trial_ending:
    "Playbook: remind them what they got from the trial and what happens on day 1 of paid. One concrete win beats a generic reminder.",
  payment_recovered:
    "Playbook: recovered — counted because the member acted after a PulseKeep touch. No further action.",
};

export default function RiskRow({
  risk,
  playbooksEnabled,
  onDismiss,
  onUpgrade,
}: {
  risk: RiskEvent;
  playbooksEnabled: boolean;
  onDismiss: (id: string) => void;
  onUpgrade: () => void;
}) {
  const tone = RISK_TONE[risk.kind];
  const toneClass = tone === "rose" ? "text-rose" : tone === "amber" ? "text-amber" : "text-emerald";
  const dotClass = tone === "rose" ? "bg-rose" : tone === "amber" ? "bg-amber" : "bg-emerald";
  return (
    <li className="rounded-lg border border-hairline bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
          <span className={`text-sm font-semibold ${toneClass}`}>{RISK_LABELS[risk.kind]}</span>
          <span className="text-sm text-muted">{risk.member_display ?? risk.user_id ?? "Member"}</span>
        </div>
        <span className="tnum text-sm font-semibold text-ink">
          {formatMoney(risk.amount_cents, risk.currency ?? "usd")}
          <span className="ml-1 font-normal text-muted">/ mo</span>
        </span>
      </div>
      {risk.failure_message ? (
        <p className="mt-2 text-sm leading-relaxed text-muted">{risk.failure_message}</p>
      ) : null}
      {risk.decline_code ? (
        <p className="tnum mt-1 text-xs text-muted">Decline code: {risk.decline_code}</p>
      ) : null}
      <p className="tnum mt-1 text-xs text-muted">Flagged {formatDate(risk.created_at)}</p>

      {playbooksEnabled ? (
        <p className="mt-3 rounded-md border border-hairline bg-canvas p-3 text-sm leading-relaxed text-muted">
          {RISK_PLAYBOOKS[risk.kind]}
        </p>
      ) : (
        <button
          type="button"
          onClick={onUpgrade}
          className="mt-3 text-left text-sm text-muted underline decoration-hairline underline-offset-2 hover:text-ink"
        >
          1-click rescue playbooks are a Scale feature — see Scale →
        </button>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {risk.recovery_url ? (
          <a
            href={risk.recovery_url}
            target="_blank"
            rel="noreferrer"
            className="rounded-md bg-emerald px-3 py-1.5 text-sm font-semibold text-[#09090B] hover:opacity-90"
          >
            Open recovery link
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => onDismiss(risk.id)}
          className="rounded-md border border-hairline px-3 py-1.5 text-sm text-muted hover:text-ink"
        >
          Dismiss
        </button>
      </div>
    </li>
  );
}
