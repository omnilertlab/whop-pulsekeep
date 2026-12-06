/**
 * Demo fixtures ONLY — `/demo` never calls `/api/*`.
 *
 * Three seeded companies (one per onboarding preset), each with wins, risk
 * rows, and stats. Checklist state lives in memory in this module and is
 * reset on page reload. Nothing here touches production D1 tables.
 * The public embed for slug "demo" is served from these same fixtures
 * client-side (see pages/Embed.tsx) — never the real API.
 */
import type { RiskEvent, Win } from "./api";
import type { PresetKey } from "../../shared/presets";
import { PRESETS } from "../../shared/presets";

export interface DemoCompany {
  slug: string;
  title: string;
  plan: "free" | "pro" | "scale";
  preset: PresetKey;
  memberDisplay: string;
  tenureDays: number;
  stats: {
    active_members: number;
    activated: number;
    silent: number;
    revenue_at_risk_cents: number;
    recovered_cents: number;
    wins_published: number;
    wins_pending: number;
  };
  wins: Win[];
  winsPending: Win[];
  risk: RiskEvent[];
}

const now = Date.now();
const daysAgo = (n: number) => new Date(now - n * 24 * 60 * 60 * 1000).toISOString();

export const DEMO_COMPANIES: DemoCompany[] = [
  {
    slug: "northside-trading",
    title: "Northside Trading",
    plan: "pro",
    preset: "trading",
    memberDisplay: "Alex M.",
    tenureDays: 18,
    stats: {
      active_members: 214,
      activated: 168,
      silent: 46,
      revenue_at_risk_cents: 184700,
      recovered_cents: 92300,
      wins_published: 27,
      wins_pending: 2,
    },
    wins: [
      {
        id: "win-demo-t1",
        member_display: "Alex M.",
        title: "First green week — +4.2% on the watchlist setup",
        detail: "Followed the 1% risk rule on every trade, no exceptions. Three setups, two winners, one scratch.",
        amount_cents: 41200,
        currency: "usd",
        tenure_days: 18,
        created_at: daysAgo(1),
        status: "approved",
      },
      {
        id: "win-demo-t2",
        member_display: "Priya S.",
        title: "Stuck to the plan for 10 straight trades",
        detail: "Journaled every trade. The plan held — the impulse trades stopped.",
        amount_cents: null,
        currency: "usd",
        tenure_days: 41,
        created_at: daysAgo(3),
        status: "approved",
      },
      {
        id: "win-demo-t3",
        member_display: "Dan K.",
        title: "First paper-trade setup hit target",
        detail: "Entry, stop, target all logged before the trade. Target hit on day 2.",
        amount_cents: 18750,
        currency: "usd",
        tenure_days: 9,
        created_at: daysAgo(5),
        status: "approved",
      },
    ],
    winsPending: [
      {
        id: "win-demo-t4",
        member_display: "Maya R.",
        title: "Closed my first live trade in profit",
        detail: "Small size, followed the checklist. +$86 on a single setup.",
        amount_cents: 8600,
        currency: "usd",
        tenure_days: 12,
        created_at: daysAgo(0),
        status: "pending",
      },
      {
        id: "win-demo-t5",
        member_display: "Tom W.",
        title: "Built my 5-symbol watchlist",
        detail: "Conditions written down for every symbol. No more chasing.",
        amount_cents: null,
        currency: "usd",
        tenure_days: 6,
        created_at: daysAgo(0),
        status: "pending",
      },
    ],
    risk: [
      {
        id: "risk-demo-t1",
        kind: "requires_action",
        member_display: "Jordan L.",
        amount_cents: 4900,
        currency: "usd",
        recovery_url: "https://whop.com/checkout/recovery-demo",
        failure_message: "Your bank needs you to confirm this payment (3D Secure).",
        status: "open",
        created_at: daysAgo(0),
      },
      {
        id: "risk-demo-t2",
        kind: "payment_failed",
        member_display: "Sam O.",
        amount_cents: 4900,
        currency: "usd",
        decline_code: "card_declined",
        failure_message: "Your card was declined. Update your payment method to keep access.",
        status: "open",
        created_at: daysAgo(1),
      },
      {
        id: "risk-demo-t3",
        kind: "cancel_at_period_end",
        member_display: "Chris B.",
        amount_cents: 4900,
        currency: "usd",
        status: "open",
        created_at: daysAgo(2),
      },
      {
        id: "risk-demo-t4",
        kind: "silent_member",
        member_display: "Riley P.",
        amount_cents: 4900,
        currency: "usd",
        status: "open",
        created_at: daysAgo(6),
      },
    ],
  },
  {
    slug: "cart-and-co",
    title: "Cart & Co",
    plan: "free",
    preset: "ecommerce",
    memberDisplay: "Jess T.",
    tenureDays: 24,
    stats: {
      active_members: 48,
      activated: 31,
      silent: 17,
      revenue_at_risk_cents: 0,
      recovered_cents: 0,
      wins_published: 8,
      wins_pending: 1,
    },
    wins: [
      {
        id: "win-demo-e1",
        member_display: "Jess T.",
        title: "First sale from the rewritten product page",
        detail: "Outcome-first copy, one offer, one page. Sale came in 6 hours after publishing.",
        amount_cents: 7900,
        currency: "usd",
        tenure_days: 24,
        created_at: daysAgo(2),
        status: "approved",
      },
      {
        id: "win-demo-e2",
        member_display: "Omar F.",
        title: "Fixed the checkout leak — conversion up 11%",
        detail: "One fix: removed the extra form field. Same traffic, more orders.",
        amount_cents: null,
        currency: "usd",
        tenure_days: 33,
        created_at: daysAgo(4),
        status: "approved",
      },
    ],
    winsPending: [
      {
        id: "win-demo-e3",
        member_display: "Lena G.",
        title: "First testimonial collected",
        detail: "Two sentences from a past buyer, posted with permission.",
        amount_cents: null,
        currency: "usd",
        tenure_days: 15,
        created_at: daysAgo(0),
        status: "pending",
      },
    ],
    risk: [],
  },
  {
    slug: "clarity-coaching",
    title: "Clarity Coaching",
    plan: "scale",
    preset: "coaching",
    memberDisplay: "Nina D.",
    tenureDays: 52,
    stats: {
      active_members: 632,
      activated: 540,
      silent: 92,
      revenue_at_risk_cents: 312000,
      recovered_cents: 214500,
      wins_published: 61,
      wins_pending: 0,
    },
    wins: [
      {
        id: "win-demo-c1",
        member_display: "Nina D.",
        title: "First client signed from one discovery call",
        detail: "Used the intake form + call script. Client agreed the success metric on the call.",
        amount_cents: 250000,
        currency: "usd",
        tenure_days: 52,
        created_at: daysAgo(1),
        status: "approved",
      },
      {
        id: "win-demo-c2",
        member_display: "Ben A.",
        title: "Delivered a client quick win in 36 hours",
        detail: "One visible improvement, shipped fast. Client renewed on the spot.",
        amount_cents: null,
        currency: "usd",
        tenure_days: 27,
        created_at: daysAgo(3),
        status: "approved",
      },
    ],
    winsPending: [],
    risk: [
      {
        id: "risk-demo-c1",
        kind: "payment_failed",
        member_display: "Ava H.",
        amount_cents: 9900,
        currency: "usd",
        decline_code: "insufficient_funds",
        failure_message: "The payment failed — insufficient funds. A retry is scheduled.",
        status: "open",
        created_at: daysAgo(1),
      },
      {
        id: "risk-demo-c2",
        kind: "trial_ending",
        member_display: "Leo M.",
        amount_cents: 9900,
        currency: "usd",
        status: "open",
        created_at: daysAgo(0),
      },
    ],
  },
];

