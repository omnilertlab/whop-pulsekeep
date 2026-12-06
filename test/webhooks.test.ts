// Webhook tests (SPEC §9): signature pass/fail, replay window, duplicate
// webhook-id idempotency, payment.requires_action recovery_url capture,
// checkout fulfillment, install/member/membership handlers.

import { describe, expect, it } from "vitest";
import { FakeD1, seedCompany } from "./fake-d1";
import { handleWebhook, signWebhookPayload } from "../src/server/webhooks";
import type { Env } from "../src/server/env";

const SECRET = "ws_test_secret_123";

function makeEnv(db: FakeD1, overrides: Partial<Env> = {}): Env {
  return {
    DB: db as unknown as D1Database,
    ASSETS: { fetch: async () => new Response("spa", { status: 200 }) } as unknown as Fetcher,
    WHOP_APP_ID: "app_test123",
    WHOP_API_KEY: "test_api_key",
    WHOP_WEBHOOK_SECRET: SECRET,
    WHOP_API_VERSION_DATE: "2026-12-04-3",
    WHOP_JWKS_URL: "https://api.whop.com/.well-known/jwks.json",
    WHOP_API_BASE: "https://api.whop.com/api/v1",
    ...overrides,
  };
}

function headersFor(id: string, timestamp: string, signature: string) {
  return {
    get: (name: string): string | null => {
      if (name === "webhook-id") return id;
      if (name === "webhook-timestamp") return timestamp;
      if (name === "webhook-signature") return signature;
      return null;
    },
  };
}

async function signedCall(
  env: Env,
  event: Record<string, unknown>,
  opts: { webhookId?: string; timestampSeconds?: number; secret?: string; nowMs?: number } = {},
) {
  const webhookId = opts.webhookId ?? `msg_${Math.random().toString(36).slice(2, 10)}`;
  const ts = String(opts.timestampSeconds ?? Math.floor(Date.now() / 1000));
  const rawBody = JSON.stringify(event);
  const sig = await signWebhookPayload(opts.secret ?? SECRET, webhookId, ts, rawBody);
  const result = await handleWebhook(env, rawBody, headersFor(webhookId, ts, `v1,${sig}`), {
    nowMs: opts.nowMs,
  });
  return { result, webhookId, rawBody };
}

describe("webhook signature + replay", () => {
  it("accepts a validly signed payment.requires_action and captures recovery_url", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_1",
      type: "payment.requires_action",
      api_version: "v1",
      account_id: "biz_A",
      data: {
        id: "pay_1",
        user_id: "user_1",
        amount_cents: 2900,
        currency: "usd",
        recovery_url: "https://whop.com/recovery/abc123",
        decline_code: "authentication_required",
      },
    });
    expect(result.status).toBe(200);
    const risks = db.rows("risk_events");
    expect(risks).toHaveLength(1);
    expect(risks[0]?.kind).toBe("requires_action");
    expect(risks[0]?.recovery_url).toBe("https://whop.com/recovery/abc123");
    expect(risks[0]?.amount_cents).toBe(2900);
    expect(risks[0]?.company_id).toBe("biz_A");
  });

  it("accepts a valid signature when the stored secret has trailing whitespace (paste artifact)", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    // Env secret carries a trailing newline, as a Ctrl+V paste can leave;
    // the delivery itself is signed with the clean secret.
    const env = makeEnv(db, { WHOP_WEBHOOK_SECRET: SECRET + "\n" });
    const { result } = await signedCall(env, {
      id: "msg_ws",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_1", amount_cents: 100 },
    });
    expect(result.status).toBe(200);
    expect(db.rows("webhook_receipts")).toHaveLength(1);
  });

  it("rejects a bad signature with 401 and creates no risk row", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const rawBody = JSON.stringify({
      id: "msg_bad",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_1", amount_cents: 100 },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    // Sign with the WRONG secret.
    const sig = await signWebhookPayload("ws_wrong_secret", "msg_bad", ts, rawBody);
    const result = await handleWebhook(env, rawBody, headersFor("msg_bad", ts, `v1,${sig}`));
    expect(result.status).toBe(401);
    expect(db.rows("risk_events")).toHaveLength(0);
    expect(db.rows("webhook_receipts")).toHaveLength(0);
  });

  it("rejects a replayed timestamp (>300s old) with 401", async () => {
    const db = new FakeD1();
    const env = makeEnv(db);
    const nowMs = Date.now();
    const { result } = await signedCall(env, {
      id: "msg_old",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: {},
    }, { timestampSeconds: Math.floor(nowMs / 1000) - 400, nowMs });
    expect(result.status).toBe(401);
    expect(db.rows("webhook_receipts")).toHaveLength(0);
  });

  it("rejects a timestamp from the far future (>300s) with 401", async () => {
    const db = new FakeD1();
    const env = makeEnv(db);
    const nowMs = Date.now();
    const { result } = await signedCall(env, {
      id: "msg_future",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: {},
    }, { timestampSeconds: Math.floor(nowMs / 1000) + 301, nowMs });
    expect(result.status).toBe(401);
  });

  it("returns 503 when no webhook secret is configured", async () => {
    const db = new FakeD1();
    const env = makeEnv(db, { WHOP_WEBHOOK_SECRET: undefined });
    const { result } = await signedCall(env, {
      id: "msg_nosecret",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: {},
    });
    expect(result.status).toBe(503);
    expect(result.body.error).toBe("webhook_not_configured");
  });

  it("dedupes a duplicate webhook-id: second delivery is 200 with no reprocessing", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const event = {
      id: "msg_dup",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_1", amount_cents: 1500, decline_code: "card_declined" },
    };
    const first = await signedCall(env, event, { webhookId: "msg_dup" });
    expect(first.result.status).toBe(200);
    const second = await signedCall(env, event, { webhookId: "msg_dup" });
    expect(second.result.status).toBe(200);
    expect(second.result.duplicate).toBe(true);
    expect(db.rows("risk_events")).toHaveLength(1);
    expect(db.rows("webhook_receipts")).toHaveLength(1);
  });
});

