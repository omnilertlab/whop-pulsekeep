// [revenue] Shareable proof card export — one click, client-side PNG.
// Renders an approved win as a dark 1200×630 or 1080×1080 social card
// (verified tenure badge, metric pill, hub name). Free/Pro carry the
// "Verified by PulseKeep" footer; Scale white-label hides it.

import { useState } from "react";
import type { Win } from "../lib/api";
import {
  PROOF_CARD_SIZES,
  exportProofCardPng,
  type ProofCardOpts,
  type ProofCardSize,
} from "../lib/proofCard";

export default function ProofCardButton({
  win,
  hubName,
  whiteLabel,
  accent,
}: {
  win: Win;
  hubName: string;
  whiteLabel: boolean;
  accent?: string | null;
}) {
  const [size, setSize] = useState<ProofCardSize>("og");
  const [state, setState] = useState<"idle" | "working" | "done" | "error">("idle");

  async function exportCard() {
    setState("working");
    const opts: ProofCardOpts = { hubName, whiteLabel, accent: accent ?? null };
    try {
      await exportProofCardPng(win, opts, size);
      setState("done");
      window.setTimeout(() => setState("idle"), 2500);
    } catch {
      setState("error");
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <select
        value={size}
        onChange={(e) => setSize(e.target.value as ProofCardSize)}
        aria-label="Proof card size"
        className="rounded-md border border-hairline bg-canvas px-2 py-1.5 text-xs text-muted focus:border-emerald focus:outline-none"
      >
        {(Object.keys(PROOF_CARD_SIZES) as ProofCardSize[]).map((s) => (
          <option key={s} value={s}>
            {PROOF_CARD_SIZES[s].label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => void exportCard()}
        disabled={state === "working"}
        className="rounded-md border border-hairline px-3 py-1.5 text-xs font-medium text-muted hover:text-ink disabled:opacity-60"
      >
        {state === "working"
          ? "Making card…"
          : state === "done"
            ? "Saved ✓"
            : state === "error"
              ? "Try again"
              : "Share proof card"}
      </button>
    </span>
  );
}
