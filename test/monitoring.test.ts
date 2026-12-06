// [WHOP] instant Telegram alerts (SPEC §11 / MONITORING.md): lifecycle
// alerts on install / uninstall / paid plan, plus the unconditional
// payment.failed risk alert. Rules under test:
// - every message starts with "[WHOP]" and goes to the [WHOP] channel
// - alert sends never fail the webhook (2xx + D1 writes still land)
// - dedupe on webhook-id means a redelivered event alerts exactly once
// - no TELEGRAM_BOT_TOKEN → no fetch call at all, webhook still 200

import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeD1, seedCompany } from "./fake-d1";
import { handleWebhook, signWebhookPayload } from "../src/server/webhooks";
import { saveAlertSettings } from "../src/server/notify";
import type { Env } from "../src/server/env";

const SECRET = "ws_test_secret_123";
const BOT_TOKEN = "test_bot_token";
const DEFAULT_CHAT = "-1005765585746";

interface TelegramCall {
  url: string;
  body: Record<string, unknown>;
}

let telegramCalls: TelegramCall[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  telegramCalls = [];
});

function stubTelegramOk() {
  vi.stubGlobal(
    "fetch",
    (async (url: string | URL, init?: RequestInit) => {
      telegramCalls.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
    }) as unknown as typeof fetch,
  );
}

function makeEnv(db: FakeD1, overrides: Partial<Env> = {}): Env {
  return {
    DB: db as unknown as D1Database,
    ASSETS: { fetch: async () => new Response("spa", { status: 200 }) } as unknown as Fetcher,
    WHOP_APP_ID: "app_test123",
    WHOP_API_KEY: "test_api_key",
    WHOP_WEBHOOK_SECRET: SECRET,
    TELEGRAM_BOT_TOKEN: BOT_TOKEN,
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
  opts: { webhookId?: string } = {},
) {
  const webhookId = opts.webhookId ?? `msg_${Math.random().toString(36).slice(2, 10)}`;
  const ts = String(Math.floor(Date.now() / 1000));
  const rawBody = JSON.stringify(event);
  const sig = await signWebhookPayload(SECRET, webhookId, ts, rawBody);
  const result = await handleWebhook(env, rawBody, headersFor(webhookId, ts, `v1,${sig}`));
  return { result, webhookId };
}

function alertTexts(): string[] {
  return telegramCalls.map((c) => String((c.body as Record<string, unknown>).text ?? ""));
}

describe("[WHOP] lifecycle alerts", () => {
  it("app_installation.created sends a [WHOP] new-install alert to the channel", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_inst",
      type: "app_installation.created",
      api_version: "v1",
      account_id: "biz_NEW",
      data: { account: { id: "biz_NEW", title: "Acme Trading Co" } },
    });
    expect(result.status).toBe(200);
    expect(telegramCalls).toHaveLength(1);
    expect(telegramCalls[0]?.url).toContain(`bot${BOT_TOKEN}/sendMessage`);
    expect(telegramCalls[0]?.body.chat_id).toBe(DEFAULT_CHAT);
    const text = alertTexts()[0] ?? "";
    expect(text.startsWith("[WHOP]")).toBe(true);
    expect(text).toContain("new install");
    expect(text).toContain("Acme Trading Co");
    expect(text).toContain("biz_NEW");
    expect(text).toContain("Free ($0/mo)");
  });

  it("app_installation.deleted sends a [WHOP] uninstalled alert", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", title: "Company A" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_uninst",
      type: "app_installation.deleted",
      api_version: "v1",
      account_id: "biz_A",
      data: {},
    });
    expect(result.status).toBe(200);
    expect(telegramCalls).toHaveLength(1);
    const text = alertTexts()[0] ?? "";
    expect(text.startsWith("[WHOP]")).toBe(true);
    expect(text).toContain("uninstalled");
    expect(text).toContain("Company A");
    expect(db.rows("companies")[0]?.uninstalled_at).not.toBeNull();
  });

  it("payment.succeeded pro from free sends a new-Pro-subscriber alert ($29/mo)", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", title: "Company A", plan: "free" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_pro",
      type: "payment.succeeded",
      api_version: "v1",
      account_id: "biz_A",
      data: {
        id: "pay_pro",
        receipt_id: "rcpt_pro",
        metadata: { plan: "pro", company_id: "biz_A" },
      },
    });
    expect(result.status).toBe(200);
    expect(db.rows("entitlements")[0]?.plan).toBe("pro");
    expect(telegramCalls).toHaveLength(1);
    const text = alertTexts()[0] ?? "";
    expect(text.startsWith("[WHOP]")).toBe(true);
    expect(text).toContain("new Pro subscriber");
    expect(text).toContain("Pro ($29/mo)");
    expect(text).toContain("Company A");
  });

  it("payment.succeeded scale from pro sends an upgrade alert ($69/mo, was Pro)", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", title: "Company A", plan: "pro" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_scale",
      type: "payment.succeeded",
      api_version: "v1",
      account_id: "biz_A",
      data: {
        id: "pay_scale",
        receipt_id: "rcpt_scale",
        metadata: { plan: "scale", company_id: "biz_A" },
      },
    });
    expect(result.status).toBe(200);
    expect(db.rows("companies")[0]?.plan).toBe("scale");
    expect(telegramCalls).toHaveLength(1);
    const text = alertTexts()[0] ?? "";
    expect(text).toContain("upgraded to Scale");
    expect(text).toContain("Scale ($69/mo)");
    expect(text).toContain("Was: Pro ($29/mo)");
  });

  it("payment.succeeded without plan metadata sends no lifecycle alert", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_rec",
      type: "payment.succeeded",
      api_version: "v1",
      account_id: "biz_A",
      data: { id: "pay_rec", user_id: "user_1", amount_cents: 2900 },
    });
    expect(result.status).toBe(200);
    expect(telegramCalls).toHaveLength(0);
  });

  it("TELEGRAM_CHAT_ID env override is honoured", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    const env = makeEnv(db, { TELEGRAM_CHAT_ID: "-1009999999999" });
    await signedCall(env, {
      id: "msg_inst2",
      type: "app_installation.created",
      api_version: "v1",
      account_id: "biz_NEW",
      data: { account: { id: "biz_NEW", title: "Acme" } },
    });
    expect(telegramCalls).toHaveLength(1);
    expect(telegramCalls[0]?.body.chat_id).toBe("-1009999999999");
  });
});

