// Whop webhooks v1 (Standard Webhooks) — CONTRACT.md + docs-research §3.
// HMAC-SHA256 over `{webhook-id}.{webhook-timestamp}.{raw_body}` with the RAW
// ws_ secret (never strip the prefix, never base64-encode it), header
// `v1,<base64>`, constant-time compare, 5-min replay window, idempotent
// dedupe on webhook-id in D1 webhook_receipts, 2xx < 5s (heavy work via
// ctx.waitUntil in the worker route). Pin api_version "v1"; read account_id.

import type { Env } from "./env";
import { getCompanyById, getCompanyPlan, insertRiskEvent, newId, nowIso, slugify, upsertCompany, upsertExperience } from "./db";
import {
  formatInstallAlert,
  formatPlanAlert,
  formatUninstallAlert,
  sendLifecycleAlert,
  sendRiskAlert,
} from "./alerts";
import { alertsAllowed, getAlertSettings, sendRiskNotifications } from "./notify";
import type { Plan, RiskEventRow } from "./types";

export const WEBHOOK_REPLAY_WINDOW_SECONDS = 300;

export interface WebhookEvent {
  id?: string;
  type?: string;
  api_version?: string;
  api_version_date?: string;
  timestamp?: string;
  account_id?: string;
  company_id?: string;
  data?: Record<string, unknown>;
}

export interface WebhookHandleResult {
  status: number;
  body: Record<string, unknown>;
  eventType?: string;
  duplicate?: boolean;
}

export interface HandleWebhookOptions {
  /** Override "now" (ms) — tests use this for replay checks. */
  nowMs?: number;
  /** When set, event processing is deferred via waitUntil instead of awaited. */
  waitUntil?: (promise: Promise<unknown>) => void;
}

function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i] as number);
  return btoa(binary);
}

function base64Decode(input: string): Uint8Array | null {
  try {
    const binary = atob(input);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** Constant-time comparison of equal-length buffers (timingSafeEqual equivalent). */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] as number) ^ (b[i] as number);
  return diff === 0;
}

