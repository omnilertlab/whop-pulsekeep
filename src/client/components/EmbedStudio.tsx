// [revenue] Embed Studio — the Seller Dashboard section that turns Free
// users into distribution and Pro/Scale buyers.
//  1. Wins-wall snippet generator (grid / marquee / badge × Whop / HTML /
//     Framer / Webflow / Carrd) — 1-click copy.
//  2. Risk alert destinations (Pro/Scale): seller's Discord webhook +
//     Telegram bot token/chat id, with a test ping. Secrets are masked on
//     read; the server never returns them in full.
//  3. Brand & white-label (Scale): custom accent + badge removal.
// Gates open the existing UpgradeModal via onUpgrade — the only billing
// path is the native iframeSdk.inAppPurchase checkout (UpgradeModal).

import { useEffect, useState } from "react";
import { ApiError, api, type AlertSettings } from "../lib/api";
import type { Plan } from "../../shared/tiers";
import {
  EMBED_LAYOUTS,
  EMBED_LAYOUT_DESCRIPTIONS,
  EMBED_LAYOUT_LABELS,
  buildEmbedSnippets,
  embedWallUrl,
  type EmbedLayout,
  type EmbedSnippet,
} from "../../shared/embedSnippets";
import { MASKED_SECRET } from "../lib/api";

const ALERTS_UPGRADE_REASON =
  "Discord + Telegram risk alerts are a Pro feature — get pinged the moment a payment fails or a member goes silent.";
const BRAND_UPGRADE_REASON =
  "White-label wins wall + custom accent are Scale features — remove the PulseKeep badge and match your own brand.";