/** In-memory demo checklist state: { companySlug: { stepId: completedAtIso } }. */
const demoChecklist: Record<string, Record<string, string>> = {};

export function getDemoChecklist(slug: string): Record<string, string> {
  if (!demoChecklist[slug]) {
    // Seed: first two steps of the company's preset track already done.
    const company = DEMO_COMPANIES.find((c) => c.slug === slug);
    const steps = company ? PRESETS[company.preset].steps : [];
    demoChecklist[slug] = {};
    steps.slice(0, 2).forEach((s) => {
      demoChecklist[slug][s.id] = daysAgo(7 - s.day);
    });
  }
  return demoChecklist[slug];
}

export function toggleDemoChecklist(slug: string, stepId: string): Record<string, string> {
  const current = getDemoChecklist(slug);
  if (current[stepId]) {
    delete current[stepId];
  } else {
    current[stepId] = new Date().toISOString();
  }
  return { ...current };
}

/** Demo public-wins payload for a slug (used by /embed/demo, client-side only). */
export function getDemoPublicWins(slug: string): { title: string; wins: Win[]; badge: boolean } | null {
  const company = DEMO_COMPANIES.find((c) => c.slug === slug);
  if (!company) return null;
  return { title: company.title, wins: company.wins, badge: company.plan !== "scale" };
}
