import { AlertTriangle, Bell, Check, Clock, UserX } from "lucide-react";
import Avatar from "./Avatar";
// [revenue] Copyable rescue message on every at-risk row (see RescueMessage).
import RescueMessage from "./RescueMessage";
import { formatDate, formatMoney, type RiskEvent, type RiskKind } from "../lib/api";

export const RISK_LABELS: Record<RiskKind, string> = {
  payment_failed: "Failed payment",
  requires_action: "Bank check needed",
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

const RISK_ICON: Record<RiskKind, typeof AlertTriangle> = {
  payment_failed: AlertTriangle,
  requires_action: Bell,
  cancel_at_period_end: Clock,
  silent_member: UserX,
  trial_ending: Clock,
  payment_recovered: Check,
};

/** Plain-language reason for a decline — raw gateway codes never reach the UI. */
function plainDeclineReason(risk: RiskEvent): string | null {
  if (risk.failure_message) return risk.failure_message;
  switch (risk.decline_code) {
    case "card_declined":
      return "The bank declined this card.";
    case "insufficient_funds":
      return "Not enough funds on the card.";
    case "expired_card":
      return "The card has expired.";
    case "do_not_honor":
      return "The bank did not approve this payment.";
    case "authentication_required":
      return "The bank needs the member to confirm this payment.";
    default:
      return null;
  }
}

/** One-line rescue playbook per risk kind (Scale feature — shown only when enabled). */
export const RISK_PLAYBOOKS: Record<RiskKind, string> = {
  payment_failed:
    "Playbook: send the in-app recovery nudge today, then retry the card in 48h. Most declines clear on the member updating the card — the recovery link does the work.",
  requires_action:
    "Playbook: this member's bank is waiting on a 3D Secure confirmation. Send the recovery link now — every hour of delay lowers the chance the payment clears.",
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
  // [revenue] Optional — personalises the copyable rescue message.
  companyTitle,
}: {
  risk: RiskEvent;
  playbooksEnabled: boolean;
  onDismiss: (id: string) => void;
  onUpgrade: () => void;
  companyTitle?: string;
}) {
  const tone = RISK_TONE[risk.kind];
  const toneClass = tone === "rose" ? "text-rose" : tone === "amber" ? "text-amber" : "text-emerald";
  const dotClass = tone === "rose" ? "bg-rose" : tone === "amber" ? "bg-amber" : "bg-emerald";
  const Icon = RISK_ICON[risk.kind];
  const reason = plainDeclineReason(risk);
  return (
    <li className="edge-highlight rounded-xl border border-hairline bg-surface p-4 transition-all duration-200 hover:border-white/15">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={risk.member_display ?? risk.user_id ?? "Member"} size="sm" />
          <span className="min-w-0">
            <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${toneClass}`}>
              <Icon size={14} className="shrink-0" aria-hidden="true" />
              {RISK_LABELS[risk.kind]}
            </span>
            <span className="block truncate text-sm text-muted">{risk.member_display ?? risk.user_id ?? "Member"}</span>
          </span>
        </div>
        <span className="flex items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
          <span className="tnum text-sm font-semibold text-ink">
            {formatMoney(risk.amount_cents, risk.currency ?? "usd")}
            <span className="ml-1 font-normal text-muted">/ mo</span>
          </span>
        </span>
      </div>
      {reason ? <p className="mt-2 text-sm leading-relaxed text-muted">{reason}</p> : null}
      <p className="tnum mt-1 text-xs text-muted">Flagged {formatDate(risk.created_at)}</p>

      {playbooksEnabled ? (
        <p className="mt-3 rounded-md border border-hairline bg-canvas p-3 text-sm leading-relaxed text-muted">
          {RISK_PLAYBOOKS[risk.kind]}
        </p>
      ) : (
        <button
          type="button"
          onClick={onUpgrade}
          className="mt-3 text-left text-sm text-muted underline decoration-hairline underline-offset-2 transition-colors hover:text-ink"
        >
          1-click rescue playbooks are a Scale feature — see Scale →
        </button>
      )}

      {/* [revenue] 1-click rescue message — pre-filled with member + situation, copyable. */}
      <RescueMessage risk={risk} companyTitle={companyTitle ?? "your hub"} />

      <div className="mt-3 flex flex-wrap gap-2">
        {risk.recovery_url ? (
          <a
            href={risk.recovery_url}
            target="_blank"
            rel="noreferrer"
            className="rounded-md bg-emerald px-3 py-1.5 text-sm font-semibold text-[#09090B] transition-opacity hover:opacity-90"
          >
            Send the member's 1-click rescue link
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => onDismiss(risk.id)}
          className="rounded-md border border-hairline px-3 py-1.5 text-sm text-muted transition-colors hover:text-ink"
        >
          Dismiss
        </button>
      </div>
    </li>
  );
}