/** HMAC-SHA256 signature for a raw webhook payload (also used by tests). */
export async function signWebhookPayload(
  secret: string,
  webhookId: string,
  timestamp: string,
  rawBody: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${webhookId}.${timestamp}.${rawBody}`),
  );
  return base64Encode(new Uint8Array(sig));
}

/**
 * Verify the v1 signature header against the raw body. Returns false on any
 * malformed header, missing secret, or mismatch. Accepts multiple `v1,...`
 * values (space-separated) — passes if any matches.
 */
export async function verifyWebhookSignature(
  rawBody: string,
  webhookId: string,
  timestamp: string,
  signatureHeader: string | null | undefined,
  secret: string | null | undefined,
): Promise<boolean> {
  if (!secret || !webhookId || !timestamp || !signatureHeader) return false;
  const expected = await signWebhookPayload(secret, webhookId, timestamp, rawBody);
  const expectedBytes = base64Decode(expected);
  if (!expectedBytes) return false;
  const candidates = signatureHeader
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.startsWith("v1,"))
    .map((part) => part.slice(3));
  for (const candidate of candidates) {
    const bytes = base64Decode(candidate);
    if (bytes && timingSafeEqual(bytes, expectedBytes)) return true;
  }
  return false;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function eventUserId(data: Record<string, unknown>): string | null {
  return (
    asString(data.user_id) ??
    asString(asRecord(data.user).id) ??
    asString(asRecord(data.member).user_id) ??
    asString(data.member_id) ??
    asString(data.id)
  );
}

function eventAmountCents(data: Record<string, unknown>): number | null {
  return (
    asNumber(data.amount_cents) ??
    asNumber(data.price_cents) ??
    asNumber(data.total_cents) ??
    asNumber(asRecord(data.plan).price) ??
    null
  );
}

/**
 * Verify + dedupe a webhook delivery, then process it.
 * - Missing secret → 503 (log, do not crash).
 * - Bad/missing signature or stale timestamp (>300s) → 401.
 * - Duplicate webhook-id → 200 immediately, no reprocessing.
 * - api_version !== "v1" → 200, receipt stored, event ignored.
 * Processing runs via waitUntil when provided (production <5s 2xx),
 * otherwise awaited (tests / direct calls).
 */
export async function handleWebhook(
  env: Env,
  rawBody: string,
  headers: { get(name: string): string | null },
  opts: HandleWebhookOptions = {},
): Promise<WebhookHandleResult> {
  // Trim the stored secret: a pasted value can carry a trailing newline
  // (clipboard artifact) that silently breaks every HMAC. The correct
  // secret has no surrounding whitespace, so trimming a clean value is a
  // no-op. Added 6 Dec 2026 after live test deliveries failed with
  // bad_signature although the verifier matched the official
  // standardwebhooks implementation byte-for-byte.
  const secret = env.WHOP_WEBHOOK_SECRET?.trim();
  if (!secret) {
    console.error("[pulsekeep] webhook secret not configured");
    return { status: 503, body: { error: "webhook_not_configured" } };
  }
  const webhookId = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signature = headers.get("webhook-signature");
  if (!webhookId || !timestamp || !signature) {
    return { status: 401, body: { error: "unauthorized" } };
  }
  const nowMs = opts.nowMs ?? Date.now();
  const tsSeconds = Number(timestamp);
  if (!Number.isFinite(tsSeconds) || Math.abs(nowMs / 1000 - tsSeconds) > WEBHOOK_REPLAY_WINDOW_SECONDS) {
    return { status: 401, body: { error: "unauthorized", reason: "stale_timestamp" } };
  }
  const valid = await verifyWebhookSignature(rawBody, webhookId, timestamp, signature, secret);
  if (!valid) return { status: 401, body: { error: "unauthorized", reason: "bad_signature" } };

  let event: WebhookEvent;
  try {
    event = JSON.parse(rawBody) as WebhookEvent;
  } catch {
    return { status: 400, body: { error: "invalid_json" } };
  }

  // Dedupe first: one receipt row per webhook-id; duplicates stop here.
  const accountId = asString(event.account_id) ?? asString(event.company_id);
  const receipt = await env.DB.prepare(
    "INSERT OR IGNORE INTO webhook_receipts (webhook_id, event_type, account_id, received_at) VALUES (?, ?, ?, ?)",
  )
    .bind(webhookId, event.type ?? "unknown", accountId, nowIso())
    .run();
  const inserted = (receipt.meta as { changes?: number } | undefined)?.changes ?? 1;
  if (inserted === 0) {
    return { status: 200, body: { received: true, duplicate: true }, eventType: event.type, duplicate: true };
  }

  if (event.api_version !== "v1") {
    return { status: 200, body: { received: true, ignored: true }, eventType: event.type };
  }

  const work = processWebhookEvent(env, event, webhookId);
  if (opts.waitUntil) {
    opts.waitUntil(work.catch((err: unknown) => console.error("[pulsekeep] webhook processing failed", err)));
  } else {
    await work;
  }
  return { status: 200, body: { received: true }, eventType: event.type };
}

async function maybeAlert(env: Env, companyId: string, risk: RiskEventRow): Promise<void> {
  try {
    const plan = await getCompanyPlan(env.DB, companyId);
    if (plan !== "pro" && plan !== "scale") return; // alerts are a Pro/Scale feature
    const company = await getCompanyById(env.DB, companyId);
    await sendRiskAlert(env, company?.title ?? companyId, risk);
    await maybeNotifySeller(env, companyId, risk);
  } catch (err) {
    console.error("[pulsekeep] risk alert failed", err);
  }
}

/** Seller-configured Discord/Telegram risk alerts (Pro/Scale only, never throws). */
async function maybeNotifySeller(env: Env, companyId: string, risk: RiskEventRow): Promise<void> {
  try {
    const plan = await getCompanyPlan(env.DB, companyId);
    if (!alertsAllowed(plan)) return;
    const settings = await getAlertSettings(env.DB, companyId);
    const company = await getCompanyById(env.DB, companyId);
    await sendRiskNotifications(settings, company?.title ?? companyId, risk);
  } catch (err) {
    console.error("[pulsekeep] seller risk notification failed", err);
  }
}

async function createRisk(
  env: Env,
  fields: {
    company_id: string;
    user_id: string | null;
    kind: string;
    amount_cents: number | null;
    currency: string;
    recovery_url: string | null;
    decline_code: string | null;
    failure_message: string | null;
    source_event_id: string | null;
  },
  opts: { alert?: boolean } = {},
): Promise<RiskEventRow | null> {
  const risk = await insertRiskEvent(env.DB, { id: newId("risk"), ...fields });
  // opts.alert === false lets the caller send the alert itself (payment.failed
  // alerts unconditionally — see its case below — instead of the Pro/Scale gate).
  if (opts.alert !== false) await maybeAlert(env, fields.company_id, risk);
  return risk;
}

/** All handlers are idempotent and company-scoped by account_id. */
export async function processWebhookEvent(env: Env, event: WebhookEvent, webhookId: string): Promise<void> {
  const data = asRecord(event.data);
  const accountId = asString(event.account_id) ?? asString(event.company_id);
  const now = nowIso();
  const type = event.type ?? "unknown";

  // Cache the experience → company mapping from ANY event carrying an
  // experience_id (member / membership / experience webhooks), so the
  // Experience view resolves from D1 even when the Whop lookup 404s for
  // product-gated (non-public) experiences. Idempotent upsert; the
  // per-type handlers below keep their own row writes.
  const experienceId = asString(data.experience_id);
  if (accountId && experienceId) {
    // upsertExperience also attaches any Day-0 rows for this experience to
    // the company (6 Dec 2026) — the hub may have run unmapped before its
    // first member joined, and nothing the member did may be lost.
    await upsertExperience(env.DB, { id: experienceId, company_id: accountId, title: null });
  }

  switch (type) {
    case "app_installation.created": {
      if (!accountId) return;
      const account = asRecord(data.account);
      const title = asString(account.title) ?? asString(data.title) ?? accountId;
      await upsertCompany(env.DB, { id: accountId, slug: slugify(title), title }, now);
      // Operator alert — never throws, never blocks the 2xx.
      await sendLifecycleAlert(env, formatInstallAlert(title, accountId));
      return;
    }
    case "app_installation.deleted": {
      if (!accountId) return;
      const company = await getCompanyById(env.DB, accountId);
      await env.DB.prepare("UPDATE companies SET uninstalled_at = ?, updated_at = ? WHERE id = ?")
        .bind(now, now, accountId)
        .run();
      await sendLifecycleAlert(env, formatUninstallAlert(company?.title ?? accountId, accountId));
      return;
    }
    case "member.created":
    case "member.updated": {
      if (!accountId) return;
      const userId = eventUserId(data);
      if (!userId) return;
      await env.DB.prepare(
        "INSERT OR IGNORE INTO member_progress (company_id, user_id, experience_id, goal, checklist_json, activated_at, last_seen_at, is_silent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
        .bind(accountId, userId, asString(data.experience_id), null, "{}", null, now, 1, now)
        .run();
      await env.DB.prepare("UPDATE member_progress SET last_seen_at = ? WHERE company_id = ? AND user_id = ?")
        .bind(now, accountId, userId)
        .run();
      return;
    }
    case "membership.activated": {
      if (!accountId) return;
      const userId = eventUserId(data);
      if (!userId) return;
      await env.DB.prepare("UPDATE member_progress SET last_seen_at = ? WHERE company_id = ? AND user_id = ?")
        .bind(now, accountId, userId)
        .run();
      return;
    }
    case "membership.trial_ending_soon": {
      if (!accountId) return;
      await createRisk(env, {
        company_id: accountId,
        user_id: eventUserId(data),
        kind: "trial_ending",
        amount_cents: eventAmountCents(data),
        currency: asString(data.currency) ?? "usd",
        recovery_url: null,
        decline_code: null,
        failure_message: null,
        source_event_id: webhookId,
      });
      return;
    }
    case "membership.updated": {
      if (!accountId) return;
      // There is NO membership.canceled event — cancellation surfaces here.
      if (data.cancel_at_period_end === true) {
        await createRisk(env, {
          company_id: accountId,
          user_id: eventUserId(data),
          kind: "cancel_at_period_end",
          amount_cents: eventAmountCents(data),
          currency: asString(data.currency) ?? "usd",
          recovery_url: null,
          decline_code: null,
          failure_message: null,
          source_event_id: webhookId,
        });
      }
      return;
    }
    case "payment.succeeded": {
      const metadata = asRecord(data.metadata);
      const plan = asString(metadata.plan);
      const metadataCompanyId = asString(metadata.company_id);
      const targetCompany = metadataCompanyId ?? accountId;
      // Checkout fulfillment: metadata.plan in pro/scale → entitlement.
      if ((plan === "pro" || plan === "scale") && targetCompany) {
        const planValue = plan as Plan;
        const prevPlan = await getCompanyPlan(env.DB, targetCompany);
        await env.DB.prepare(
          "INSERT OR REPLACE INTO entitlements (company_id, plan, checkout_configuration_id, receipt_id, current_period_end, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
          .bind(
            targetCompany,
            planValue,
            asString(data.checkout_configuration_id) ?? asString(metadata.checkout_configuration_id),
            asString(data.receipt_id) ?? asString(data.id),
            asString(data.current_period_end),
            now,
          )
          .run();
        await env.DB.prepare("UPDATE companies SET plan = ?, updated_at = ? WHERE id = ?")
          .bind(planValue, now, targetCompany)
          .run();
        const company = await getCompanyById(env.DB, targetCompany);
        await sendLifecycleAlert(
          env,
          formatPlanAlert(company?.title ?? targetCompany, targetCompany, prevPlan, planValue),
        );
        return;
      }
      // Recovery accounting: a successful payment matching an open risk
      // (same member + amount) counts the recovery — counted only when a
      // member acts after a PulseKeep touch; no estimated savings.
      if (accountId) {
        const userId = eventUserId(data);
        const amount = eventAmountCents(data);
        if (userId && amount !== null) {
          const open = (await env.DB.prepare(
            "SELECT * FROM risk_events WHERE company_id = ? AND user_id = ? AND amount_cents = ? AND status = ? ORDER BY created_at DESC LIMIT 1",
          )
            .bind(accountId, userId, amount, "open")
            .first()) as RiskEventRow | null;
          if (open) {
            await env.DB.prepare("UPDATE risk_events SET status = ?, resolved_at = ? WHERE id = ?")
              .bind("recovered", now, open.id)
              .run();
          }
        }
      }
      return;
    }
    case "payment.failed": {
      if (!accountId) return;
      // Alert unconditionally (all tiers): this is the operator [WHOP] risk
      // alert, not the Pro/Scale-gated seller alert — so skip createRisk's
      // internal gated alert and send exactly once here.
      const risk = await createRisk(
        env,
        {
          company_id: accountId,
          user_id: eventUserId(data),
          kind: "payment_failed",
          amount_cents: eventAmountCents(data),
          currency: asString(data.currency) ?? "usd",
          recovery_url: asString(data.recovery_url),
          decline_code: asString(data.decline_code),
          failure_message: asString(data.failure_message),
          source_event_id: webhookId,
        },
        { alert: false },
      );
      if (risk) {
        const company = await getCompanyById(env.DB, accountId);
        await sendRiskAlert(env, company?.title ?? accountId, risk);
        await maybeNotifySeller(env, accountId, risk);
      }
      return;
    }
    case "payment.requires_action": {
      if (!accountId) return;
      // recovery_url capture is REQUIRED — the 3DS rescue link.
      await createRisk(env, {
        company_id: accountId,
        user_id: eventUserId(data),
        kind: "requires_action",
        amount_cents: eventAmountCents(data),
        currency: asString(data.currency) ?? "usd",
        recovery_url: asString(data.recovery_url),
        decline_code: asString(data.decline_code),
        failure_message: asString(data.failure_message),
        source_event_id: webhookId,
      });
      return;
    }
    case "payment.created":
    case "payment.authorized":
    case "payment.pending":
    case "payment.canceled":
      // Receipt only — no risk row.
      return;
    default:
      // Unknown types → 200, receipt stored, ignored.
      return;
  }
}
