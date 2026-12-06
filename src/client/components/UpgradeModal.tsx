import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { ApiError, api } from "../lib/api";
import { TIERS, type Plan } from "../../shared/tiers";

/**
 * Graceful upgrade flow — never an abrupt 403. Prices come from the shared
 * TIERS single source of truth (Free $0 / Pro $29 / Scale $69).
 *
 * Checkout: POST /api/checkout returns {checkout_configuration_id, plan_id}
 * for Whop's in-app purchase. If the Whop iframe SDK is present we call
 * iframeSdk.inAppPurchase; otherwise we tell the seller to complete the
 * purchase in Whop. No payment is ever taken in this window, and no
 * checkout reference is shown in the UI.
 */
export default function UpgradeModal({
  open,
  onClose,
  currentPlan,
  requiredPlan,
  reason,
  companyId,
}: {
  open: boolean;
  onClose: () => void;
  currentPlan: Plan;
  requiredPlan: "pro" | "scale";
  reason: string;
  companyId?: string;
}) {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  // [qa] Escape closes the modal; backdrop click closes it too. (Found by the
  // flagship QA audit: the modal previously closed only via X / "Not now".)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const target = TIERS[requiredPlan];
  const current = TIERS[currentPlan];

  const features: Record<"pro" | "scale", string[]> =
    requiredPlan === "pro"
      ? {
          pro: [
            "Up to 500 active members",
            "Unlimited onboarding tracks & verified wins",
            "Revenue-at-Risk & 3DS rescue radar",
            "Automated Telegram risk alerts",
          ],
          scale: [],
        }
      : {
          pro: [],
          scale: [
            "Everything in Pro, plus unlimited members",
            "White-label Wins Wall + custom accent",
            "CSV revenue-risk export",
            "1-click rescue playbooks per risk row",
          ],
        };

  async function startCheckout() {
    if (!companyId) {
      setError("Upgrade needs a company context — open this from your seller dashboard.");
      setState("error");
      return;
    }
    setState("loading");
    setError(null);
    try {
      const res = await api.createCheckout(requiredPlan, companyId);
      setState("done");
      const sdk = (window as unknown as { iframeSdk?: { inAppPurchase?: (args: { planId: string; id: string }) => void } })
        .iframeSdk;
      if (sdk?.inAppPurchase) {
        sdk.inAppPurchase({ planId: res.plan_id, id: res.checkout_configuration_id });
      }
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.code === "billing_not_configured" ? e.message : `Checkout failed: ${e.message}`);
      } else {
        setError("Checkout failed. Try again or contact hi@omnilert.tech.");
      }
      setState("error");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Upgrade to ${target.label}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-hairline bg-surface p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink">Upgrade to {target.label}</h2>
          <button type="button" onClick={onClose} className="rounded-md px-2 py-1 text-sm text-muted transition-colors hover:text-ink" aria-label="Close">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-1 text-sm leading-relaxed text-muted">{reason}</p>

        <div className="mt-4 rounded-lg border border-hairline bg-canvas p-4">
          <div className="flex items-baseline gap-2">
            <span className="tnum text-2xl font-semibold text-ink">${target.price}</span>
            <span className="text-sm text-muted">/ month</span>
            <span className="ml-auto text-xs text-muted">
              You are on {current.label} (${current.price}/mo)
            </span>
          </div>
          <ul className="mt-3 space-y-1.5">
            {features[requiredPlan].map((f) => (
              <li key={f} className="flex items-start gap-2 text-sm text-muted">
                <Check size={14} className="mt-0.5 shrink-0 text-emerald" aria-hidden="true" />
                {f}
              </li>
            ))}
          </ul>
        </div>

        {state === "done" ? (
          <p className="mt-4 rounded-md border border-emerald/30 bg-emerald/10 p-3 text-sm leading-relaxed text-emerald">
            Checkout created. Complete the purchase in Whop to activate {target.label} — your data and
            settings stay exactly as they are.
          </p>
        ) : null}
        {state === "error" && error ? (
          <p className="mt-4 rounded-md border border-rose/30 bg-rose/10 p-3 text-sm leading-relaxed text-rose">{error}</p>
        ) : null}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={startCheckout}
            disabled={state === "loading"}
            className="flex-1 rounded-md bg-emerald px-3 py-2 text-sm font-semibold text-[#09090B] hover:opacity-90 disabled:opacity-60"
          >
            {state === "loading" ? "Creating checkout…" : `Upgrade to ${target.label} — $${target.price}/mo`}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-hairline px-3 py-2 text-sm text-muted hover:text-ink"
          >
            Not now
          </button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          Billed through Whop. Cancel anytime — you keep your wins wall and member data. Questions:{" "}
          <a href="mailto:hi@omnilert.tech" className="text-ink underline underline-offset-2">
            hi@omnilert.tech
          </a>
        </p>
      </div>
    </div>
  );
}
