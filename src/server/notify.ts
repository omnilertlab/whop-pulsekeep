// Seller-configured risk alerts (Pro/Scale feature — TIERS[plan].alerts).
//
// This is NOT the operator [WHOP] channel in alerts.ts. These are the
// seller's OWN destinations: a Discord webhook URL and/or the seller's own
// Telegram bot token + chat id, configured in the Seller Dashboard.
// The webhook handler never calls this file directly (that call site lives
// in webhooks.ts, owned by the monitoring agent) — it imports
// sendRiskNotifications from here after ingesting a risk row.
//
// Hard rules: never throws (a failed notification must never fail a
// webhook 2xx); never logs secrets; tier-gated by the caller via
// alertsAllowed() before any send is attempted.

import { TIERS, type Plan } from "../shared/tiers";
import type { AlertSettingsRow, RiskEventRow } from "./types";

export type { AlertSettingsRow };

/** Pro and Scale only — Free companies cannot configure risk alerts. */
export function alertsAllowed(plan: Plan): boolean {
  return TIERS[plan].alerts === true;
}

const DISCORD_WEBHOOK_PREFIXES = [
  "https://discord.com/api/webhooks/",
  "https://discordapp.com/api/webhooks/",
];

export function isValidDiscordWebhookUrl(url: string): boolean {
  return DISCORD_WEBHOOK_PREFIXES.some((p) => url.startsWith(p)) && url.length <= 512;
}

/** Telegram bot tokens look like 123456:ABC-DEF... — accept the shape, never the value. */
export function isValidTelegramBotToken(token: string): boolean {
  return /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token) && token.length <= 256;
}

export function isValidTelegramChatId(chatId: string): boolean {
  const trimmed = chatId.trim();
  return trimmed.length > 0 && trimmed.length <= 64 && /^[A-Za-z0-9_@:-]+$/.test(trimmed);
}

export async function getAlertSettings(
  db: D1Database,
  companyId: string,
): Promise<AlertSettingsRow | null> {
  return (await db
    .prepare("SELECT * FROM alert_settings WHERE company_id = ?")
    .bind(companyId)
    .first()) as AlertSettingsRow | null;
}

export class AlertSettingsError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "AlertSettingsError";
    this.status = status;
  }
}

export interface AlertSettingsInput {
  discord_webhook_url?: string | null;
  telegram_bot_token?: string | null;
  telegram_chat_id?: string | null;
  risk_alerts_enabled?: boolean;
}

/**
 * Validate + upsert alert settings. Throws AlertSettingsError(400) on a
 * bad destination. Secrets are stored as the seller entered them (their
 * own bot token / webhook URL) and are never returned in full by any API
 * — the GET endpoint masks them (see maskAlertSettings).
 */
export async function saveAlertSettings(
  db: D1Database,
  companyId: string,
  input: AlertSettingsInput,
  now = new Date().toISOString(),
): Promise<AlertSettingsRow> {
  const discordRaw = (input.discord_webhook_url ?? "").trim() || null;
  const botTokenRaw = (input.telegram_bot_token ?? "").trim() || null;
  const chatId = (input.telegram_chat_id ?? "").trim() || null;
  const existing = await getAlertSettings(db, companyId);
  // A masked placeholder means "keep the stored secret" — resolve it
  // BEFORE validation, or every re-save would 400 on its own placeholder.
  const discord = discordRaw === MASKED_SECRET ? (existing?.discord_webhook_url ?? null) : discordRaw;
  const botToken = botTokenRaw === MASKED_SECRET ? (existing?.telegram_bot_token ?? null) : botTokenRaw;
  if (discord !== null && !isValidDiscordWebhookUrl(discord)) {
    throw new AlertSettingsError(
      400,
      "Discord webhook URL must start with https://discord.com/api/webhooks/",
    );
  }
  if (botToken !== null && !isValidTelegramBotToken(botToken)) {
    throw new AlertSettingsError(400, "Telegram bot token does not look like a bot token.");
  }
  if (chatId !== null && !isValidTelegramChatId(chatId)) {
    throw new AlertSettingsError(400, "Telegram chat id is invalid.");
  }
  if (botToken !== null && chatId === null) {
    throw new AlertSettingsError(400, "Telegram needs both a bot token and a chat id.");
  }
  if (botToken === null && chatId !== null) {
    throw new AlertSettingsError(400, "Telegram needs both a bot token and a chat id.");
  }
  const enabled = input.risk_alerts_enabled === undefined ? 1 : input.risk_alerts_enabled ? 1 : 0;
  await db
    .prepare(
      "INSERT OR REPLACE INTO alert_settings (company_id, discord_webhook_url, telegram_bot_token, telegram_chat_id, risk_alerts_enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      companyId,
      discord,
      botToken,
      chatId,
      enabled,
      existing?.created_at ?? now,
      now,
    )
    .run();
  return (await getAlertSettings(db, companyId)) as AlertSettingsRow;
}

/** Placeholder the API returns in place of a stored secret. */
export const MASKED_SECRET = "••••••••";

export interface PublicAlertSettings {
  discord_webhook_url: string | null;
  telegram_configured: boolean;
  telegram_chat_id: string | null;
  risk_alerts_enabled: boolean;
}