export default function EmbedStudio({
  companyId,
  slug,
  companyTitle,
  plan,
  accent,
  whiteLabel,
  onUpgrade,
  onBrandingSaved,
}: {
  companyId: string;
  slug: string;
  companyTitle: string;
  plan: Plan;
  accent: string | null;
  whiteLabel: boolean;
  onUpgrade: (required: "pro" | "scale", reason: string) => void;
  onBrandingSaved: (accent: string | null, whiteLabel: boolean) => void;
}) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const [layout, setLayout] = useState<EmbedLayout>("grid");
  const [platform, setPlatform] = useState<EmbedSnippet["platform"]>("whop");
  const [copied, setCopied] = useState(false);

  // Alert settings (Pro/Scale only).
  const [alerts, setAlerts] = useState<AlertSettings | null>(null);
  const [alertsLoaded, setAlertsLoaded] = useState(false);
  const [discordUrl, setDiscordUrl] = useState("");
  const [telegramToken, setTelegramToken] = useState("");
  const [telegramChatId, setTelegramChatId] = useState("");
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [alertsMsg, setAlertsMsg] = useState<string | null>(null);
  const [alertsBusy, setAlertsBusy] = useState(false);

  // Branding (Scale only).
  const [accentInput, setAccentInput] = useState(accent ?? "#10b981");
  const [whiteLabelInput, setWhiteLabelInput] = useState(whiteLabel);
  const [brandMsg, setBrandMsg] = useState<string | null>(null);
  const [brandBusy, setBrandBusy] = useState(false);

  const alertsAllowed = plan === "pro" || plan === "scale";
  const brandAllowed = plan === "scale";

  useEffect(() => {
    if (!alertsAllowed) return;
    let cancelled = false;
    api
      .getAlertSettings(companyId)
      .then((res) => {
        if (cancelled) return;
        setAlerts(res);
        setDiscordUrl(res.discord_webhook_url ?? "");
        setTelegramToken(res.telegram_configured ? MASKED_SECRET : "");
        setTelegramChatId(res.telegram_chat_id ?? "");
        setAlertsEnabled(res.risk_alerts_enabled);
        setAlertsLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setAlertsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, alertsAllowed]);

  const snippets = buildEmbedSnippets(origin, slug, companyTitle, layout);
  const snippet = snippets.find((s) => s.platform === platform) ?? snippets[0];
  const wallUrl = embedWallUrl(origin, slug, layout);

  async function copySnippet() {
    if (!snippet) return;
    try {
      await navigator.clipboard.writeText(snippet.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setAlertsMsg("Copy failed — select the code manually.");
    }
  }

  async function saveAlerts() {
    setAlertsBusy(true);
    setAlertsMsg(null);
    try {
      const res = await api.saveAlertSettings(companyId, {
        discord_webhook_url: discordUrl.trim() || null,
        telegram_bot_token: telegramToken.trim() || null,
        telegram_chat_id: telegramChatId.trim() || null,
        risk_alerts_enabled: alertsEnabled,
      });
      setAlerts(res);
      setDiscordUrl(res.discord_webhook_url ?? "");
      setTelegramToken(res.telegram_configured ? MASKED_SECRET : "");
      setTelegramChatId(res.telegram_chat_id ?? "");
      setAlertsEnabled(res.risk_alerts_enabled);
      setAlertsMsg("Alert destinations saved.");
    } catch (e) {
      setAlertsMsg(e instanceof ApiError ? e.message : "Could not save alert destinations.");
    } finally {
      setAlertsBusy(false);
    }
  }

  async function testAlerts() {
    setAlertsBusy(true);
    setAlertsMsg(null);
    try {
      const res = await api.testAlertSettings(companyId);
      const hit: string[] = [];
      if (res.discord) hit.push("Discord");
      if (res.telegram) hit.push("Telegram");
      setAlertsMsg(
        hit.length > 0
          ? `Test alert sent to ${hit.join(" + ")}.`
          : "Nothing was sent — configure a Discord webhook or Telegram bot first.",
      );
    } catch (e) {
      setAlertsMsg(e instanceof ApiError ? e.message : "Test alert failed.");
    } finally {
      setAlertsBusy(false);
    }
  }

  async function saveBranding() {
    if (!/^#[0-9a-fA-F]{6}$/.test(accentInput.trim())) {
      setBrandMsg("Accent must be a hex colour like #10b981.");
      return;
    }
    setBrandBusy(true);
    setBrandMsg(null);
    try {
      const res = await api.saveBranding(companyId, {
        accent: accentInput.trim(),
        white_label: whiteLabelInput,
      });
      onBrandingSaved(res.accent, res.white_label);
      setBrandMsg("Brand saved — your public wall updates immediately.");
    } catch (e) {
      setBrandMsg(e instanceof ApiError ? e.message : "Could not save brand settings.");
    } finally {
      setBrandBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* ---- Snippet generator ---- */}
      <div className="rounded-lg border border-hairline bg-surface p-4">
        <h3 className="text-sm font-semibold text-ink">Share your wins wall</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Put your verified wins where buyers decide — your sales page, checkout strip, or Whop
          description. Pick a layout, pick where it goes, copy the snippet.
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Embed layout">
          {EMBED_LAYOUTS.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLayout(l)}
              aria-pressed={layout === l}
              className={`rounded-md border px-3 py-1.5 text-sm ${
                layout === l
                  ? "border-emerald/50 bg-emerald/10 font-semibold text-ink"
                  : "border-hairline text-muted hover:text-ink"
              }`}
            >
              {EMBED_LAYOUT_LABELS[l]}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">{EMBED_LAYOUT_DESCRIPTIONS[layout]}</p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Snippet platform">
          {snippets.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setPlatform(s.platform)}
              aria-pressed={platform === s.platform}
              className={`rounded-md border px-3 py-1.5 text-xs ${
                platform === s.platform
                  ? "border-emerald/50 bg-emerald/10 font-semibold text-ink"
                  : "border-hairline text-muted hover:text-ink"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        {snippet ? <p className="mt-2 text-xs text-muted">{snippet.hint}</p> : null}
        <pre className="mt-2 max-h-40 overflow-auto rounded-md border border-hairline bg-canvas p-3 text-xs leading-relaxed whitespace-pre-wrap text-muted">
          {snippet?.code ?? ""}
        </pre>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void copySnippet()}
            className="rounded-md bg-emerald px-3 py-1.5 text-sm font-semibold text-[#09090B] hover:opacity-90"
          >
            {copied ? "Copied ✓" : "Copy snippet"}
          </button>
          <a
            href={wallUrl}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-muted underline underline-offset-2 hover:text-ink"
          >
            Open the live wall →
          </a>
        </div>
      </div>

      {/* ---- Risk alerts ---- */}
      <div className="rounded-lg border border-hairline bg-surface p-4">
        <h3 className="text-sm font-semibold text-ink">Risk alerts — Discord &amp; Telegram</h3>
        {!alertsAllowed ? (
          <>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Get pinged the moment a payment fails, a bank waits on 3DS, or a member goes silent —
              in your own Discord or Telegram, not just email.
            </p>
            <button
              type="button"
              onClick={() => onUpgrade("pro", ALERTS_UPGRADE_REASON)}
              className="mt-3 rounded-md bg-emerald px-3 py-1.5 text-sm font-semibold text-[#09090B] hover:opacity-90"
            >
              Unlock alerts — Pro $29/mo
            </button>
          </>
        ) : !alertsLoaded ? (
          <p className="mt-2 text-sm text-muted">Loading alert destinations…</p>
        ) : (
          <>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Your own destinations — alerts go to you, not to PulseKeep. Tokens are stored
              masked and never shown again in full.
            </p>
            <label className="mt-3 block">
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted">
                Discord webhook URL
              </span>
              <input
                value={discordUrl}
                onChange={(e) => setDiscordUrl(e.target.value)}
                placeholder="https://discord.com/api/webhooks/…"
                inputMode="url"
                autoComplete="off"
                className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-emerald focus:outline-none"
              />
            </label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted">
                  Telegram bot token
                </span>
                <input
                  value={telegramToken}
                  onChange={(e) => setTelegramToken(e.target.value)}
                  placeholder="123456:ABC-DEF…"
                  autoComplete="off"
                  className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-emerald focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted">
                  Telegram chat id
                </span>
                <input
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  placeholder="-1001234567890"
                  autoComplete="off"
                  className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-emerald focus:outline-none"
                />
              </label>
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm text-muted">
              <input
                type="checkbox"
                checked={alertsEnabled}
                onChange={(e) => setAlertsEnabled(e.target.checked)}
                className="h-4 w-4 accent-emerald"
              />
              Send risk alerts to these destinations
            </label>
            {alertsMsg ? <p className="mt-2 text-sm text-muted">{alertsMsg}</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void saveAlerts()}
                disabled={alertsBusy}
                className="rounded-md bg-emerald px-3 py-1.5 text-sm font-semibold text-[#09090B] hover:opacity-90 disabled:opacity-60"
              >
                Save destinations
              </button>
              <button
                type="button"
                onClick={() => void testAlerts()}
                disabled={alertsBusy || !alerts}
                className="rounded-md border border-hairline px-3 py-1.5 text-sm text-muted hover:text-ink disabled:opacity-60"
              >
                Send test alert
              </button>
            </div>
          </>
        )}
      </div>

      {/* ---- Brand & white-label ---- */}
      <div className="rounded-lg border border-hairline bg-surface p-4">
        <h3 className="text-sm font-semibold text-ink">Brand &amp; white-label</h3>
        {!brandAllowed ? (
          <>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Your public wall currently carries the “Verified by PulseKeep” badge — that badge is
              how new sellers find us. Scale removes it and lets the wall wear your accent colour.
            </p>
            <button
              type="button"
              onClick={() => onUpgrade("scale", BRAND_UPGRADE_REASON)}
              className="mt-3 rounded-md bg-emerald px-3 py-1.5 text-sm font-semibold text-[#09090B] hover:opacity-90"
            >
              Go white-label — Scale $69/mo
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Remove the PulseKeep badge and set the accent colour used on your public wall and
              proof cards.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-muted">
                Accent
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(accentInput) ? accentInput : "#10b981"}
                  onChange={(e) => setAccentInput(e.target.value)}
                  aria-label="Brand accent colour"
                  className="h-9 w-12 cursor-pointer rounded-md border border-hairline bg-canvas"
                />
              </label>
              <input
                value={accentInput}
                onChange={(e) => setAccentInput(e.target.value)}
                aria-label="Brand accent hex"
                className="w-28 rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:border-emerald focus:outline-none"
              />
              <label className="flex items-center gap-2 text-sm text-muted">
                <input
                  type="checkbox"
                  checked={whiteLabelInput}
                  onChange={(e) => setWhiteLabelInput(e.target.checked)}
                  className="h-4 w-4 accent-emerald"
                />
                Hide “Verified by PulseKeep” badge
              </label>
            </div>
            {brandMsg ? <p className="mt-2 text-sm text-muted">{brandMsg}</p> : null}
            <button
              type="button"
              onClick={() => void saveBranding()}
              disabled={brandBusy}
              className="mt-3 rounded-md bg-emerald px-3 py-1.5 text-sm font-semibold text-[#09090B] hover:opacity-90 disabled:opacity-60"
            >
              Save brand
            </button>
          </>
        )}
      </div>
    </div>
  );
}