describe("[WHOP] payment.failed risk alert", () => {
  it("alerts on a FREE company too — amount + member, exactly once", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", title: "Company A", plan: "free" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_fail_free",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: {
        user_id: "user_1",
        amount_cents: 2900,
        currency: "usd",
        decline_code: "insufficient_funds",
      },
    });
    expect(result.status).toBe(200);
    expect(db.rows("risk_events")).toHaveLength(1);
    expect(telegramCalls).toHaveLength(1);
    const text = alertTexts()[0] ?? "";
    expect(text.startsWith("[WHOP]")).toBe(true);
    expect(text).toContain("revenue at risk");
    expect(text).toContain("$29.00 USD");
    expect(text).toContain("user_1");
    expect(text).toContain("insufficient_funds");
  });

  it("alerts exactly once on a PRO company (no double-send from the gated path)", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", title: "Company A", plan: "pro" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_fail_pro",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_1", amount_cents: 2900 },
    });
    expect(result.status).toBe(200);
    expect(telegramCalls).toHaveLength(1);
  });

  it("a duplicate webhook-id alerts only once", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const event = {
      id: "msg_dup_alert",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_1", amount_cents: 1500 },
    };
    const first = await signedCall(env, event, { webhookId: "msg_dup_alert" });
    expect(first.result.status).toBe(200);
    const second = await signedCall(env, event, { webhookId: "msg_dup_alert" });
    expect(second.result.status).toBe(200);
    expect(second.result.duplicate).toBe(true);
    expect(telegramCalls).toHaveLength(1);
    expect(db.rows("risk_events")).toHaveLength(1);
  });
});

