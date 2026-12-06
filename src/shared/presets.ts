export type PresetKey = "trading" | "ecommerce" | "coaching";

export interface PresetStep {
  id: string;
  title: string;
  detail: string;
  day: number;
  resource_url?: string | null;
}

export interface Preset {
  key: PresetKey;
  label: string;
  tagline: string;
  steps: PresetStep[];
}

export const PRESETS: Record<PresetKey, Preset> = {
  trading: {
    key: "trading",
    label: "Trading & Markets",
    tagline: "First trade setup in 7 days — no guesswork, no blown account.",
    steps: [
      { id: "t1", title: "Set your risk rule", detail: "Write down the max you will risk per trade — 1% of account, no exceptions.", day: 1 },
      { id: "t2", title: "Watch the starter breakdown", detail: "Watch the hub's market-structure walkthrough and note the three setups it names.", day: 2 },
      { id: "t3", title: "Paper-trade one setup", detail: "Place one paper trade using the setup from day 2 and log entry, stop, target.", day: 3 },
      { id: "t4", title: "Journal the trade", detail: "Score your paper trade: did you follow the plan? What broke?", day: 4 },
      { id: "t5", title: "Join the live room once", detail: "Sit in one live session, ask one question, write down one thing you learned.", day: 5 },
      { id: "t6", title: "Define your watchlist", detail: "Build a 5-symbol watchlist with the exact conditions that would trigger an entry.", day: 6 },
      { id: "t7", title: "Log your first win", detail: "Post your first completed setup — paper or live — to the Wins Wall.", day: 7 },
    ],
  },
  ecommerce: {
    key: "ecommerce",
    label: "E-Commerce & Agencies",
    tagline: "First store win in 7 days — from setup to first sale signal.",
    steps: [
      { id: "e1", title: "Pick your one offer", detail: "Choose the single product or service you will push this week. One offer, one page.", day: 1 },
      { id: "e2", title: "Audit your storefront", detail: "Run the hub's storefront checklist: load speed, hero, trust signals, checkout.", day: 2 },
      { id: "e3", title: "Write one product page", detail: "Rewrite one product page using the hub's copy framework — outcome first, features second.", day: 3 },
      { id: "e4", title: "Set up one traffic channel", detail: "Launch one channel only — organic short-form or one small paid test.", day: 4 },
      { id: "e5", title: "Collect one testimonial", detail: "Ask one past buyer for a two-sentence result. Post it, with permission.", day: 5 },
      { id: "e6", title: "Fix the leak", detail: "Find the biggest drop-off in your funnel and ship one fix for it.", day: 6 },
      { id: "e7", title: "Log your first win", detail: "Post your first sale, lead, or conversion lift to the Wins Wall.", day: 7 },
    ],
  },
  coaching: {
    key: "coaching",
    label: "Coaching & SaaS",
    tagline: "First client result in 7 days — a system, not a pep talk.",
    steps: [
      { id: "c1", title: "Define the outcome", detail: "Write the single measurable outcome your client gets in the first 30 days.", day: 1 },
      { id: "c2", title: "Map the first session", detail: "Outline session one end-to-end: opening question, exercise, homework.", day: 2 },
      { id: "c3", title: "Ship your intake form", detail: "Publish the hub's intake form and send it to one real prospect.", day: 3 },
      { id: "c4", title: "Run one discovery call", detail: "Run one call using the hub's script. Record the prospect's exact words.", day: 4 },
      { id: "c5", title: "Set the success metric", detail: "Agree one number with your client that proves the engagement worked.", day: 5 },
      { id: "c6", title: "Deliver one quick win", detail: "Ship one small, visible improvement for your client inside 48 hours.", day: 6 },
      { id: "c7", title: "Log your first win", detail: "Post your client's first result to the Wins Wall — with their permission.", day: 7 },
    ],
  },
};

export const PRESET_KEYS = Object.keys(PRESETS) as PresetKey[];
