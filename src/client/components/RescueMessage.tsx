// [revenue] 1-click Rescue Playbook message — pre-filled with the member's
// name + situation, copyable in one click. Shown on every at-risk row the
// seller can see (radar is Pro-gated for Free, so Free never sees rows).
// Copy uses navigator.clipboard with a textarea fallback for older browsers.

import { useState } from "react";
import type { RiskEvent } from "../lib/api";
import { buildRescueMessage, rescueMessageLabel } from "../../shared/rescue";

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the textarea fallback
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

export default function RescueMessage({
  risk,
  companyTitle,
}: {
  risk: RiskEvent;
  companyTitle: string;
}) {
  const [copied, setCopied] = useState(false);
  const message = buildRescueMessage(risk, companyTitle);
  if (!message) return null;

  async function onCopy() {
    const ok = await copyText(message as string);
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="mt-3 rounded-md border border-hairline bg-canvas p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">
          Rescue message — ready to send
        </span>
        <button
          type="button"
          onClick={() => void onCopy()}
          className="rounded-md bg-emerald px-3 py-1.5 text-xs font-semibold text-[#09090B] hover:opacity-90"
        >
          {copied ? "Copied ✓" : "Copy message"}
        </button>
      </div>
      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted">{message}</p>
      <p className="sr-only">{rescueMessageLabel(risk.kind)}</p>
    </div>
  );
}
