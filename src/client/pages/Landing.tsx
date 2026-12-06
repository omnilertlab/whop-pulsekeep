import { useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  BellRing,
  Check,
  Link2,
  ShieldCheck,
  TrendingUp,
  Trophy,
  Zap,
} from "lucide-react";
import TopNav from "../components/TopNav";
import WinCard from "../components/WinCard";
import RoiCalculator from "../components/RoiCalculator";
import HeroPreview from "../components/HeroPreview";
import BentoCard from "../components/BentoCard";
import ProgressRing from "../components/ProgressRing";
import MiniSparkline from "../components/MiniSparkline";
import Avatar from "../components/Avatar";
import { navigate } from "../App";
import { DEMO_COMPANIES } from "../lib/demo";
import { PRESETS } from "../../shared/presets";
import { TIERS, type Plan } from "../../shared/tiers";

const PLAN_ORDER: Plan[] = ["free", "pro", "scale"];

const PLAN_BLURBS: Record<Plan, string> = {
  free: "Prove the loop on your first 50 members.",
  pro: "Activation + proof + the rescue radar, for growing hubs.",
  scale: "White-label proof and export for serious operators.",
};

const PLAN_FEATURES: Record<Plan, string[]> = {
  free: [
    "Up to 50 active members",
    "1 onboarding track (7-day checklist)",
    "Up to 10 published Verified Wins",
    "Public Wins Wall with “Verified by PulseKeep” badge",
  ],
  pro: [
    "Up to 500 active members",
    "Unlimited tracks & verified wins",
    "Revenue-at-Risk & 3DS rescue radar",
    "Silent-member detection",
    "Automated Telegram risk alerts",
  ],
  scale: [
    "Unlimited members",
    "White-label Wins Wall + custom accent",
    "CSV revenue-risk export",
    "1-click rescue playbooks",
    "Everything in Pro",
  ],
};

