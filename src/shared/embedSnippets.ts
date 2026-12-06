// Public Wins Wall embed layouts + 1-click snippet generator.
// Pure functions (no DOM, no fetch) — unit-tested in test/revenue.test.ts.
// Snippets are built from the live origin so they work on the deployed
// Worker and in local dev without hardcoding a host.

export type EmbedLayout = "grid" | "marquee" | "badge";

export const EMBED_LAYOUTS: EmbedLayout[] = ["grid", "marquee", "badge"];

export const EMBED_LAYOUT_LABELS: Record<EmbedLayout, string> = {
  grid: "Masonry Grid Wall",
  marquee: "Marquee Ticker",
  badge: "Verified Proof Pill",
};

export const EMBED_LAYOUT_DESCRIPTIONS: Record<EmbedLayout, string> = {
  grid: "Full wins wall for a sales page — every approved win as a card.",
  marquee: "Smooth horizontal ticker for an above-the-fold checkout strip.",
  badge: "Compact pill with the real verified-wins count — for headers and footers.",
};

/** Parse ?layout= from a query string. Unknown / missing → "grid". */
export function parseEmbedLayout(search: string | null | undefined): EmbedLayout {
  if (!search) return "grid";
  const q = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(q);
  const layout = params.get("layout");
  if (layout === "grid" || layout === "marquee" || layout === "badge") return layout;
  return "grid";
}

/** Public wall URL for a slug + layout. Origin is the live Worker origin. */
export function embedWallUrl(origin: string, slug: string, layout: EmbedLayout): string {
  const base = origin.replace(/\/$/, "");
  return `${base}/embed/${encodeURIComponent(slug)}?layout=${layout}`;
}

export interface EmbedSnippet {
  id: string;
  platform: "whop" | "html" | "framer" | "webflow" | "carrd";
  label: string;
  /** Short note on where the snippet goes. */
  hint: string;
  code: string;
}

const IFRAME_HEIGHTS: Record<EmbedLayout, number> = {
  grid: 720,
  marquee: 76,
  badge: 56,
};

/**
 * Snippets for one layout. The iframe works in Framer, Webflow, Carrd and
 * plain HTML (all accept iframe embeds). Whop descriptions do not render
 * iframes, so the Whop snippet is a plain link to the wall instead.
 * Nothing here invents a count or a claim — the wall itself shows real data.
 */
export function buildEmbedSnippets(
  origin: string,
  slug: string,
  companyTitle: string,
  layout: EmbedLayout,
): EmbedSnippet[] {
  const url = embedWallUrl(origin, slug, layout);
  const height = IFRAME_HEIGHTS[layout];
  const iframe = `<iframe src="${url}" title="${escapeHtmlAttr(companyTitle)} — Verified Member Wins" width="100%" height="${height}" style="border:0;border-radius:12px" loading="lazy"></iframe>`;
  const linkLine = `See our verified member wins: ${url}`;
  return [
    {
      id: "whop",
      platform: "whop",
      label: "Whop description",
      hint: "Paste into your Whop product description — Whop renders it as a link.",
      code: linkLine,
    },
    {
      id: "html",
      platform: "html",
      label: "Plain HTML",
      hint: "Paste anywhere in your page HTML.",
      code: iframe,
    },
    {
      id: "framer",
      platform: "framer",
      label: "Framer",
      hint: "Add an Embed component and paste the code.",
      code: iframe,
    },
    {
      id: "webflow",
      platform: "webflow",
      label: "Webflow",
      hint: "Add an Embed element and paste the code.",
      code: iframe,
    },
    {
      id: "carrd",
      platform: "carrd",
      label: "Carrd",
      hint: "Add an Embed element and paste the code.",
      code: iframe,
    },
  ];
}

function escapeHtmlAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}
