// 1-click Rescue Playbook messages — pre-filled, copyable, plain language.
// Pure functions (no DOM, no fetch) — unit-tested in test/revenue.test.ts.
// Copy rule: creator-facing copy never leaks developer strings
// (no `payment.requires_action`, no `recovery_url` — the member gets
// "1-click failed-card & 3DS rescue inside your hub").

// Risk kinds, repeated from server/types.ts + client/lib/api.ts on purpose
// so this shared module stays dependency-free (client and server import it).
export type RiskKind =
  | "payment_failed"
  | "requires_action"
  | "cancel_at_period_end"
  | "silent_member"
  | "trial_ending"
  | "payment_recovered";

export interface RescueRiskInput {
  kind: RiskKind;
  member_display?: string | null;
  user_id?: string | null;
  amount_cents?: number | null;
  currency?: string;
  recovery_url?: string | null;
  decline_code?: string | null;
  failure_message?: string | null;
}

export const RESCUE_KIND_PLAIN: Record<RiskKind, string> = {
  payment_failed: "your last payment didn't go through",
  requires_action: "your bank is waiting on you to confirm your payment",
  cancel_at_period_end: "your membership is set to cancel at the end of this period",
  silent_member: "you joined but haven't taken your first step yet",
  trial_ending: "your trial ends soon",
  payment_recovered: "your payment went through",
};

function formatAmount(cents: number | null | undefined, currency = "usd"): string | null {
  if (cents === null || cents === undefined) return null;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(2)}`;
  }
}

/**
 * Personalised message the seller can paste to the member (DM / email /
 * Whop announcement). Returns null when there is nothing to rescue
 * (payment_recovered). Never invents a name, an amount, or a link:
 * missing fields are simply left out.
 */
export function buildRescueMessage(
  risk: RescueRiskInput,
  companyTitle: string,
): string | null {
  if (risk.kind === "payment_recovered") return null;
  const name = risk.member_display ?? risk.user_id ?? "there";
  const amount = formatAmount(risk.amount_cents, risk.currency ?? "usd");
  const situation = RESCUE_KIND_PLAIN[risk.kind];

  const lines: string[] = [`Hi ${name} — quick note from ${companyTitle}.`];
  lines.push(
    amount
      ? `It looks like ${situation} (${amount}). Your access stays live while you fix it.`
      : `It looks like ${situation}.`,
  );
  if (risk.kind === "payment_failed" || risk.kind === "requires_action") {
    if (risk.recovery_url) {
      lines.push(`Fix it in one click here: ${risk.recovery_url}`);
      lines.push("That link takes you straight to your bank's confirmation — no card details to retype.");
    } else {
      lines.push("Open the app and use the 1-click rescue link in your hub to confirm it.");
    }
    if (risk.failure_message) lines.push(`What your bank said: ${risk.failure_message}`);
    lines.push("If it still doesn't clear, reply here and we'll sort it together.");
  } else if (risk.kind === "cancel_at_period_end") {
    lines.push("Before it ends — what changed? If it's the price or the pace, tell us; there's usually a way to keep you in.");
    lines.push("Your Day 1 checklist is still waiting in the hub if you want one quick win first.");
  } else if (risk.kind === "silent_member") {
    lines.push("Your 7-day checklist is built for you in the hub — Day 1 takes about five minutes, and finishing it is the fastest way to get value from your membership.");
    lines.push("Stuck on a step? Reply here and we'll point you at the right one.");
  } else if (risk.kind === "trial_ending") {
    lines.push("You've had a taste of the hub — your first win is the best reason to stay. Log one from your checklist before the trial ends and we'll keep your progress.");
  }
  return lines.join("\n");
}

/** Short label for the copy button, per risk kind. */
export function rescueMessageLabel(kind: RiskKind): string {
  switch (kind) {
    case "payment_failed":
      return "Copy failed-payment rescue message";
    case "requires_action":
      return "Copy 3DS rescue message";
    case "cancel_at_period_end":
      return "Copy save message";
    case "silent_member":
      return "Copy activation nudge";
    case "trial_ending":
      return "Copy trial reminder";
    default:
      return "Copy rescue message";
  }
}
