-- PulseKeep D1 schema — 0002_alert_settings.sql
-- Seller-configured risk alert destinations (Pro/Scale feature).
-- The seller's OWN Discord webhook URL / Telegram bot token + chat id.
-- Secrets are stored as entered and NEVER returned in full by any API
-- (GET masks them — see src/server/notify.ts maskAlertSettings).

CREATE TABLE IF NOT EXISTS alert_settings (
  company_id TEXT PRIMARY KEY REFERENCES companies(id),
  discord_webhook_url TEXT,
  telegram_bot_token TEXT,
  telegram_chat_id TEXT,
  risk_alerts_enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
