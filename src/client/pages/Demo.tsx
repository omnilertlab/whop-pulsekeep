import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CreditCard,
  Gauge,
  ShoppingBag,
  TrendingUp,
  Trophy,
  User,
  Users,
} from "lucide-react";
import TopNav from "../components/TopNav";
import Stat from "../components/Stat";
import WinCard from "../components/WinCard";
import Checklist from "../components/Checklist";
import RiskRow from "../components/RiskRow";
import EmptyState from "../components/EmptyState";
import UpgradeModal from "../components/UpgradeModal";
import RevenueRiskGauge from "../components/RevenueRiskGauge";
import { DEMO_COMPANIES, getDemoChecklist, toggleDemoChecklist, type DemoCompany } from "../lib/demo";
import { formatCount, formatMoney, type RiskEvent, type Win } from "../lib/api";
import { PRESETS, type PresetKey } from "../../shared/presets";

type View = "member" | "seller" | "wall";

const VIEWS: { key: View; label: string; short: string; icon: typeof User }[] = [
  { key: "member", label: "Member Experience", short: "Member", icon: User },
  { key: "seller", label: "Seller Radar", short: "Radar", icon: Gauge },
  { key: "wall", label: "Public Wins Wall", short: "Wall", icon: Trophy },
];

const PRESET_ICONS: Record<PresetKey, typeof TrendingUp> = {
  trading: TrendingUp,
  ecommerce: ShoppingBag,
  coaching: Users,
};

const GOALS: Record<PresetKey, string[]> = {
  trading: ["Make my first profitable setup", "Trade with a strict risk rule", "Build a watchlist system"],
  ecommerce: ["Get my first sale from the new page", "Fix the biggest funnel leak", "Collect my first testimonial"],
  coaching: ["Sign my first client", "Deliver a client quick win", "Systemise my first session"],
};