/** Mini interactive checklist for the bento — the real steps members see. */
function BentoChecklist() {
  const steps = PRESETS.trading.steps.slice(0, 3);
  const [done, setDone] = useState<Record<string, boolean>>({ [steps[0].id]: true });
  const doneCount = steps.filter((s) => done[s.id]).length;
  return (
    <div className="mt-4 rounded-lg border border-hairline bg-canvas p-3.5">
      <div className="flex items-center gap-3">
        <ProgressRing
          fraction={doneCount / steps.length}
          size={44}
          stroke={5}
          label={`${doneCount}/${steps.length}`}
          ariaLabel={`${doneCount} of ${steps.length} steps done`}
        />
        <p className="text-sm font-medium text-ink">
          7-day quick-win checklist
          <span className="block text-xs font-normal text-muted">Tap a step — this is what your members see.</span>
        </p>
      </div>
      <ul className="mt-3 space-y-1.5">
        {steps.map((step) => {
          const isDone = Boolean(done[step.id]);
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => setDone((d) => ({ ...d, [step.id]: !d[step.id] }))}
                className={`flex w-full items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-all duration-200 ${
                  isDone ? "border-emerald/30 bg-emerald/5" : "border-hairline bg-surface hover:border-white/15"
                }`}
                aria-pressed={isDone}
              >
                <span
                  className={`inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors duration-200 ${
                    isDone ? "border-emerald bg-emerald text-[#09090B]" : "border-hairline text-transparent"
                  }`}
                >
                  <Check size={11} strokeWidth={3} aria-hidden="true" />
                </span>
                <span className={`min-w-0 flex-1 text-sm ${isDone ? "text-muted line-through" : "text-ink"}`}>
                  {step.title}
                </span>
                <span className="tnum shrink-0 text-[11px] text-muted">Day {step.day}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Mini embed mock for the bento — two compact win rows + copy link. */
function BentoEmbedMock() {
  const [copied, setCopied] = useState(false);
  const wins = DEMO_COMPANIES[0].wins.slice(0, 2);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText("https://pulsekeep.yazduniaca.workers.dev/embed/northside-trading");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — the link is shown below the button instead.
    }
  }
  return (
    <div className="mt-4 rounded-lg border border-hairline bg-canvas p-3.5">
      <div className="space-y-2">
        {wins.map((w) => (
          <div key={w.id} className="flex items-center gap-2.5 rounded-md border border-hairline bg-surface px-3 py-2">
            <Avatar name={w.member_display} size="sm" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{w.title}</span>
            <span className="tnum shrink-0 rounded-full bg-emerald/10 px-2 py-0.5 text-xs font-semibold text-emerald">
              ${w.amount_cents ? Math.round(w.amount_cents / 100) : "—"}
            </span>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => void copyLink()}
        className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-hairline px-3 py-1.5 text-sm text-muted transition-colors hover:text-ink"
      >
        <Link2 size={14} aria-hidden="true" />
        {copied ? "Embed link copied" : "Copy embed link"}
      </button>
    </div>
  );
}

function CardEyebrow({ icon: Icon, tone, children }: { icon: typeof Zap; tone: string; children: string }) {
  return (
    <p className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide ${tone}`}>
      <Icon size={13} aria-hidden="true" />
      {children}
    </p>
  );
}

export default function Landing() {
  const demoWins = DEMO_COMPANIES[0].wins.slice(0, 3);
  const northside = DEMO_COMPANIES[0];
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopNav current="/" />
      <main className="mx-auto max-w-6xl px-4 pb-16">
        {/* Hero — split: copy left, live interactive preview right.
            Generous top padding so the sticky header never clips the headline. */}
        <section className="grid items-center gap-10 pb-12 pt-16 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-sm font-medium text-emerald">
              <Zap size={13} aria-hidden="true" />
              For Whop sellers &amp; creators
            </p>
            <h1 className="mt-4 max-w-2xl text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl">
              Day-1 buyers become activated members. Their wins become your proof.
            </h1>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted">
              PulseKeep gives every new member a 30-second goal picker and a 7-day quick-win checklist, turns
              their results into a Verified Wins Wall you can embed anywhere — and, on Pro, watches the
              revenue at risk underneath it all, with 1-click rescue when a payment needs the member.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate("/demo")}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald px-4 py-2.5 text-sm font-semibold text-[#09090B] transition-opacity hover:opacity-90"
              >
                Try the live demo — no login
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <a
                href="mailto:hi@omnilert.tech"
                className="rounded-md border border-hairline px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface"
              >
                Talk to us — hi@omnilert.tech
              </a>
            </div>
            <p className="mt-4 text-sm text-muted">
              Live in 60 seconds. Pick a preset track (Trading, E-Commerce, or Coaching) and your members
              start on Day 1.
            </p>
          </div>
          <div className="animate-fade-up">
            <HeroPreview />
          </div>
        </section>

        {/* Bento — how PulseKeep pays for itself. Every card embeds a live mini visual. */}
        <section className="border-t border-hairline py-12">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald">How PulseKeep pays for itself</p>
          <h2 className="mt-2 max-w-2xl text-2xl font-bold tracking-tight sm:text-3xl">
            Activation first. Proof second. The rescue radar underneath.
          </h2>
          <p className="mt-2 max-w-2xl leading-relaxed text-muted">
            Most refunds happen before a member ever does anything. PulseKeep fixes the first 14 days — and
            turns the members who stay into the proof that sells the next ones.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-6">
            <BentoCard className="md:col-span-2 lg:col-span-4">
              <CardEyebrow icon={Zap} tone="text-emerald">
                1 · Member activation
              </CardEyebrow>
              <h3 className="mt-2 text-lg font-semibold">Stop losing members in the first 14 days</h3>
              <p className="mt-1 max-w-lg text-sm leading-relaxed text-muted">
                A 3-step goal picker builds a 7-day checklist linked to your own resources. One concrete
                action a day — the first completion marks the member activated. No other live Whop app does
                Day-1 activation.
              </p>
              <BentoChecklist />
            </BentoCard>

            <BentoCard className="lg:col-span-2">
              <CardEyebrow icon={BadgeCheck} tone="text-emerald">
                2 · Verified wins
              </CardEyebrow>
              <h3 className="mt-2 text-lg font-semibold">Proof you can verify</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Every win is tied to real membership tenure and approved by you in one click.
              </p>
              <div className="mt-4 rounded-lg border border-hairline bg-canvas p-3.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name="Alex M." size="md" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      Alex M.
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald">
                        <BadgeCheck size={13} aria-hidden="true" />
                        Day 18
                      </span>
                    </p>
                    <p className="truncate text-xs text-muted">First green week — +4.2% on the watchlist</p>
                  </div>
                  <span className="tnum ml-auto shrink-0 rounded-full bg-emerald/10 px-2 py-0.5 text-sm font-semibold text-emerald">
                    $412
                  </span>
                </div>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs text-muted">Wins published · demo hub</p>
                    <p className="tnum mt-0.5 text-lg font-semibold text-ink">27</p>
                  </div>
                  <MiniSparkline points={[4, 7, 6, 11, 14, 19, 27]} ariaLabel="Wins published rising over 7 weeks" />
                </div>
              </div>
            </BentoCard>

            <BentoCard className="lg:col-span-2">
              <CardEyebrow icon={BellRing} tone="text-rose">
                3 · Pro depth — rescue
              </CardEyebrow>
              <h3 className="mt-2 text-lg font-semibold">1-click failed-card &amp; 3DS rescue inside your hub</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                When a bank needs the member, PulseKeep puts the confirmation link in front of them — inside
                the hub, no email chase.
              </p>
              <div className="mt-4 rounded-lg border border-rose/30 bg-rose/5 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-rose">
                    <span className="h-2 w-2 rounded-full bg-rose" aria-hidden="true" />
                    Jordan L. · bank check needed
                  </span>
                  <span className="tnum text-sm font-semibold text-ink">$49/mo</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  One click sends the rescue link. Every hour of delay lowers the chance it clears.
                </p>
              </div>
            </BentoCard>

            <BentoCard className="md:col-span-2 lg:col-span-4">
              <CardEyebrow icon={TrendingUp} tone="text-amber">
                Revenue-at-Risk radar
              </CardEyebrow>
              <h3 className="mt-2 text-lg font-semibold">Know exactly which dollars are about to leave</h3>
              <p className="mt-1 max-w-lg text-sm leading-relaxed text-muted">
                Failed payments, bank checks waiting on the member, cancellations at period end, trials
                ending, and members who never activated — named, priced, and ranked by dollars.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-hairline bg-canvas p-3.5">
                  <p className="text-xs text-muted">Still at risk / mo</p>
                  <p className="tnum mt-1 text-xl font-semibold text-rose">
                    ${(northside.stats.revenue_at_risk_cents / 100).toLocaleString("en-US")}
                  </p>
                  <MiniSparkline
                    points={[1200, 1450, 1380, 1620, 1847]}
                    tone="rose"
                    ariaLabel="At-risk revenue over 5 weeks"
                  />
                </div>
                <div className="rounded-lg border border-hairline bg-canvas p-3.5">
                  <p className="text-xs text-muted">Recovered — counted only</p>
                  <p className="tnum mt-1 text-xl font-semibold text-emerald">
                    ${(northside.stats.recovered_cents / 100).toLocaleString("en-US")}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Counted only when a member acts after a PulseKeep touch.
                  </p>
                </div>
                <div className="rounded-lg border border-hairline bg-canvas p-3.5">
                  <p className="text-xs text-muted">Silent members</p>
                  <p className="tnum mt-1 text-xl font-semibold text-amber">{northside.stats.silent}</p>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Joined, never activated — the risk no other radar counts.
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted">Figures from the demo hub, Northside Trading.</p>
            </BentoCard>

            <BentoCard className="lg:col-span-3">
              <CardEyebrow icon={Link2} tone="text-emerald">
                Embed anywhere
              </CardEyebrow>
              <h3 className="mt-2 text-lg font-semibold">A wall you can put anywhere</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Embed the Verified Wins Wall on any page with a public link. Free carries the “Verified by
                PulseKeep” badge; Scale removes it and matches your own accent.
              </p>
              <BentoEmbedMock />
            </BentoCard>

            <BentoCard className="lg:col-span-3">
              <CardEyebrow icon={ShieldCheck} tone="text-emerald">
                Proof, not promises
              </CardEyebrow>
              <h3 className="mt-2 text-lg font-semibold">We count what members actually do</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                No estimated savings, ever. What you see on this page is either your live data or demo data
                labelled as demo.
              </p>
              <ul className="mt-4 space-y-2">
                {[
                  "No invented percentages or claimed results",
                  "Recovered revenue counted only on a real member action",
                  "Demo wins and figures labelled as demo throughout",
                ].map((t) => (
                  <li key={t} className="flex items-start gap-2 text-sm text-muted">
                    <Check size={15} className="mt-0.5 shrink-0 text-emerald" aria-hidden="true" />
                    {t}
                  </li>
                ))}
              </ul>
            </BentoCard>
          </div>
        </section>

        {/* Wins Wall — live demo wins. */}
        <section className="border-t border-hairline py-12">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald">
            <Trophy size={13} aria-hidden="true" />
            Verified Wins Wall
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Social proof you can actually verify</h2>
          <p className="mt-2 max-w-2xl leading-relaxed text-muted">
            Every win is tied to real, active membership tenure and approved by the seller in one click.
            Embed the wall on any page with a public link.
          </p>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {demoWins.map((w) => (
              <WinCard key={w.id} win={w} />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/demo")}
              className="rounded-md bg-emerald px-3.5 py-2 text-sm font-semibold text-[#09090B] transition-opacity hover:opacity-90"
            >
              Open the full demo wall
            </button>
            <button
              type="button"
              onClick={() => navigate("/embed/demo")}
              className="rounded-md border border-hairline px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              View the public wall
            </button>
            <p className="text-xs text-muted">Example wins from the demo hub “Northside Trading”.</p>
          </div>
        </section>

        {/* ROI calculator */}
        <section className="border-t border-hairline py-12">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald">Do the maths</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">What is at-risk revenue worth to you?</h2>
          <div className="mt-5">
            <RoiCalculator />
          </div>
        </section>

        {/* Pricing — prices from the shared TIERS single source of truth. */}
        <section className="scroll-mt-24 border-t border-hairline py-12" id="pricing">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Pricing</h2>
          <p className="mt-2 max-w-2xl leading-relaxed text-muted">
            Start free. Upgrade when the radar or the white-label wall pays for itself. Billed through Whop,
            cancel anytime.
          </p>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {PLAN_ORDER.map((plan) => {
              const tier = TIERS[plan];
              const highlight = plan === "pro";
              return (
                <div
                  key={plan}
                  className={`edge-highlight rounded-xl border bg-surface p-5 transition-all duration-200 hover:-translate-y-0.5 ${
                    highlight ? "border-emerald/50" : "border-hairline hover:border-white/15"
                  }`}
                >
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-lg font-semibold">{tier.label}</h3>
                    {highlight ? (
                      <span className="rounded-full bg-emerald/15 px-2 py-0.5 text-xs font-semibold text-emerald">
                        Most popular
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm text-muted">{PLAN_BLURBS[plan]}</p>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="tnum text-3xl font-bold">${tier.price}</span>
                    <span className="text-sm text-muted">/ month</span>
                  </div>
                  <ul className="mt-4 space-y-2">
                    {PLAN_FEATURES[plan].map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm text-muted">
                        <Check size={15} className="mt-0.5 shrink-0 text-emerald" aria-hidden="true" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => navigate("/demo")}
                    className={`mt-5 w-full rounded-md px-3 py-2 text-sm font-semibold transition-opacity ${
                      highlight ? "bg-emerald text-[#09090B] hover:opacity-90" : "border border-hairline text-ink hover:bg-canvas"
                    }`}
                  >
                    {plan === "free" ? "Start free — try the demo" : `See ${tier.label} in the demo`}
                  </button>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Limits are enforced server-side: Free tracks up to 50 active members, 1 track, 10 published wins.
            Pro tracks up to 500 members with unlimited tracks and wins. Scale is unlimited.
          </p>
        </section>

        <footer className="border-t border-hairline pt-8 text-sm text-muted">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span>
              Support:{" "}
              <a href="mailto:hi@omnilert.tech" className="text-ink underline underline-offset-2">
                hi@omnilert.tech
              </a>
            </span>
            <a href="https://omnilert.tech" target="_blank" rel="noreferrer" className="text-ink underline underline-offset-2">
              omnilert.tech
            </a>
            <a href="https://github.com/omnilertlab" target="_blank" rel="noreferrer" className="text-ink underline underline-offset-2">
              github.com/omnilertlab
            </a>
          </div>
          <p className="mt-3 text-xs">PulseKeep by OmniLertLab — Member Activation &amp; Verified Wins for Whop.</p>
        </footer>
      </main>
    </div>
  );
}