describe("[WHOP] alert failure safety", () => {
  it("no TELEGRAM_BOT_TOKEN → no fetch, webhook still 200", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db, { TELEGRAM_BOT_TOKEN: undefined });
    const { result } = await signedCall(env, {
      id: "msg_notok",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_1", amount_cents: 2900 },
    });
    expect(result.status).toBe(200);
    expect(telegramCalls).toHaveLength(0);
    expect(db.rows("risk_events")).toHaveLength(1);
  });

  it("a throwing Telegram fetch still returns 200 and the risk row still lands", async () => {
    vi.stubGlobal(
      "fetch",
      (async () => {
        throw new Error("network down");
      }) as unknown as typeof fetch,
    );
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A" });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_throw",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_A",
      data: { user_id: "user_1", amount_cents: 2900 },
    });
    expect(result.status).toBe(200);
    expect(db.rows("risk_events")).toHaveLength(1);
  });

  it("a non-ok Telegram response still returns 200", async () => {
    vi.stubGlobal(
      "fetch",
      (async () => new Response(JSON.stringify({ ok: false }), { status: 500 })) as unknown as typeof fetch,
    );
    const db = new FakeD1();
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_500",
      type: "app_installation.created",
      api_version: "v1",
      account_id: "biz_NEW",
      data: { account: { id: "biz_NEW", title: "Acme" } },
    });
    expect(result.status).toBe(200);
    expect(db.rows("companies")).toHaveLength(1);
  });
});

describe("seller-configured risk notifications (notify.ts wiring)", () => {
  const DISCORD_URL = "https://discord.com/api/webhooks/1/abc";

  async function seedProCompanyWithDiscord(db: FakeD1) {
    await seedCompany(db, { id: "biz_B", title: "Company B", plan: "pro" });
    await saveAlertSettings(db as unknown as D1Database, "biz_B", {
      discord_webhook_url: DISCORD_URL,
      risk_alerts_enabled: true,
    });
  }

  it("payment.failed on a Pro company posts the seller Discord alert as well as the operator [WHOP] alert", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedProCompanyWithDiscord(db);
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_fail_pro",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_B",
      data: {
        user_id: "user_1",
        amount_cents: 2900,
        currency: "usd",
        decline_code: "card_declined",
        failure_message: "The bank declined this card.",
      },
    });
    expect(result.status).toBe(200);
    expect(db.rows("risk_events")).toHaveLength(1);
    expect(telegramCalls.filter((c) => c.url.startsWith(DISCORD_URL))).toHaveLength(1);
    expect(telegramCalls.some((c) => c.url.includes("api.telegram.org"))).toBe(true);
  });

  it("payment.requires_action on a Pro company posts the seller Discord alert via maybeAlert", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedProCompanyWithDiscord(db);
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_3ds_pro",
      type: "payment.requires_action",
      api_version: "v1",
      account_id: "biz_B",
      data: {
        user_id: "user_1",
        amount_cents: 2900,
        currency: "usd",
        recovery_url: "https://whop.com/checkout/recovery-demo",
      },
    });
    expect(result.status).toBe(200);
    expect(db.rows("risk_events")).toHaveLength(1);
    expect(telegramCalls.filter((c) => c.url.startsWith(DISCORD_URL))).toHaveLength(1);
  });

  it("payment.failed on a Free company sends no seller alert (Pro/Scale gate)", async () => {
    stubTelegramOk();
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_F", title: "Company F", plan: "free" });
    await saveAlertSettings(db as unknown as D1Database, "biz_F", {
      discord_webhook_url: DISCORD_URL,
      risk_alerts_enabled: true,
    });
    const env = makeEnv(db);
    const { result } = await signedCall(env, {
      id: "msg_fail_free",
      type: "payment.failed",
      api_version: "v1",
      account_id: "biz_F",
      data: { user_id: "user_1", amount_cents: 2900 },
    });
    expect(result.status).toBe(200);
    expect(telegramCalls.filter((c) => c.url.startsWith(DISCORD_URL))).toHaveLength(0);
  });
});
