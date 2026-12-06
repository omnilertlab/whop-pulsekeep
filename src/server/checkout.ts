// Server-side Whop checkout-configuration creation for tier upgrades.
// Prices come from the shared tier defs (single source of truth):
// Pro $29/mo, Scale $69/mo (Yuto-approved, supersedes the $39/$99 draft).
// Fulfillment happens ONLY from the payment.succeeded webhook — never the browser.

import { WHOP_API_VERSION_DATE, type Env } from "./env";
import { TIERS, type Plan } from "../shared/tiers";
import type { CheckoutResult } from "./types";

export class BillingNotConfigured extends Error {
  constructor(message = "WHOP_API_KEY is not configured") {
    super(message);
    this.name = "BillingNotConfigured";
  }
}

export class CheckoutError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "CheckoutError";
    this.status = status;
  }
}

export const CHECKOUT_PLANS: Plan[] = ["pro", "scale"];

/** Price in cents for a checkout plan, from the shared TIERS table. */
export function planPriceCents(plan: Plan): number {
  return TIERS[plan].price * 100;
}

/**
 * Create a recurring checkout configuration for a tier upgrade.
 * Returns {checkout_configuration_id, plan_id} for
 * iframeSdk.inAppPurchase({planId, id}). Throws BillingNotConfigured
 * (→ 503 billing_not_configured) without WHOP_API_KEY.
 */
export async function createCheckoutConfiguration(
  env: Env,
  opts: { plan: Plan; companyId: string },
  fetcher: typeof fetch = fetch,
): Promise<CheckoutResult> {
  if (!env.WHOP_API_KEY) throw new BillingNotConfigured();
  if (!CHECKOUT_PLANS.includes(opts.plan)) {
    throw new CheckoutError(400, `Plan "${opts.plan}" cannot be purchased`);
  }
  const base = (env.WHOP_API_BASE || "https://api.whop.com/api/v1").replace(/\/$/, "");
  const label = TIERS[opts.plan].label;
  const res = await fetcher(`${base}/checkout-configurations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.WHOP_API_KEY}`,
      "Api-Version-Date": env.WHOP_API_VERSION_DATE || WHOP_API_VERSION_DATE,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      variant: {
        title: `PulseKeep ${label}`,
        billing_type: "recurring",
        initial_price: planPriceCents(opts.plan),
        currency: "usd",
      },
      metadata: { company_id: opts.companyId, plan: opts.plan },
    }),
  });
  if (!res.ok) {
    throw new CheckoutError(res.status, `Whop checkout configuration failed: HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    id?: string;
    plan?: { id?: string };
    checkout_configuration_id?: string;
    plan_id?: string;
  };
  const checkout_configuration_id = data.id ?? data.checkout_configuration_id ?? "";
  const plan_id = data.plan?.id ?? data.plan_id ?? "";
  if (!checkout_configuration_id || !plan_id) {
    throw new CheckoutError(502, "Whop checkout configuration response missing ids");
  }
  return { checkout_configuration_id, plan_id };
}
