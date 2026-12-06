import TopNav from "../components/TopNav";
import WinCard from "../components/WinCard";
import RoiCalculator from "../components/RoiCalculator";
import { navigate } from "../App";
import { DEMO_COMPANIES } from "../lib/demo";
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

export default function Landing() {
  const demoWins = DEMO_COMPANIES[0].wins.slice(0, 3);
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopNav current="/" />
      <main className="mx-auto max-w-5xl px-4 pb-16">
        {/* Hero — leads with activation + wins wall, radar as Pro depth. */}
        <section className="pb-10 pt-12 sm:pt-16">
          <p className="text-sm font-medium text-emerald">For Whop sellers &amp; creators</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            Day-1 buyers become activated members. Their wins become your proof.
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">
            PulseKeep gives every new member a 30-second goal picker and a 7-day quick-win checklist, turns
            their results into a Verified Wins Wall you can embed anywhere — and, on Pro, watches the revenue
            at risk underneath it all, with 1-click 3DS rescue when a payment needs the member.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate("/demo")}
              className="rounded-md bg-emerald px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:opacity-90"
            >
              Try the live demo — no login
            </button>
            <a
              href="mailto:hi@omnilert.tech"
              className="rounded-md border border-hairline px-4 py-2.5 text-sm font-medium text-ink hover:bg-surface"
            >
              Talk to us — hi@omnilert.tech
            </a>
          </div>
          <p className="mt-4 text-sm text-muted">
            Live in 60 seconds. No empty tables — pick a preset track (Trading, E-Commerce, or Coaching) and
            your members start on Day 1.
          </p>
        </section>

        {/* Lever 1 — Activation */}
        <section className="border-t border-hairline py-10">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald">1 · Member activation</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight">Stop losing members in the first 14 days</h2>
          <p className="mt-2 max-w-2xl leading-relaxed text-muted">
            Most refunds happen before a member ever does anything. PulseKeep&apos;s 3-step goal picker and
            7-day checklist turn a Day-1 buyer into an activated member with a concrete first win — the
            cheapest churn prevention there is. No other live Whop app does Day-1 activation.
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {[
              { n: "1", t: "Pick a goal", d: "30 seconds, three choices. Trading, E-Commerce, or Coaching — matched to your hub." },
              { n: "2", t: "Follow 7 days", d: "One concrete action a day, linked to your own resources. First completion marks them activated." },
              { n: "3", t: "Log the win", d: "Day 7 ends on the Wins Wall — verified against real membership tenure, not a screenshot." },
            ].map((s) => (
              <div key={s.n} className="rounded-lg border border-hairline bg-surface p-4">
                <div className="tnum flex h-7 w-7 items-center justify-center rounded-full bg-emerald/15 text-sm font-semibold text-emerald">
                  {s.n}
                </div>
                <h3 className="mt-3 font-semibold">{s.t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{s.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Lever 2 — Verified Wins Wall */}
        <section className="border-t border-hairline py-10">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald">2 · Verified Wins Wall</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight">Social proof you can actually verify</h2>
          <p className="mt-2 max-w-2xl leading-relaxed text-muted">
            Every win is tied to real, active Whop membership tenure — “Verified Member · Day 18” — and
            approved by you in one click. Embed the wall on any page with a public link. Free tier carries
            the “Verified by PulseKeep” badge; Scale removes it.
          </p>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {demoWins.map((w) => (
              <WinCard key={w.id} win={w} />
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">
            Example wins from the demo hub “Northside Trading” —{" "}
            <button type="button" onClick={() => navigate("/demo")} className="text-ink underline underline-offset-2">
              open the full demo wall
            </button>
            .
          </p>
        </section>

        {/* Lever 3 — Radar as Pro depth */}
        <section className="border-t border-hairline py-10">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber">3 · Pro depth — Revenue-at-Risk radar</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight">Know exactly which dollars are about to leave</h2>
          <p className="mt-2 max-w-2xl leading-relaxed text-muted">
            The radar is the consequence layer of activation data, not another dunning tool. Failed payments,
            3DS actions waiting on the member, cancellations scheduled at period end, trials ending, and
            members who never activated — named, priced, and ranked by dollars. When a bank needs the member,
            PulseKeep shows them a private 1-click recovery link inside the app. Recovered revenue is counted
            only when a member acts after a PulseKeep touch — no estimated savings, ever.
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {[
              { t: "Names, not a count", d: "Every at-risk member is named with the reason and the amount — so you act on the biggest dollars first." },
              { t: "1-click 3DS rescue", d: "payment.requires_action recovery_url, delivered in-app to the member who can actually complete it." },
              { t: "Silent-member detection", d: "Members who joined but never activated are a risk input no other radar counts." },
            ].map((f) => (
              <div key={f.t} className="rounded-lg border border-hairline bg-surface p-4">
                <h3 className="font-semibold">{f.t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{f.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ROI calculator */}
        <section className="border-t border-hairline py-10">
          <RoiCalculator />
        </section>

        {/* Pricing — prices from the shared TIERS single source of truth. */}
        <section className="border-t border-hairline py-10" id="pricing">
          <h2 className="text-2xl font-bold tracking-tight">Pricing</h2>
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
                  className={`rounded-xl border bg-surface p-5 ${highlight ? "border-emerald/50" : "border-hairline"}`}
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
                        <span className="text-emerald" aria-hidden="true">✓</span>
                        {f}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => navigate("/demo")}
                    className={`mt-5 w-full rounded-md px-3 py-2 text-sm font-semibold ${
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
