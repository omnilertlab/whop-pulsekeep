// Telegram alerts — best-effort only. A failed alert must NEVER block
// a webhook 2xx or any API response; every failure is swallowed + logged.
// Every message starts with "[WHOP]" (SPEC §11 / MONITORING.md).

import type { Env } from "./env";
import type { Plan, RiskEventRow } from "./types";

/** [WHOP] alerts channel (see MEMORY.md / SPEC.md §11). Default; override with TELEGRAM_CHAT_ID env. */
export const TELEGRAM_ALERT_CHAT_ID = "-1005765585746";

/** Display price per tier — single source for alert copy (tiers.ts is the pricing source of truth). */
export const PLAN_LABEL: Record<Plan, string> = {
  free: "Free ($0/mo)",
  pro: "Pro ($29/mo)",
  scale: "Scale ($69/mo)",
};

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
  const chatId = env.TELEGRAM_CHAT_ID ?? TELEGRAM_ALERT_CHAT_ID;
  try {
    const res = await fetcher(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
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

// ---- Lifecycle alerts (SPEC §11): install / uninstall / paid plan -------
// These are operator alerts to the [WHOP] channel — they fire for every
// company regardless of tier (unlike seller risk alerts, which are a
// Pro/Scale feature). Dedupe is upstream: the webhook handler dedupes on
// webhook-id before processWebhookEvent runs, so a redelivery alerts once.

export function formatInstallAlert(companyTitle: string, companyId: string): string {
  return [
    "[WHOP] PulseKeep — new install",
    companyTitle,
    `Company: ${companyId}`,
    `Plan: ${PLAN_LABEL.free}`,
  ].join("\n");
}

export function formatUninstallAlert(companyTitle: string, companyId: string): string {
  return ["[WHOP] PulseKeep — uninstalled", companyTitle, `Company: ${companyId}`].join("\n");
}

export function formatPlanAlert(
  companyTitle: string,
  companyId: string,
  prevPlan: Plan,
  newPlan: Plan,
): string {
  const headline =
    prevPlan === "free"
      ? `new ${newPlan === "pro" ? "Pro" : "Scale"} subscriber`
      : prevPlan === "pro" && newPlan === "scale"
        ? "upgraded to Scale"
        : prevPlan === "scale" && newPlan === "pro"
          ? "changed plan Scale → Pro"
          : `plan changed ${prevPlan} → ${newPlan}`;
  const lines = [
    `[WHOP] PulseKeep — ${headline}`,
    companyTitle,
    `Company: ${companyId}`,
    `Plan: ${PLAN_LABEL[newPlan]}`,
  ];
  if (prevPlan !== "free") lines.push(`Was: ${PLAN_LABEL[prevPlan]}`);
  return lines.join("\n");
}

/** Fire a lifecycle alert; never throws. Returns false when not configured or the send fails. */
export async function sendLifecycleAlert(
  env: Env,
  text: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  try {
    return await sendTelegramAlert(env, text, fetcher);
  } catch (err) {
    console.error("[pulsekeep] lifecycle alert failed", err);
    return false;
  }
}