describe("webhook handlers", () => {
  it("app_installation.created upserts the company; .deleted stamps uninstalled_at", async () => {
    const db = new FakeD1();
    const env = makeEnv(db);
    const created = await signedCall(env, {
      id: "msg_install",
      type: "app_installation.created",
      api_version: "v1",
      account_id: "biz_NEW",
      data: { account: { id: "biz_NEW", title: "Acme Trading Co" } },
    });
    expect(created.result.status).toBe(200);
    const companies = db.rows("companies");
    expect(companies).toHaveLength(1);
    expect(companies[0]?.slug).toBe("acme-trading-co");
    expect(companies[0]?.plan).toBe("free");

    const deleted = await signedCall(env, {
      id: "msg_uninstall",
      type: "app_installation.deleted",
      api_version: "v1",
      account_id: "biz_NEW",
      data: {},
    });
    expect(deleted.result.status).toBe(200);
    expect(db.rows("companies")[0]?.uninstalled_at).not.toBeNull();
  });

  it("member.created upserts a silent member_progress row", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_member",
      type: "member.created",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_9" },
    });
    expect(result.status).toBe(200);
    const rows = db.rows("member_progress");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.is_silent).toBe(1);
    expect(rows[0]?.user_id).toBe("user_9");
  });

  it("any event carrying experience_id caches the experiences row", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_membership_exp",
      type: "membership.updated",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_9", experience_id: "exp_hook2" },
    });
    expect(result.status).toBe(200);
    expect(db.rows("experiences")).toHaveLength(1);
    expect(db.rows("experiences")[0]).toMatchObject({ id: "exp_hook2", company_id: "biz_A" });
  });

  it("membership.updated with cancel_at_period_end creates a cancel risk row", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_cancel",
      type: "membership.updated",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_1", cancel_at_period_end: true, amount_cents: 2900 },
    });
    expect(result.status).toBe(200);
    expect(db.rows("risk_events")).toHaveLength(1);
    expect(db.rows("risk_events")[0]?.kind).toBe("cancel_at_period_end");
  });

  it("membership.updated without cancel flag creates no risk row", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_memupd",
      type: "membership.updated",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_1", cancel_at_period_end: false },
    });
    expect(result.status).toBe(200);
    expect(db.rows("risk_events")).toHaveLength(0);
  });

  it("payment.failed captures decline_code, failure_message and recovery_url", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_fail",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: {
        user_id: "user_1",
        amount_cents: 2900,
        decline_code: "insufficient_funds",
        failure_message: "Your card has insufficient funds.",
        recovery_url: "https://whop.com/recovery/xyz",
      },
    });
    expect(result.status).toBe(200);
    const risk = db.rows("risk_events")[0];
    expect(risk?.kind).toBe("payment_failed");
    expect(risk?.decline_code).toBe("insufficient_funds");
    expect(risk?.failure_message).toBe("Your card has insufficient funds.");
    expect(risk?.recovery_url).toBe("https://whop.com/recovery/xyz");
  });

  it("payment.succeeded with pro metadata fulfills the entitlement + plan", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", plan: "free" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_pay_ok",
      type: "payment.succeeded",
      api_version: "v1",
      account_id: "biz_A",
      data: {
        id: "pay_ok",
        receipt_id: "rcpt_1",
        metadata: { plan: "pro", company_id: "biz_A" },
      },
    });
    expect(result.status).toBe(200);
    expect(db.rows("entitlements")).toHaveLength(1);
    expect(db.rows("entitlements")[0]?.plan).toBe("pro");
    expect(db.rows("companies")[0]?.plan).toBe("pro");
  });

  it("payment.succeeded without plan metadata recovers a matching open risk", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    await signedCall(env, {
      id: "msg_fail2",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_1", amount_cents: 2900 },
    });
    expect(db.rows("risk_events")[0]?.status).toBe("open");
    const { result } = await signedCall(env, {
      id: "msg_pay2",
      type: "payment.succeeded",
      api_version: "v1",
      account_id: "biz_A",
      data: { id: "pay_2", user_id: "user_1", amount_cents: 2900 },
    });
    expect(result.status).toBe(200);
    expect(db.rows("risk_events")[0]?.status).toBe("recovered");
    expect(db.rows("risk_events")[0]?.resolved_at).not.toBeNull();
  });

  it("payment.created stores the receipt only — no risk row", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_created",
      type: "payment.created",
      api_version: "v1",
      account_id: "biz_A",
      data: { id: "pay_c" },
    });
    expect(result.status).toBe(200);
    expect(db.rows("risk_events")).toHaveLength(0);
    expect(db.rows("webhook_receipts")).toHaveLength(1);
  });

  it("ignores non-v1 events (receipt stored, no processing)", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_v2",
      type: "payment.failed",
      api_version: "v2",
      account_id: "biz_A",
      data: { user_id: "user_1", amount_cents: 100 },
    });
    expect(result.status).toBe(200);
    expect(db.rows("risk_events")).toHaveLength(0);
    expect(db.rows("webhook_receipts")).toHaveLength(1);
  });

  it("unknown event types return 200 with the receipt stored", async () => {
    const db = new FakeD1();
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_unknown",
      type: "something.brand_new",
      api_version: "v1",
      account_id: "biz_A",
      data: {},
    });
    expect(result.status).toBe(200);
    expect(db.rows("webhook_receipts")).toHaveLength(1);
  });
});
