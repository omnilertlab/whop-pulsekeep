// 1-click Shareable Proof Card — client-side SVG → canvas PNG export.
// Pure SVG string builder (unit-tested in test/revenue.test.ts) + a
// browser-only export that draws the SVG to a canvas and downloads a PNG.
// No server endpoint, no new network call: the win data is already on the
// page. SVG uses only <text> elements (no foreignObject) so the canvas is
// never tainted and the export works offline.

import type { Win } from "./api";
import { APP_STORE_URL } from "../../shared/links";

export type ProofCardSize = "og" | "square";

export const PROOF_CARD_SIZES: Record<ProofCardSize, { width: number; height: number; label: string }> = {
  og: { width: 1200, height: 630, label: "1200 × 630 (X / link preview)" },
  square: { width: 1080, height: 1080, label: "1080 × 1080 (Instagram / Discord)" },
};

export interface ProofCardOpts {
  hubName: string;
  /** Scale white-label: hides the "Verified by PulseKeep" footer. */
  whiteLabel: boolean;
  accent?: string | null;
}

const BG = "#09090B";
const SURFACE = "#111114";
const INK = "#FAFAFA";
const MUTED = "#A1A1AA";
const EMERALD = "#10B981";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Deterministic word wrap by character count (no canvas measure needed). */
export function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (word.length > maxChars) {
      // Hard-split an over-long word.
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += maxChars) lines.push(word.slice(i, i + maxChars));
      continue;
    }
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

export function formatProofAmount(win: Win): string | null {
  if (win.amount_cents === null || win.amount_cents === undefined) return null;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: (win.currency ?? "usd").toUpperCase(),
      maximumFractionDigits: win.amount_cents % 100 === 0 ? 0 : 2,
    }).format(win.amount_cents / 100);
  } catch {
    return `$${(win.amount_cents / 100).toFixed(2)}`;
  }
}

/**
 * Build the proof-card SVG for a win. `size` picks the canvas geometry;
 * the layout is the same dark obsidian card in both sizes.
 */
export function buildProofCardSvg(win: Win, opts: ProofCardOpts, size: ProofCardSize): string {
  const { width, height } = PROOF_CARD_SIZES[size];
  const accent = opts.accent && /^#[0-9a-fA-F]{6}$/.test(opts.accent) ? opts.accent : EMERALD;
  const pad = size === "og" ? 64 : 72;
  const titleChars = size === "og" ? 34 : 30;
  const titleLines = wrapText(win.title, titleChars).slice(0, 3);
  const amount = formatProofAmount(win);
  const detailLines = win.detail ? wrapText(win.detail, size === "og" ? 52 : 46).slice(0, 2) : [];
  const member = win.member_display || "Member";
  const tenure = `Verified Member · Day ${win.tenure_days}`;
  const date = formatProofDate(win.created_at);

  const titleStartY = size === "og" ? 268 : 470;
  const lineHeight = size === "og" ? 56 : 58;
  const titleSvg = titleLines
    .map(
      (line, i) =>
        `<text x="${pad}" y="${titleStartY + i * lineHeight}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="${size === "og" ? 46 : 48}" font-weight="700" fill="${INK}">${escapeXml(line)}</text>`,
    )
    .join("\n    ");
  const detailStartY = titleStartY + titleLines.length * lineHeight + 18;
  const detailSvg = detailLines
    .map(
      (line, i) =>
        `<text x="${pad}" y="${detailStartY + i * 30}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="24" fill="${MUTED}">${escapeXml(line)}</text>`,
    )
    .join("\n    ");
  const amountPill = amount
    ? `<rect x="${pad}" y="${detailStartY + detailLines.length * 30 + 28}" width="${amount.length * 17 + 48}" height="56" rx="28" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-opacity="0.5"/>
    <text x="${pad + 24}" y="${detailStartY + detailLines.length * 30 + 64}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="26" font-weight="700" fill="${accent}">${escapeXml(amount)}</text>`
    : "";
  const footerY = height - 44;
  const footer = opts.whiteLabel
    ? `<text x="${width - pad}" y="${footerY}" text-anchor="end" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="20" fill="${MUTED}">${escapeXml(opts.hubName)}</text>`
    : `<text x="${pad}" y="${footerY}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="20" fill="${MUTED}">✓ Verified by PulseKeep</text>
    <text x="${width - pad}" y="${footerY}" text-anchor="end" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="20" fill="${MUTED}">${escapeXml(opts.hubName)}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${BG}"/>
  <rect x="0" y="0" width="${width}" height="6" fill="${accent}"/>
  <rect x="${pad}" y="${pad}" width="${width - pad * 2}" height="${height - pad * 2}" rx="24" fill="${SURFACE}" stroke="rgba(255,255,255,0.08)"/>
  <circle cx="${pad + 28}" cy="${pad + 40}" r="28" fill="${accent}" fill-opacity="0.16" stroke="${accent}"/>
  <text x="${pad + 28}" y="${pad + 50}" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="30" font-weight="700" fill="${accent}">✓</text>
  <text x="${pad + 70}" y="${pad + 32}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="24" font-weight="600" fill="${INK}">${escapeXml(member)}</text>
  <text x="${pad + 70}" y="${pad + 62}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="22" fill="${MUTED}">${escapeXml(tenure)}</text>
  <text x="${width - pad}" y="${pad + 32}" text-anchor="end" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="22" fill="${MUTED}">${escapeXml(date)}</text>
  ${titleSvg}
  ${detailSvg}
  ${amountPill}
  ${footer}
</svg>`;
}

function formatProofDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Render the proof card to PNG and trigger a download. Browser-only.
 * Throws only on a genuine canvas failure; callers surface a message.
 */
export async function exportProofCardPng(
  win: Win,
  opts: ProofCardOpts,
  size: ProofCardSize,
): Promise<void> {
  const { width, height } = PROOF_CARD_SIZES[size];
  const svg = buildProofCardSvg(win, opts, size);
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not render the proof card."));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.drawImage(img, 0, 0, width, height);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png) throw new Error("Could not export the proof card.");
    const pngUrl = URL.createObjectURL(png);
    const a = document.createElement("a");
    a.href = pngUrl;
    a.download = `pulsekeep-proof-${win.id}-${size}.png`;
    a.click();
    URL.revokeObjectURL(pngUrl);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Where the "Verified by PulseKeep" footer links (App Store listing once live). */
export { APP_STORE_URL };