export default function Demo() {
  const [companySlug, setCompanySlug] = useState(DEMO_COMPANIES[0].slug);
  const [view, setView] = useState<View>("member");
  const [checklistVersion, setChecklistVersion] = useState(0);
  const [goal, setGoal] = useState<string | null>(GOALS[DEMO_COMPANIES[0].preset][0]);
  const [risk, setRisk] = useState<RiskEvent[]>(DEMO_COMPANIES[0].risk);
  const [pending, setPending] = useState<Win[]>(DEMO_COMPANIES[0].winsPending);
  const [myWins, setMyWins] = useState<Win[]>([]);
  const [winTitle, setWinTitle] = useState("");
  const [winAmount, setWinAmount] = useState("");
  const [winNote, setWinNote] = useState<string | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  const company: DemoCompany = useMemo(
    () => DEMO_COMPANIES.find((c) => c.slug === companySlug) ?? DEMO_COMPANIES[0],
    [companySlug],
  );
  const preset = PRESETS[company.preset];
  const checklist = getDemoChecklist(company.slug);
  void checklistVersion;

  function switchCompany(slug: string) {
    const next = DEMO_COMPANIES.find((c) => c.slug === slug) ?? DEMO_COMPANIES[0];
    setCompanySlug(next.slug);
    setRisk(next.risk);
    setPending(next.winsPending);
    setMyWins([]);
    setGoal(GOALS[next.preset][0]);
    setWinNote(null);
  }

  const recoveryRisk = risk.find((r) => r.recovery_url);

  function submitDemoWin() {
    if (!winTitle.trim()) return;
    const amountCents = winAmount.trim() ? Math.round(Number(winAmount) * 100) : null;
    const win: Win = {
      id: `win-demo-mine-${Date.now()}`,
      member_display: company.memberDisplay,
      title: winTitle.trim(),
      detail: null,
      amount_cents: Number.isFinite(amountCents) ? amountCents : null,
      currency: "usd",
      tenure_days: company.tenureDays,
      created_at: new Date().toISOString(),
      status: "pending",
    };
    setMyWins((prev) => [win, ...prev]);
    setWinTitle("");
    setWinAmount("");
    setWinNote("Submitted for approval — demo data only, nothing is saved or sent anywhere.");
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopNav current="/demo" />
      <main className="mx-auto max-w-5xl px-4 pb-16">
        <section className="pb-6 pt-10">
          <h1 className="text-3xl font-bold tracking-tight">Live demo — no login</h1>
          <p className="mt-2 max-w-2xl leading-relaxed text-muted">
            A sandbox running entirely in your browser on demo data. Switch companies and views below —
            nothing here talks to a server, touches production data, or is saved.
          </p>
        </section>

        {/* Company switcher */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Demo company">
          {DEMO_COMPANIES.map((c) => {
            const CompanyIcon = PRESET_ICONS[c.preset];
            return (
              <button
                key={c.slug}
                type="button"
                role="tab"
                aria-selected={c.slug === company.slug}
                onClick={() => switchCompany(c.slug)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  c.slug === company.slug ? "border-emerald/50 bg-emerald/10 text-ink" : "border-hairline bg-surface text-muted hover:text-ink"
                }`}
              >
                <CompanyIcon size={14} aria-hidden="true" />
                {c.title}
                <span className="tnum ml-1 text-xs text-muted">
                  {c.preset === "trading" ? "Trading" : c.preset === "ecommerce" ? "E-Commerce" : "Coaching"} · {c.plan}
                </span>
              </button>
            );
          })}
        </div>

        {/* View switcher — short labels on mobile so nothing cramps at 390px. */}
        <div className="mt-4 flex gap-1 rounded-lg border border-hairline bg-surface p-1" role="tablist" aria-label="Demo view">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              role="tab"
              aria-selected={view === v.key}
              onClick={() => setView(v.key)}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-2 text-xs font-medium transition-colors sm:text-sm ${
                view === v.key ? "bg-canvas text-ink" : "text-muted hover:text-ink"
              }`}
            >
              <v.icon size={14} aria-hidden="true" />
              <span className="sm:hidden">{v.short}</span>
              <span className="hidden sm:inline">{v.label}</span>
            </button>
          ))}
        </div>

        {view === "member" ? (
          <section className="mt-6 space-y-6">
            {recoveryRisk ? (
              <div className="rounded-xl border border-rose/40 bg-rose/10 p-4">
                <h2 className="flex items-center gap-2 font-semibold text-rose">
                  <AlertTriangle size={16} aria-hidden="true" />
                  Your payment needs attention
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  {recoveryRisk.failure_message ??
                    "Your bank needs you to confirm this payment before your membership renews."}{" "}
                  Fix it in one click — your access stays live while you do.
                </p>
                <a
                  href={recoveryRisk.recovery_url ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-rose px-3 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                >
                  <CreditCard size={15} aria-hidden="true" />
                  Fix my payment — {formatMoney(recoveryRisk.amount_cents, recoveryRisk.currency ?? "usd")}
                </a>
                <p className="mt-2 text-xs text-muted">Demo link — it goes nowhere real.</p>
              </div>
            ) : null}

            <div>
              <h2 className="text-base font-semibold">Your goal — {company.title}</h2>
              <p className="mt-1 text-sm text-muted">{preset.tagline}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {GOALS[company.preset].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGoal(g)}
                    className={`rounded-lg border p-3.5 text-left text-sm font-medium ${
                      goal === g ? "border-emerald/50 bg-emerald/10 text-ink" : "border-hairline bg-surface text-muted hover:text-ink"
                    }`}
                    aria-pressed={goal === g}
                  >
                    {g}
                  </button>
                ))}
              </div>
              {goal ? (
                <p className="mt-3 text-sm text-muted">
                  Goal set: <span className="font-medium text-ink">{goal}</span> — your checklist below is built for it.
                </p>
              ) : null}
            </div>

            <Checklist
              steps={preset.steps}
              done={checklist}
              onToggle={(stepId) => {
                toggleDemoChecklist(company.slug, stepId);
                setChecklistVersion((v) => v + 1);
              }}
            />

            <div className="rounded-lg border border-hairline bg-surface p-4">
              <h2 className="text-base font-semibold">Log a win</h2>
              <p className="mt-1 text-sm text-muted">
                Wins are verified against your real membership tenure (“Verified Member · Day {company.tenureDays}”) and
                approved by the seller before they appear on the wall.
              </p>
              <div className="mt-3 space-y-2">
                <input
                  value={winTitle}
                  onChange={(e) => setWinTitle(e.target.value)}
                  placeholder="What did you achieve? e.g. First green week"
                  className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-emerald focus:outline-none"
                />
                <input
                  value={winAmount}
                  onChange={(e) => setWinAmount(e.target.value)}
                  placeholder="Amount in $ (optional)"
                  inputMode="decimal"
                  className="tnum w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-emerald focus:outline-none sm:w-48"
                />
                <div>
                  <button
                    type="button"
                    onClick={submitDemoWin}
                    disabled={!winTitle.trim()}
                    className="rounded-md bg-emerald px-3 py-2 text-sm font-semibold text-[#09090B] hover:opacity-90 disabled:opacity-50"
                  >
                    Submit win for approval
                  </button>
                </div>
                {winNote ? <p className="text-sm text-emerald">{winNote}</p> : null}
              </div>
              {myWins.length > 0 ? (
                <div className="mt-4 space-y-2">
                  {myWins.map((w) => (
                    <WinCard key={w.id} win={w} />
                  ))}
                  <p className="text-xs text-muted">Status: pending seller approval (demo).</p>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {view === "seller" ? (
          <section className="mt-6 space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{company.title} — Seller Radar</h2>
              <span className="rounded-full bg-surface px-2 py-0.5 text-xs text-muted">Plan: {company.plan}</span>
            </div>
            <RevenueRiskGauge
              atRiskCents={company.stats.revenue_at_risk_cents}
              recoveredCents={company.stats.recovered_cents}
            />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Active members" value={formatCount(company.stats.active_members)} sub={`${formatCount(company.stats.activated)} activated`} />
              <Stat label="Silent members" value={formatCount(company.stats.silent)} tone="amber" sub="Joined, never activated" />
              <Stat label="Revenue at risk" value={formatMoney(company.stats.revenue_at_risk_cents)} tone="rose" sub="per month, named below" />
              <Stat label="Wins published" value={formatCount(company.stats.wins_published)} tone="emerald" sub={`${formatCount(company.stats.wins_pending)} pending approval`} />
            </div>

            <div>
              <h3 className="mb-3 text-base font-semibold">At-risk members</h3>
              {risk.length === 0 ? (
                <EmptyState
                  title="No open risk"
                  body="No failed payments, bank checks, cancellations, or silent members right now. The radar stays quiet until a payment fails or a member goes silent."
                />
              ) : (
                <ul className="space-y-2">
                  {risk.map((r) => (
                    <RiskRow
                      key={r.id}
                      risk={r}
                      playbooksEnabled={company.plan === "scale"}
                      onDismiss={(id) => setRisk((prev) => prev.filter((x) => x.id !== id))}
                      onUpgrade={() => setUpgradeOpen(true)}
                    />
                  ))}
                </ul>
              )}
              {risk.length > 0 ? (
                <p className="mt-2 text-xs text-muted">Demo data only — no real payments or members.</p>
              ) : null}
            </div>

            <div>
              <h3 className="mb-3 text-base font-semibold">Wins awaiting approval</h3>
              {pending.length === 0 ? (
                <EmptyState title="Nothing to approve" body="New member wins land here. One click publishes them to the wall." />
              ) : (
                <ul className="space-y-2">
                  {pending.map((w) => (
                    <li key={w.id} className="rounded-lg border border-hairline bg-surface p-4">
                      <WinCard win={w} showBadge={false} />
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => setPending((prev) => prev.filter((x) => x.id !== w.id))}
                          className="rounded-md bg-emerald px-3 py-1.5 text-sm font-semibold text-[#09090B] hover:opacity-90"
                        >
                          Approve &amp; publish
                        </button>
                        <button
                          type="button"
                          onClick={() => setPending((prev) => prev.filter((x) => x.id !== w.id))}
                          className="rounded-md border border-hairline px-3 py-1.5 text-sm text-muted hover:text-ink"
                        >
                          Reject
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        ) : null}

        {view === "wall" ? (
          <section className="mt-6">
            <h2 className="text-lg font-semibold">{company.title} — Verified Wins Wall</h2>
            <p className="mt-1 text-sm text-muted">
              Public wall at /embed/{company.slug} · {company.plan === "scale" ? "White-label (no badge)" : "“Verified by PulseKeep” badge on Free/Pro"}
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {company.wins.map((w) => (
                <WinCard key={w.id} win={w} showBadge={company.plan !== "scale"} />
              ))}
            </div>
            {company.wins.length === 0 ? (
              <EmptyState title="No wins published yet" body="Approved member wins appear here, newest first." />
            ) : null}
          </section>
        ) : null}
      </main>
      <UpgradeModal
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        currentPlan={company.plan}
        requiredPlan="scale"
        reason="1-click rescue playbooks are a Scale feature ($69/mo). This is the demo — upgrades happen in Whop once PulseKeep is installed."
      />
    </div>
  );
}
