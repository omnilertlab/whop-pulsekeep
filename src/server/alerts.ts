// Telegram risk alerts — best-effort only. A failed alert must NEVER block
// a webhook 2xx or any API response; every failure is swallowed + logged.

import type { Env } from "./env";
import type { RiskEventRow } from "./types";

/** [WHOP] alerts channel (see MEMORY.md / SPEC.md §11). */
export const TELEGRAM_ALERT_CHAT_ID = "-1005765585746";

const KIND_LABEL: Record<string, string> = {
  payment_failed: "Payment failed",
  requires_action: "3DS action required",
  cancel_at_period_end: "Cancel at period end",
  silent_member: "Silent member",
  trial_ending: "Trial ending soon",
  payment_recovered: "Payment recovered",
};

export function formatRiskAlert(companyTitle: string, risk: RiskEventRow): string {
  const amount =
    risk.amount_cents != null
      ? `$${(risk.amount_cents / 100).toFixed(2)} ${(risk.currency ?? "usd").toUpperCase()}`
      : "amount unknown";
  const lines = [
    "[WHOP] PulseKeep — revenue at risk",
    `${KIND_LABEL[risk.kind] ?? risk.kind} · ${companyTitle}`,
    `Amount: ${amount}`,
  ];
  if (risk.user_id) lines.push(`Member: ${risk.user_id}`);
  if (risk.decline_code) lines.push(`Decline: ${risk.decline_code}`);
  if (risk.failure_message) lines.push(`Reason: ${risk.failure_message}`);
  if (risk.recovery_url) lines.push(`Recovery: ${risk.recovery_url}`);
  lines.push("Support: hi@omnilert.tech");
  return lines.join("\n");
}

export async function sendTelegramAlert(
  env: Env,
  text: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (!env.TELEGRAM_BOT_TOKEN) return false;
  try {
    const res = await fetcher(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: TELEGRAM_ALERT_CHAT_ID, text }),
    });
    return res.ok;
  } catch (err) {
    console.error("[pulsekeep] telegram alert failed", err);
    return false;
  }
}

/** Fire a risk alert for a Pro/Scale company; never throws. */
export async function sendRiskAlert(
  env: Env,
  companyTitle: string,
  risk: RiskEventRow,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  try {
    return await sendTelegramAlert(env, formatRiskAlert(companyTitle, risk), fetcher);
  } catch (err) {
    console.error("[pulsekeep] risk alert failed", err);
    return false;
  }
}