/** Mask secrets before they leave the server — never return a token/URL in full. */
export function maskAlertSettings(row: AlertSettingsRow | null): PublicAlertSettings {
  if (!row) {
    return {
      discord_webhook_url: null,
      telegram_configured: false,
      telegram_chat_id: null,
      risk_alerts_enabled: true,
    };
  }
  return {
    discord_webhook_url: row.discord_webhook_url ? MASKED_SECRET : null,
    telegram_configured: row.telegram_bot_token !== null,
    telegram_chat_id: row.telegram_chat_id,
    risk_alerts_enabled: row.risk_alerts_enabled === 1,
  };
}

// ---- Sending (never throws) ----------------------------------------------

const RISK_PLAIN: Record<string, string> = {
  payment_failed: "Payment failed",
  requires_action: "Bank confirmation needed (3DS)",
  cancel_at_period_end: "Cancelling at period end",
  silent_member: "Silent member — never activated",
  trial_ending: "Trial ending soon",
  payment_recovered: "Payment recovered",
};

export function formatRiskTelegram(companyTitle: string, risk: RiskEventRow): string {
  const amount =
    risk.amount_cents != null
      ? `$${(risk.amount_cents / 100).toFixed(2)} ${(risk.currency ?? "usd").toUpperCase()}`
      : "amount unknown";
  const lines = [
    `PulseKeep — ${RISK_PLAIN[risk.kind] ?? risk.kind}`,
    companyTitle,
    `Amount: ${amount}`,
  ];
  if (risk.user_id) lines.push(`Member: ${risk.user_id}`);
  if (risk.decline_code) lines.push(`Decline: ${risk.decline_code}`);
  if (risk.failure_message) lines.push(`Reason: ${risk.failure_message}`);
  if (risk.recovery_url) lines.push(`1-click rescue: ${risk.recovery_url}`);
  return lines.join("\n");
}

export function formatRiskDiscord(companyTitle: string, risk: RiskEventRow): Record<string, unknown> {
  const amount =
    risk.amount_cents != null
      ? `$${(risk.amount_cents / 100).toFixed(2)} ${(risk.currency ?? "usd").toUpperCase()}`
      : "amount unknown";
  const color =
    risk.kind === "payment_failed" || risk.kind === "requires_action"
      ? 0xf43f5e
      : risk.kind === "payment_recovered"
        ? 0x10b981
        : 0xf59e0b;
  const fields: { name: string; value: string; inline: boolean }[] = [
    { name: "Amount", value: amount, inline: true },
    { name: "Member", value: risk.user_id ?? "Unknown", inline: true },
  ];
  if (risk.decline_code) fields.push({ name: "Decline", value: risk.decline_code, inline: true });
  if (risk.failure_message) fields.push({ name: "Reason", value: risk.failure_message, inline: false });
  if (risk.recovery_url) fields.push({ name: "1-click rescue", value: risk.recovery_url, inline: false });
  return {
    content: `PulseKeep — ${RISK_PLAIN[risk.kind] ?? risk.kind} · ${companyTitle}`,
    embeds: [
      {
        title: RISK_PLAIN[risk.kind] ?? risk.kind,
        color,
        fields,
        footer: { text: "PulseKeep · Revenue at Risk" },
      },
    ],
  };
}

export interface NotifyResult {
  discord: boolean;
  telegram: boolean;
}

async function postJson(
  url: string,
  body: unknown,
  fetcher: typeof fetch,
): Promise<boolean> {
  try {
    const res = await fetcher(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch (err) {
    console.error("[pulsekeep] notify send failed", err);
    return false;
  }
}

/**
 * Send a risk alert to the seller's configured destinations.
 * Returns per-channel success; never throws. No-ops when alerts are
 * disabled or nothing is configured.
 */
export async function sendRiskNotifications(
  settings: AlertSettingsRow | null,
  companyTitle: string,
  risk: RiskEventRow,
  fetcher: typeof fetch = fetch,
): Promise<NotifyResult> {
  const result: NotifyResult = { discord: false, telegram: false };
  if (!settings || settings.risk_alerts_enabled !== 1) return result;
  try {
    if (settings.discord_webhook_url) {
      result.discord = await postJson(
        settings.discord_webhook_url,
        formatRiskDiscord(companyTitle, risk),
        fetcher,
      );
    }
    if (settings.telegram_bot_token && settings.telegram_chat_id) {
      result.telegram = await postJson(
        `https://api.telegram.org/bot${settings.telegram_bot_token}/sendMessage`,
        { chat_id: settings.telegram_chat_id, text: formatRiskTelegram(companyTitle, risk) },
        fetcher,
      );
    }
  } catch (err) {
    console.error("[pulsekeep] risk notification failed", err);
  }
  return result;
}

/** Test ping to the seller's configured destinations. Never throws. */
export async function sendTestNotification(
  settings: AlertSettingsRow | null,
  companyTitle: string,
  fetcher: typeof fetch = fetch,
): Promise<NotifyResult> {
  const result: NotifyResult = { discord: false, telegram: false };
  if (!settings) return result;
  const text = `PulseKeep test alert — ${companyTitle}. Risk alerts are wired up; the next failed payment, 3DS action, or silent member lands here.`;
  try {
    if (settings.discord_webhook_url) {
      result.discord = await postJson(
        settings.discord_webhook_url,
        { content: text },
        fetcher,
      );
    }
    if (settings.telegram_bot_token && settings.telegram_chat_id) {
      result.telegram = await postJson(
        `https://api.telegram.org/bot${settings.telegram_bot_token}/sendMessage`,
        { chat_id: settings.telegram_chat_id, text },
        fetcher,
      );
    }
  } catch (err) {
    console.error("[pulsekeep] test notification failed", err);
  }
  return result;
}
